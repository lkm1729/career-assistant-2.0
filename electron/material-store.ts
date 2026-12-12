import type { ImportSource } from './material-file-drafts';
import { webUrl } from './web-material';
import { layoutScreens } from '../shared/vacancy-layout';
import type { PastedMaterial } from '../shared/materials';
import { vacancyInput, vacancyLimits, type VacancyDraft } from '../shared/vacancy';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { open } from 'node:fs/promises';
import { AiError } from '../shared/ai';
import {
  imageByteSize, materialLimits as limits,
  type Material,
  type MaterialPage, type JobSourceInfo, jobSourceInfo,
  type MaterialPurpose,
  type ParsedMaterial,
  type MaterialManifest,
  type MaterialSelection,
} from '../shared/materials';
import type { ChatContent } from './chat-completions';
export function assertMaterialPage(page: unknown): asserts page is MaterialPage {
  if (!['resume', 'score', 'match', 'letter', 'interview', 'thanks'].includes(String(page)))
    throw new AiError('此工作区尚未接入附件。');
}
export function assertPurpose(purpose: unknown): asserts purpose is MaterialPurpose {
  if (!['resume', 'job', 'evidence'].includes(String(purpose))) throw new AiError('资料用途无效。');
}
export function assertSendBudget(imageCount:number, imageBytes:number, textCount:number, vacancyScreenCount = 0) {
  const imageLimit = Math.min(limits.images + vacancyScreenCount, limits.vacancyScreens);
  if (imageCount > imageLimit || imageBytes > limits.imageBytes || textCount > limits.text) {
    throw new AiError(
      '所选资料超过本次预算：'+imageCount+'/'+imageLimit+' 张图、'+imageBytes.toLocaleString('en-US')+
      '/'+limits.imageBytes.toLocaleString('en-US')+' 字节（50 MiB）、'+textCount+'/'+limits.text+' 字符。请减少已选资料或移除多余截图后重试。'
    );
  }
}
export class MaterialStore {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(
      `CREATE TABLE IF NOT EXISTS materials (id TEXT PRIMARY KEY,workspace TEXT NOT NULL,payload TEXT NOT NULL,original BLOB,removed INTEGER NOT NULL DEFAULT 0);`,
    );
    // Retain extra postings saved by older releases as ordinary reference cards.
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const postings = this.db.prepare("SELECT id, workspace, payload FROM materials WHERE removed=0 AND json_extract(payload,'$.jobSource.group')='posting' ORDER BY workspace, (json_extract(payload,'$.status')!='failed') DESC, json_extract(payload,'$.selected') DESC, rowid DESC").all();
      const seen = new Set<string>();
      for (const row of postings) {
        const workspace = String(row.workspace);
        if (seen.has(workspace)) {
          const item: Material = JSON.parse(String(row.payload));
          item.jobSource = { ...item.jobSource!, group: 'reference' };
          item.selected = false;
          item.revision = randomUUID();
          this.db.prepare('UPDATE materials SET payload=? WHERE id=?').run(JSON.stringify(item), row.id);
        }
        seen.add(workspace);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  private posting(page: MaterialPage) {
    return this.list(page).find(i => i.jobSource?.group === 'posting');
  }
  private saveImported(item: Material, original: Buffer | null) {
    const posting = item.jobSource?.group === 'posting';
    if (posting && item.status !== 'ready') throw new AiError(item.error || '职缺文件未完整解析，请重新导入。');
    const previous = posting ? this.posting(item.workspace) : undefined;
    item.selected = posting;
    if (previous) {
      item.id = previous.id;
      this.db.prepare('UPDATE materials SET payload=?,original=? WHERE id=? AND workspace=?').run(JSON.stringify(item), original, item.id, item.workspace);
    } else {
      this.db.prepare('INSERT INTO materials(id,workspace,payload,original) VALUES(?,?,?,?)').run(item.id, item.workspace, JSON.stringify(item), original);
    }
  }
  markModelRead(manifest: MaterialManifest, model: string) {
    const at = new Date().toISOString();
    const update = this.db.prepare("UPDATE materials SET payload=json_set(payload,'$.modelRead',json(?)) WHERE workspace=? AND id=? AND removed=0 AND json_extract(payload,'$.revision')=?");
    for (const item of manifest.items) {
      // Generation may reuse a previous reading. Keep the receipt of the verified reader.
      if (item.purpose === 'resume' && !item.reading && item.pages.every(page => page.text.trim() || page.image)) {
        update.run(JSON.stringify({at, model, images:item.pages.filter(p=>p.image).length}), item.workspace, item.id, item.revision);
      }
    }
  }
  /** Move retired Beta 10 job fields to their visible source cards, once per page.
   * When the page is full the draft remains intact for the next launch. */
  migrateJobInputs() {
    for (const page of ['match', 'interview'] as const) {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const row = this.db.prepare('SELECT payload FROM drafts WHERE id=?').get(page);
        const draft = row ? JSON.parse(String(row.payload)) : {};
        const text = draft.prompt;
        if (typeof text === 'string' && text.trim()) {
          const items = this.list(page);
          const posting = items.find(item => item.jobSource?.group === 'posting');
          const existing = items.find(item => item.purpose === 'job' && item.pages[0]?.text === text);
          if (!existing) {
            const form: VacancyDraft | undefined = draft.vacancy;
            const fromForm = form && typeof form.body === 'string' && vacancyInput(form) === text;
            const bodyStart = fromForm ? text.length - form.body.trim().length : 0;
            this.importText(page,'job',{
              title: fromForm && form.title.trim() || '旧版岗位资料',text,
              jobSource:{group: posting ? 'reference' : 'posting',tag:'旧版岗位资料',
                ...(text.length - bodyStart <= vacancyLimits.body ? {form:{
                  title:fromForm ? form.title : '',company:fromForm ? form.company : '',
                  employment:fromForm ? form.employment ?? '' : '',bodyStart,
                }} : {})},
            });
          } else if (!posting && !existing.selected) {
            this.update(page, existing.id, existing.revision, true);
          }
          this.db.prepare("UPDATE drafts SET payload=json_set(payload,'$.prompt','') WHERE id=?").run(page);
        }
        this.db.exec('COMMIT');
      } catch (error) {
        this.db.exec('ROLLBACK');
        // Keep other pages accessible. A full or invalid legacy draft is shown
        // read-only in JobSources; an unexpected database failure is reported.
        if (!(error instanceof AiError || error instanceof SyntaxError)) throw error;
      }
    }
  }
  saveResumeReading(item:Material, model:string, notes:string, images:number) {
    if (!notes.trim() || notes.length>16000) throw new AiError('简历解读内容无效。');
    const reading={model,notes,images};
    const update=this.db.prepare("UPDATE materials SET payload=json_set(payload,'$.revision',?,'$.modelRead',json(?),'$.reading',json(?)) WHERE workspace=? AND id=? AND removed=0 AND json_extract(payload,'$.revision')=?");
    const result=update.run(randomUUID(),JSON.stringify({at:new Date().toISOString(),model,images}),JSON.stringify(reading),item.workspace,item.id,item.revision);
    if(!result.changes) throw new AiError('简历已变化，请重新核对。');
  }
  list(page: MaterialPage): Material[] {
    assertMaterialPage(page);
    return this.db
      .prepare('SELECT payload FROM materials WHERE workspace=? AND removed=0 ORDER BY rowid')
      .all(page)
      .map((r) => JSON.parse(String(r.payload)));
  }
  async importPaths(
    page: MaterialPage,
    purpose: MaterialPurpose,
    paths: string[],
    parser: (kind: string, bytes: Buffer, signal: AbortSignal) => Promise<ParsedMaterial>,
    signal: AbortSignal,
  ) {
    assertMaterialPage(page);
    assertPurpose(purpose);
    return this.importAssignedPaths(
      page,
      paths.map((path) => ({ path, purpose })),
      parser,
      signal,
    );
  }
  async importAssignedPaths(
    page: MaterialPage,
    entries: (ImportSource & { purpose: MaterialPurpose;jobSource?:JobSourceInfo })[],
    parser: (kind: string, bytes: Buffer, signal: AbortSignal) => Promise<ParsedMaterial>,
    signal: AbortSignal,
  ) {
    assertMaterialPage(page);
    const postingCount = Array.isArray(entries) ? entries.filter(e => e?.jobSource?.group === 'posting').length : 0;
    if (postingCount > 1) throw new AiError('每次请选择一个当前职缺文件。');
    if (
      !Array.isArray(entries) ||
      entries.length > limits.files ||
      this.list(page).length + entries.length - Number(!!postingCount && !!this.posting(page)) > limits.files
    )
      throw new AiError(`每页最多 ${limits.files} 项资料，请先移除不需要的项。`);
    for (const entry of entries) {
      assertPurpose(entry?.purpose);
      if (
        'path' in entry
          ? typeof entry.path !== 'string'
          : !(entry.bytes instanceof Uint8Array) || typeof entry.name !== 'string'
      )
        throw new AiError('文件选择无效。');
    }
    for (const entry of entries) {
      const { purpose } = entry;
      const name = 'path' in entry ? basename(entry.path) : entry.name;
      if (signal.aborted) break;
      const item: Material = {
        id: randomUUID(),
        revision: randomUUID(),
        workspace: page,
        name,
        ...(entry.jobSource?{jobSource:jobSourceInfo(entry.jobSource)}:{}),
        purpose,
        bytes: 0,
        sha256: '',
        createdAt: new Date().toISOString(),
        status: 'failed',
        selected: false,
        pages: [],
        totalPages: 0,
        warnings: [],
      };
      let bytes: Buffer | undefined;
      try {
        const kind = extname(name).slice(1).toLowerCase();
        if (!['pdf', 'docx', 'txt', 'md', 'png', 'jpg', 'jpeg', 'webp'].includes(kind))
          throw new AiError('不支持此格式；支持 PDF、DOCX、UTF-8 TXT/MD、PNG/JPEG/WebP。');
        if ('path' in entry) {
          const file = await open(entry.path, 'r');
          try {
            const stat = await file.stat();
            item.bytes = stat.size;
            if (!stat.isFile() || stat.size > limits.fileBytes || stat.size === 0)
              throw new AiError('文件为空、非普通文件或超过 50 MiB。');
            bytes = Buffer.alloc(stat.size + 1);
            let bytesRead = 0;
            while (bytesRead < bytes.length) {
              const read = await file.read(bytes, bytesRead, bytes.length - bytesRead, bytesRead);
              if (!read.bytesRead) break;
              bytesRead += read.bytesRead;
            }
            if (bytesRead !== stat.size) throw new AiError('读取期间文件发生变化，请重新导入。');
            bytes = bytes.subarray(0, bytesRead);
          } finally {
            await file.close();
          }
        } else {
          item.bytes = entry.bytes.byteLength;
          if (!item.bytes || item.bytes > limits.fileBytes)
            throw new AiError('文件为空或超过50 MiB。');
          bytes = Buffer.from(entry.bytes);
        }
        item.sha256 = createHash('sha256').update(bytes).digest('hex');
        const parsed = await parser(kind, bytes, signal);
        if (signal.aborted) break;
        if (!parsed.pages.length) throw new AiError('未取得可用页面。');
        let text = 0,
          images = 0;
        for (const sheet of parsed.pages) {
          text += sheet.text.length;
          images += imageByteSize(sheet.image);
        }
        if (text > limits.text || images > limits.imageBytes)
          throw new AiError('解析内容超过文字或图片预算，请拆分文件；本项未选入发送。');
        Object.assign(item, parsed);
        item.status =
          parsed.pages.some((p) => !p.text.trim() && !p.image) ||
          parsed.totalPages > parsed.pages.length
            ? 'partial'
            : 'ready';
      } catch (error) {
        item.error =
          error instanceof AiError
            ? error.message
            : '本地读取失败，可能无权限、文件损坏或格式不符；原文件未修改。';
      }
      if (signal.aborted) break;
      const retained = Number(
        this.db
          .prepare(
            'SELECT COALESCE(SUM(length(CAST(payload AS BLOB))+COALESCE(length(original),0)),0) AS size FROM materials',
          )
          .get()!.size,
      );
      if (
        retained + Buffer.byteLength(JSON.stringify(item)) + (bytes?.length ?? 0) >
        limits.storedBytes
      )
        throw new AiError(
          '本机资料副本已达 512 MiB 上限（含已移除副本），已完成导入保留；请先备份资料，不能用反复移除绕过上限。',
        );
      this.saveImported(item, bytes ?? null);
    }
    return this.list(page);
  }
  importWeb(
    page: MaterialPage,
    purpose: MaterialPurpose,
    source: {
      url: string;
      text: string;
      warnings: string[];
      title?: string;
      retrievedUrl?: string;
      image?: string;
    },
    referenceTag?: string,
  ) {
    assertMaterialPage(page);
    assertPurpose(purpose);
    if (this.list(page).length >= limits.files)
      throw new AiError('每页最多32项资料，请先移除不需要的项。');
    if ((!source.text.trim() && !source.image) || source.text.length > limits.text)
      throw new AiError('网页文字为空或超出预算。');
    const item: Material = {
      id: randomUUID(),
      revision: randomUUID(),
      workspace: page,
      purpose,
      name: '网页 · ' + (source.title || new URL(source.url).hostname),
      sourceUrl: source.url,
      retrievedUrl: source.retrievedUrl,
      sourceTitle: source.title,
      sourceKind: 'web',
      ...(referenceTag === undefined ? {} : {jobSource:jobSourceInfo({group:'reference',tag:referenceTag})}),
      bytes: Buffer.byteLength(source.text) + (source.image ? imageByteSize(source.image) : 0),
      sha256: createHash('sha256').update(source.text).update(source.image ?? '').digest('hex'),
      createdAt: new Date().toISOString(),
      status: 'partial',
      selected: false,
      totalPages: 1,
      pages: [{ number: 1, text: source.text, ...(source.image?{image:source.image}:{}), source: 'text', warnings: [] }],
      warnings: source.warnings,
    };
    const payload = JSON.stringify(item);
    const size = Number(
      this.db
        .prepare(
          'SELECT COALESCE(SUM(length(CAST(payload AS BLOB))+COALESCE(length(original),0)),0) AS size FROM materials',
        )
        .get()!.size,
    );
    if (size + Buffer.byteLength(payload) > limits.storedBytes)
      throw new AiError('本机资料副本达到存储上限；未保存新网页。');
    this.db
      .prepare('INSERT INTO materials(id,workspace,payload,original) VALUES(?,?,?,NULL)')
      .run(item.id, page, payload);
    return this.list(page);
  }
  importText(page: MaterialPage, purpose: MaterialPurpose, input: PastedMaterial,
    capture?: Pick<import('../shared/vacancy').VacancyReview,'images'|'coverage'>) {
    assertMaterialPage(page);
    assertPurpose(purpose);
    if (
      !input ||
      typeof input.title !== 'string' ||
      !input.title.trim() ||
      input.title.length > 240 ||
      typeof input.text !== 'string' ||
      !input.text.trim() ||
      input.text.length > limits.text ||
      (input.sourceUrl !== undefined && typeof input.sourceUrl !== 'string')
    )
      throw new AiError('补充资料需要标题（最多240字）及正文（最多20万字）。');
    if (this.list(page).length >= limits.files && !(purpose === 'job' && input.jobSource?.group === 'posting' && this.posting(page)))
      throw new AiError('每页最多32项资料，请先移除不需要的项。');
    const url = input.sourceUrl?.trim() ? webUrl(input.sourceUrl.trim()) : undefined;
    const item: Material = {
      id: randomUUID(),
      revision: randomUUID(),
      workspace: page,
      purpose,
      ...(input.jobSource && purpose==='job'?{jobSource:jobSourceInfo(input.jobSource)}:{}),
      name: '本地补充 · ' + input.title.trim(),
      sourceTitle: input.title.trim(),
      sourceKind: 'pasted',
      sourceUrl: url ? url.origin + url.pathname : undefined,
      bytes: Buffer.byteLength(input.text),
      sha256: createHash('sha256').update(input.text).digest('hex'),
      createdAt: new Date().toISOString(),
      status: 'ready',
      selected: false,
      totalPages: 1,
      pages: [{ number: 1, text: input.text, source: 'text', warnings: [] }],
      warnings: [
        input.jobSource?.form ? '根据用户保存的职缺表格整理，请核对原文及来源。' : '用户本地粘贴补充；应用未访问或核验所填网页，不能当作自动读取成功。请核对原文和来源。',
      ],
    };
    const sourceKey=url ? createHash('sha256').update(url.href).digest('hex') : undefined;
    if(!capture && input.jobSource?.group==='posting' && purpose==='job' && url) {
      const previous=this.posting(page);
      if(previous?.webCapture && previous.sourceUrl===item.sourceUrl &&
         (previous.webCapture.sourceKey===sourceKey || !url.search && !url.hash)) {
        capture={coverage:previous.webCapture.coverage,images:previous.pages.flatMap(p=>p.image?[p.image]:[])};
      }
    }
    if(capture) {
      if(!url || purpose!=='job' || !item.jobSource) throw new AiError('请选择对应的职缺网页资料。');
      item.sourceKind='web';
      item.name='网页 · '+item.sourceTitle;
      item.webCapture={coverage:capture.coverage,sourceKey};
      const digest=createHash('sha256').update(input.text);
      if(capture.images.length>limits.vacancyScreens || capture.images.reduce((n,s)=>n+imageByteSize(s),0)>limits.imageBytes)
        throw new AiError('分段截图超出保存上限。');
      if(capture.images.length) item.pages=capture.images.map((image,index)=>{
        digest.update(image);
        item.bytes+=imageByteSize(image);
        return {number:index+1,text:index===0?input.text:'',image,source:'text',warnings:[]};
      });
      item.sha256=digest.digest('hex');
      item.totalPages=item.pages.length;
      item.warnings=capture.coverage==='partial'?['页面可能尚有未加载的区域，请核对已保存的正文及截图。']:[];
    }
    const payload = JSON.stringify(item);
    const size = Number(
      this.db
        .prepare(
          'SELECT COALESCE(SUM(length(CAST(payload AS BLOB))+COALESCE(length(original),0)),0) AS size FROM materials',
        )
        .get()!.size,
    );
    if (size + Buffer.byteLength(payload) > limits.storedBytes)
      throw new AiError('本机资料副本达到存储上限；未保存补充资料。');
    this.saveImported(item, null);
    return this.list(page);
  }
  labelResume(page: MaterialPage, id: string, revision: string, value: string) {
    assertMaterialPage(page);
    if (typeof value !== 'string' || value.length > 120)
      throw new AiError('简历标签最多 120 个字符。');
    const tag = value.trim();
    const labelChange = tag ? "json_set(payload, '$.resumeTag', ?)" : "json_remove(payload, '$.resumeTag')";
    const update = this.db.prepare(`UPDATE materials SET payload=json_set(${labelChange}, '$.revision', ?)
      WHERE workspace=? AND id=? AND removed=0
      AND json_extract(payload,'$.revision')=? AND json_extract(payload,'$.purpose')='resume'`);
    const { changes } = update.run(...(tag ? [tag] : []), randomUUID(), page, id, revision);
    if (!changes) throw new AiError('参考简历已变化，请刷新后编辑标签。');
    return this.list(page);
  }
  labelSource(page:MaterialPage,id:string,revision:string,info:JobSourceInfo) {
    const item=this.list(page).find(i=>i.id===id && i.revision===revision && i.purpose==='job');
    if(!item)throw new AiError('资料已变化，请刷新。');
    if (item.jobSource && item.jobSource.group !== info.group) throw new AiError('仅可更改资料标签。');
    item.jobSource=jobSourceInfo(info);
    item.revision=randomUUID();
    this.db.prepare('UPDATE materials SET payload=? WHERE id=? AND workspace=?').run(JSON.stringify(item),id,page);
    return this.list(page);
  }
  copySources(from:MaterialPage,targets:MaterialPage[],sources:MaterialSelection[],forms?:PastedMaterial[]) {
    const allowed=['match','resume','letter','interview','thanks'];
    if(!allowed.includes(from)||!Array.isArray(targets)||!targets.length||targets.some(t=>t===from||!allowed.includes(t))||
       new Set(targets).size!==targets.length||!Array.isArray(sources)||(!sources.length&&!forms?.length)||sources.length>limits.files||
       new Set(sources.map(s=>s.id)).size!==sources.length)throw new AiError('请选择资料和目标工作台。');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current=this.list(from);
      const items=sources.map(s=>{
        const item=current.find(i=>i.id===s.id && i.revision===s.revision && i.purpose==='job');
        if(!item)throw new AiError('职缺资料已变化，请重新选择。');
        return item;
      });
      let used=Number(this.db.prepare('SELECT COALESCE(SUM(length(CAST(payload AS BLOB))+COALESCE(length(original),0)),0) AS n FROM materials').get()!.n);
      const insert=this.db.prepare('INSERT INTO materials(id,workspace,payload,original) SELECT ?,?,?,original FROM materials WHERE id=? AND workspace=? AND removed=0');
      for(const to of targets){
        const existing = this.posting(to);
        const incoming = items.find(i=>i.jobSource?.group==='posting');
        if (existing && incoming && (existing.sha256 !== incoming.sha256 || JSON.stringify(existing.jobSource) !== JSON.stringify(incoming.jobSource) || existing.sourceUrl !== incoming.sourceUrl))
          throw new AiError('目标工作台已有其他当前职缺，请在目标页更新。此次复制未更改任何工作台。');
        const already = this.list(to);
        const duplicate = (i:Material) => already.find(other=>other.purpose==='job' && other.sha256===i.sha256 &&
          other.sourceUrl===i.sourceUrl && JSON.stringify(other.jobSource)===JSON.stringify(i.jobSource));
        const additions = items.filter(i => !(existing && i === incoming) && !(forms && duplicate(i)));
        if (forms) {
          for (const item of items) {
            const previous=duplicate(item);
            if(previous && !previous.selected) this.update(to,previous.id,previous.revision,true);
          }
        }
        if(this.list(to).length+additions.length>limits.files)throw new AiError('目标工作台资料已满（每页最多32项）。');
        for(const item of additions){
          const copy={...item,id:randomUUID(),revision:randomUUID(),workspace:to,selected:forms!==undefined || item.jobSource?.group==='posting'};
          const payload=JSON.stringify(copy);
          used+=Buffer.byteLength(payload)+Number(this.db.prepare('SELECT COALESCE(length(original),0) AS n FROM materials WHERE id=?').get(item.id)!.n);
          if(used>limits.storedBytes)throw new AiError('本地资料空间不足。');
          insert.run(copy.id,to,payload,item.id,from);
        }
        for (const form of forms ?? []) {
          const present=this.list(to).find(i=>i.purpose==='job' && i.jobSource?.group===form.jobSource?.group &&
            i.pages[0]?.text===form.text && i.jobSource?.tag===form.jobSource?.tag &&
            (i.sourceUrl??'')===(form.sourceUrl ? (()=>{const u=webUrl(form.sourceUrl);return u.origin+u.pathname;})() : ''));
          if (present) {
            if (!present.selected) this.update(to,present.id,present.revision,true);
            continue;
          }
          if(form.jobSource?.group==='posting' && this.posting(to))
            throw new AiError('目标工作台已有其他当前职缺，请先核对目标岗位。此次交接未更改资料。');
          const saved=this.importText(to,'job',form).at(-1)!;
          if(!saved.selected)this.update(to,saved.id,saved.revision,true);
        }
      }
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  removeScreens(page:MaterialPage,id:string,revision:string,numbers:number[]) {
    const item=this.list(page).find(row=>row.id===id && row.revision===revision);
    if(!item || item.purpose!=='job' || item.sourceKind!=='web')
      throw new AiError('网页资料已变化，请刷新后重新选择截图。');
    if(!Array.isArray(numbers) || !numbers.length || numbers.length>limits.pages)
      throw new AiError('请选择已保存的截图。');
    const selected=new Set(numbers);
    if(selected.size!==numbers.length || numbers.some(n=>!Number.isInteger(n) || !item.pages.find(p=>p.number===n && p.image)))
      throw new AiError('请选择已保存的截图。');
    const text=item.pages.map(p=>p.text).filter(Boolean).join('\n\n');
    const images=item.pages.flatMap(p=>p.image && !selected.has(p.number) ? [p.image] : []);
    if(!images.length && !text.trim()) throw new AiError('请至少保留一张含内容的截图。');
    const digest=createHash('sha256').update(text);
    item.bytes=Buffer.byteLength(text);
    item.pages=(images.length ? images : [undefined]).map((image,index)=>{
      if(image) { digest.update(image); item.bytes+=imageByteSize(image); }
      return {number:index+1,source:'text',text:index===0 ? text : '',warnings:[],...(image ? {image} : {})};
    });
    item.sha256=digest.digest('hex');
    item.totalPages=item.pages.length;
    item.revision=randomUUID();
    const result=this.db.prepare("UPDATE materials SET payload=? WHERE workspace=? AND id=? AND removed=0 AND json_extract(payload,'$.revision')=?")
      .run(JSON.stringify(item),page,id,revision);
    if(!result.changes) throw new AiError('网页资料已变化，请刷新后重新选择截图。');
    return this.list(page);
  }
  removeMany(page: MaterialPage, selections: MaterialSelection[]) {
    assertMaterialPage(page);
    if (
      !Array.isArray(selections) ||
      !selections.length ||
      selections.length > limits.files ||
      selections.some((s) => !s || typeof s.id !== 'string' || typeof s.revision !== 'string')
    )
      throw new AiError('请选择有效的待移除资料。');
    if (new Set(selections.map((s) => s.id)).size !== selections.length)
      throw new AiError('待移除资料不能重复。');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const items = this.list(page);
      const selected = selections.map((s) => {
        const item = items.find((i) => i.id === s.id && i.revision === s.revision);
        if (!item)
          throw new AiError('资料已变化或不属于当前工作区，请刷新后重新选择；本批未移除。');
        return item;
      });
      const update = this.db.prepare(
        'UPDATE materials SET payload=?,removed=1 WHERE id=? AND workspace=?',
      );
      for (const item of selected) {
        item.selected = false;
        item.revision = randomUUID();
        update.run(JSON.stringify(item), item.id, page);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.list(page);
  }
  setPurpose(page: MaterialPage, id: string, revision: string, purpose: MaterialPurpose) {
    assertMaterialPage(page);
    assertPurpose(purpose);
    const item = this.list(page).find((i) => i.id === id);
    if (!item || item.revision !== revision)
      throw new AiError('资料已变化或不属于当前工作区，请刷新。');
    if (item.purpose === purpose) return this.list(page);
    item.purpose = purpose;
    if(purpose!=='job')delete item.jobSource;
    item.revision = randomUUID();
    this.db
      .prepare('UPDATE materials SET payload=? WHERE id=? AND workspace=? AND removed=0')
      .run(JSON.stringify(item), id, page);
    return this.list(page);
  }
  update(page: MaterialPage, id: string, revision: string, selected: boolean, remove = false) {
    assertMaterialPage(page);
    const item = this.list(page).find((i) => i.id === id);
    if (!item || item.revision !== revision)
      throw new AiError('资料已变化或不属于当前工作区，请刷新。');
    if (typeof selected !== 'boolean') throw new AiError('资料选择无效。');
    if (selected && item.status === 'failed') throw new AiError('解析失败的资料不能发送。');
    item.selected = selected;
    item.revision = randomUUID();
    this.db
      .prepare('UPDATE materials SET payload=?,removed=? WHERE id=? AND workspace=?')
      .run(JSON.stringify(item), remove ? 1 : 0, id, page);
    return this.list(page);
  }
  manifest(page: MaterialPage, sendImages: boolean, resumeId?:string): MaterialManifest {
    assertMaterialPage(page);
    if (typeof sendImages !== 'boolean') throw new AiError('图片发送选项无效。');
    const all = this.list(page);
    const selected = all.filter((i) => resumeId === undefined ? i.selected : i.id===resumeId && i.purpose==='resume' && i.status!=='failed');
    if (resumeId !== undefined && selected.length!==1) throw new AiError('请选择本页已解析的参考简历。');
    // These warnings are sent to the provider. Never disclose unselected filenames/URLs.
    const omitted = resumeId === undefined ? all.filter((i) => !i.selected).length : 0;
    const warnings = omitted ? [`未选中：${omitted} 项资料；其正文、名称与来源不发送。`] : [];
    const items = selected.map((i) => {
      // The website body is continuous, independent of the number of captured
      // screens. Image-only continuation sheets are optional illustrations.
      if(i.webCapture) {
        const available=i.pages.filter(p=>p.image);
        const screens=sendImages ? layoutScreens(available.map(p=>p.image!)) : [];
        if(screens.length && screens.length<available.length)
          warnings.push(i.name+'：本次附 '+screens.length+'/'+available.length+' 张截图（第 '+screens.map(n=>n+1).join('、')+' 屏），以及完整正文。');
        const pages=screens.length ? screens.map((index,n)=>({
          ...available[index],number:n+1,text:n===0 ? i.pages[0].text : '',warnings:['原网页第 '+(index+1)+' 屏'],
        })) : [{...i.pages[0],image:undefined}];
        return {...i,pages,totalPages:pages.length,
          name:[i.jobSource?.group==='posting'?'职缺内容':'职缺参考资料',i.jobSource?.tag,i.name].filter(Boolean).join(' · ')};
      }
      // Generation retains its single-request budget. The dedicated CV reader can inspect all images.
      const longFile = resumeId === undefined && sendImages && i.pages.filter(p=>p.image).length > limits.images;
      const useNotes = longFile && !!i.reading?.images && page !== 'score';
      if (longFile) warnings.push(i.name + (useNotes
        ? '：本次引用已存读图记录及正文，不再发送页面图像。'
        : '：本次仅附前 32 张页面图像及逐页文字。可用「读取参考简历」分批解读。'));
      let sentImages = 0;
      return {
        ...i,
        name:i.jobSource && i.purpose==='job'?[i.jobSource.group==='posting'?'职缺内容':'职缺参考资料',i.jobSource.tag,i.name].filter(Boolean).join(' · '):i.name,
        pages:i.pages.map(p=>{
          const include = sendImages && !useNotes && p.image && (!longFile || sentImages < limits.images);
          if (include) sentImages++;
          return {...p,image:include ? p.image : undefined};
        }),
      };
    });
    if (!sendImages && selected.some((i) => i.pages.some((p) => p.image)))
      warnings.push('本次仅发送文字：页面图像未发送，无法完成视觉评价。');
    for (const i of items) {
      warnings.push(...i.warnings.map((w) => i.name + '：' + w));
      for (const p of i.pages)
        warnings.push(...p.warnings.map((w) => `${i.name} 第${p.number}页：${w}`));
    }
    const imageCount = items.reduce((n, i) => n + i.pages.filter((p) => p.image).length, 0);
    const textCount = items.reduce((n, i) => n + i.pages.reduce((a, p) => a + p.text.length, 0) +
      (resumeId===undefined ? i.reading?.notes.length ?? 0 : 0), 0);
    const imageBytes = items.reduce(
      (n, i) => n + i.pages.reduce((a, p) => a + imageByteSize(p.image), 0),
      0,
    );
    if (resumeId === undefined) {
      const vacancyScreenCount = items.reduce(
        (n, item) => n + (item.webCapture ? item.pages.filter((page) => page.image).length : 0),
        0,
      );
      assertSendBudget(imageCount, imageBytes, textCount, vacancyScreenCount);
    }
    for (const item of items) {
      if (!item.totalPages || item.totalPages !== item.pages.length ||
          item.pages.some((sheet, index) => sheet.number !== index + 1)) {
        throw new AiError(`${item.name} 只保留了 ${item.pages.length}/${item.totalPages} 页或页码不连续，请重新导入完整文件。`);
      }
      const missing = item.pages.find(p => !p.text.trim() && !p.image);
      if (missing && !(resumeId===undefined && item.reading?.images && item.reading.notes))
        throw new AiError(`${item.name} 第 ${missing.number} 页没有可发送文字或图像，请启用页面图像或重新导入可读文件。`);
    }
    const revision = createHash('sha256')
      .update(JSON.stringify({ sendImages, items: all.map((i) => [i.id, i.revision, i.selected]) }))
      .digest('hex');
    return { revision, items, warnings, imageCount, textCount };
  }
  checked(page: MaterialPage, revision: string, sendImages: boolean) {
    const m = this.manifest(page, sendImages);
    if (m.revision !== revision) throw new AiError('资料在确认后已变化，请重新核对发送内容。');
    return m;
  }
  close() {
    this.db.close();
  }
}
export function materialContent(manifest: MaterialManifest, includeReadings=true,
  formatText: (sourceId:string, text:string) => unknown = (_, text) => text): Exclude<ChatContent, string> {
  const parts: Exclude<ChatContent, string> = [];
  for (const item of manifest.items) {
    if (item.reading && includeReadings) parts.push({type:'text',text:JSON.stringify({
      filename:item.name,source:'Prior model interpretation, verify against the original where available',notes:item.reading.notes
    })});
    for (const page of item.pages) {
      parts.push({
        type: 'text',
        text: JSON.stringify({
          sourceId: `${item.id}:p${page.number}`,
          filename: item.name,
          ...(item.purpose==='resume' && item.resumeTag ? {label:item.resumeTag} : {}),
          purpose: item.purpose,
          page: page.number,
          source: page.source,
          warnings: page.warnings,
          text: formatText(`${item.id}:p${page.number}`, page.text),
        }),
      });
      if (page.image) parts.push({ type: 'image_url', image_url: { url: page.image } });
    }
  }
  return parts;
}
export function materialSnapshot(manifest: MaterialManifest) {
  return {
    ...manifest,
    items: manifest.items.map((i) => ({
      ...i,
      pages: i.pages.map(({ image, ...p }) => ({ ...p, imageSent: !!image })),
    })),
  };
}
