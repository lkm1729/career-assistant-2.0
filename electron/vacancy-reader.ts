import { BrowserWindow, clipboard, session } from 'electron';
import { lookup } from 'node:dns/promises';
import { randomUUID } from 'node:crypto';
import { emptyVacancy, validateVacancy, type VacancyReply, type VacancyDraft } from '../shared/vacancy';
import { parseMaterial } from './material-parser';
import { publicAddress, readWeb, webUrl } from './web-material';
import { fromFields, type PageFields } from './vacancy-extract';
import { AiError } from '../shared/ai';
import { captureWebSegments } from './web-segments';
import { jijisDetail } from './jijis-detail';
import { combineWebText } from '../shared/web-verification';

function safeFailure(error: unknown) {
  return {
    ok: false as const,
    message:
      error instanceof AiError ? error.message : '暂时无法读取，请重试或补贴岗位文字、截图。',
  };
}
export async function readPublicVacancy(value: string, reference=false, parent?: BrowserWindow, signal=AbortSignal.timeout(130000)): Promise<VacancyReply> {
  const isJijis = /^https:\/\/(?:www\.)?jijis\.org\.hk\/job-search\/view\/\d+\/?(?:[?#]|$)/i.test(value);
  let draft: VacancyDraft | undefined;
  let dynamicShell = false;
  try {
    const r = await readWeb(value, signal, {}, false, !reference);
    dynamicShell = r.dynamicShell;
    draft = validateVacancy(r.vacancy ?? {
      ...emptyVacancy, url:r.url, title:r.title ?? '',
      company:/^公司：\n([^\n]+)/m.exec(r.text)?.[1] ?? '', body:r.text
    });
  } catch (error) {
    const code=error instanceof AiError ? error.diagnostic?.code : '';
    if (!parent || (code!=='WEB_CONTENT_EMPTY' && code!=='WEB_VACANCY_UNRECOGNIZED')) return safeFailure(error);
  }
  if (!parent) return draft ? {ok:true,draft} : safeFailure(undefined);
  const browser = new VacancyBrowser();
  const stop = () => browser.close();
  signal.addEventListener('abort', stop, {once:true});
  try {
    signal.throwIfAborted();
    const opened=await browser.open(value,parent,true);
    if (!opened.ok) throw new AiError(opened.message);
    return await browser.readPosting(reference, true, signal, draft, dynamicShell);
  } catch (error) {
    // A valid static excerpt remains usable even when the visual pass is unavailable.
    if (!isJijis && draft && (!signal.aborted || signal.reason?.name==='TimeoutError'))
      return {ok:true,draft,review:{id:randomUUID(),images:[],coverage:'partial'}};
    return safeFailure(error);
  } finally { signal.removeEventListener('abort',stop); browser.close(); }
}

// Runs in Chromium's isolated world. Copy only job fields, never HTML, forms or session state.
function visibleJob(): PageFields {
  const text = (el: Element | null) => (el instanceof HTMLElement ? el.innerText.trim() : '');
  const descriptionSelectors = [
    '[data-automation="jobAdDetails"]',
    '.jobs-description__content',
    '.show-more-less-html__markup',
    '#job-description',
    '[itemprop="description"]',
  ];
  let body = '',
    ambiguous = false;
  for (const selector of descriptionSelectors) {
    const nodes = Array.from(document.querySelectorAll(selector)).filter(
      (el) => text(el).length >= 40,
    );
    if (nodes.length) {
      ambiguous = nodes.length > 1;
      body = text(nodes[0]);
      break;
    }
  }
  if (!body && document.querySelectorAll('h1').length === 1) {
    const section = document.querySelector('article') ?? document.querySelector('main');
    if (section && !section.querySelector('form, input, textarea, [contenteditable="true"]')) {
      const content = text(section);
      if (
        /responsibilit|qualification|requirements?|job description|職責|职责|要求|工作內容/i.test(
          content,
        )
      )
        body = content;
    }
  }
  return {
    body: body.slice(0, 200001),
    ambiguous,
    title: text(document.querySelector('[data-automation="job-detail-title"], h1')).slice(0, 240),
    company: text(
      document.querySelector(
        '[data-automation="advertiser-name"], .topcard__org-name-link, .job-details-jobs-unified-top-card__company-name',
      ),
    ).slice(0, 240),
    scripts: Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
      .slice(0, 20)
      .map((el) => el.textContent ?? '')
      .filter((s) => s.length <= 500000),
  };
}
// Serialized into an isolated Chromium world. Read rendered text nodes, including card
// labels and descriptions, while keeping form controls and navigation out of the evidence.
export function visibleReference(publicPage = false, useSelection = true) {
  const skip = 'script,style,noscript,template,nav,[role=navigation],form,input,button,textarea,select,[contenteditable]:not([contenteditable=false]),[hidden],[aria-hidden=true]';
  const title = (document.querySelector('h1')?.textContent?.trim() || document.title).slice(0,240);
  const selection = window.getSelection();
  if (!publicPage && useSelection && selection?.toString().trim()) {
    const range = selection.getRangeAt(0);
    if (selection.anchorNode?.parentElement?.closest(skip) || selection.focusNode?.parentElement?.closest(skip) ||
        range.cloneContents().querySelector(skip)) return {title,body:''};
    return {title,body:selection.toString().trim().slice(0,200001)};
  }
  const roots = publicPage ? [document.body] : Array.from(document.querySelectorAll('main,article,[role=main]'))
    .filter(n => !n.parentElement?.closest('main,article,[role=main]'));
  const paragraphs:string[] = [];
  let length = 0;
  let previous:Element|null = null;
  let visited = 0;
  for (const root of roots) {
    if (!root || root.closest(skip)) continue;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node instanceof Element) {
          if (node.matches(skip) || (node instanceof HTMLElement && !node.checkVisibility({visibilityProperty:true}) && getComputedStyle(node).display !== 'contents'))
            return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let node:Node|null;
    while ((node=walker.nextNode())) {
      if (++visited>150000) throw Error('页面内容过多，请选择相应章节。');
      const value = node.textContent?.replace(/\s+/g,' ').trim();
      if (!value) continue;
      const block = node.parentElement?.closest('p,li,div,section,article,main,h1,h2,h3,h4,h5,h6,dt,dd,td,th,figcaption,blockquote') ?? root;
      if (previous === block && paragraphs.length) paragraphs[paragraphs.length-1] += ' ' + value;
      else paragraphs.push(value);
      previous = block;
      length += value.length + 2;
      if (length>200000) return {title,body:' '.repeat(200000)+'!'};
    }
  }
  return {title,body:paragraphs.join('\n\n')};
}
function samePosting(start: URL, current: URL) {
  if (/^(www\.)?jijis\.org\.hk$/i.test(start.hostname)) {
    const detailId = (u: URL) => /^\/job-search\/view\/(\d+)\/?$/.exec(u.pathname)?.[1];
    return (
      /^(www\.)?jijis\.org\.hk$/i.test(current.hostname) &&
      current.protocol === start.protocol &&
      current.port === start.port &&
      !!detailId(start) &&
      detailId(start) === detailId(current)
    );
  }
  if (current.origin !== start.origin) return false;
  const jobId = (u: URL) =>
    u.searchParams.get('currentJobId') ??
    u.searchParams.get('jobId') ??
    /\/(?:job|jobs\/view)\/(?:[^/]*-)?(\d+)\/?$/i.exec(u.pathname)?.[1];
  if (jobId(start)) return jobId(start) === jobId(current);
  return (
    current.pathname.replace(/\/$/, '') === start.pathname.replace(/\/$/, '') &&
    [...start.searchParams].every(
      ([k, v]) => /^(utm_|ref$|tracking|trk|source$)/i.test(k) || current.searchParams.get(k) === v,
    )
  );
}
export class VacancyBrowser {
  private win?: BrowserWindow;
  private original?: URL;
  get sourceUrl() { return this.original?.href; }
  private recognizerBusy = false;
  close() {
    this.win?.destroy();
    this.win = undefined;
    this.original = undefined;
  }
  async open(value: string, parent: BrowserWindow, background = false, profile = false) {
    try {
      const url = webUrl(value);
      this.close();
      const isolated = session.fromPartition('vacancy-' + randomUUID(), { cache: false });
      isolated.setPermissionCheckHandler(() => false);
      isolated.setPermissionRequestHandler((_wc, _permission, done) => done(false));
      isolated.on('will-download', (e) => e.preventDefault());
      const publicHosts = new Map<string, Promise<boolean>>();
      isolated.webRequest.onBeforeRequest((details, done) => {
        let target: URL;
        try {
          target = new URL(details.url);
          if (background && (details.method !== 'GET' || (details.resourceType === 'mainFrame' && target.origin !== url.origin)))
            return done({cancel:true});
          if (
            target.protocol !== 'https:' ||
            target.username ||
            target.password ||
            (target.port && target.port !== '443')
          )
            return done({ cancel: true });
        } catch {
          return done({ cancel: true });
        }
        let allowed = publicHosts.get(target.hostname);
        if (!allowed) {
          allowed = lookup(target.hostname, { all: true, family: 4 })
            .then((ips) => ips.length > 0 && ips.every((a) => publicAddress(a.address)))
            .catch(() => false);
          publicHosts.set(target.hostname, allowed);
        }
        void allowed.then((ok) => done({ cancel: !ok }));
      });
      const win = new BrowserWindow({
        parent,
        width: 1100,
        height: 780,
        show: false,
        autoHideMenuBar: true,
        webPreferences: {
          session: isolated,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          backgroundThrottling: !background,
          devTools: false,
          webviewTag: false,
        },
      });
      this.win = win;
      this.original = url;
      const title = () => {
        try {
          win.setTitle((profile ? '履历网站 · ' : '职缺浏览 · ') + new URL(win.webContents.getURL()).origin);
        } catch {
          win.setTitle('职缺浏览');
        }
      };
      win.on('page-title-updated', (e) => {
        e.preventDefault();
        title();
      });
      win.webContents.on('did-navigate', title);
      const allowTop = (value: string) => {
        try {
          const u = new URL(value);
          return (
            u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443')
          );
        } catch {
          return false;
        }
      };
      win.webContents.on('will-navigate', (event, next) => {
        if (!allowTop(next)) event.preventDefault();
      });
      win.webContents.on('will-redirect', (event, next) => {
        if (!allowTop(next)) event.preventDefault();
      });
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-attach-webview', (e) => e.preventDefault());
      win.on('closed', () => {
        if (this.win === win) {
          this.win = undefined;
          this.original = undefined;
        }
        void isolated.clearStorageData().catch(() => {});
      });
      if (background) {
        const ready = new Promise<void>((resolve,reject) => {
          win.webContents.once('dom-ready', resolve);
          win.once('closed', () => reject(new Error('网页读取已结束。')));
        });
        // Some public pages wait on slow third-party assets after their DOM is ready.
        await Promise.race([ready, win.loadURL(url.href)]);
      } else {
        if (process.env.CAREER_TEST_MODE !== '1') win.show();
        void win.loadURL(url.href).catch(() => {});
      }
      return {
        ok: true,
        message: '如有需要，请登录或展开职位描述，然后回到主窗口点「继续读取」。',
      };
    } catch (e) {
      return safeFailure(e);
    }
  }
  private async requireReadablePage(wc: Electron.WebContents) {
    const signingIn = await wc.executeJavaScriptInIsolatedWorld(999,[{code:
      "Array.from(document.querySelectorAll('input[type=password],input[autocomplete=one-time-code]')).some(e=>e.checkVisibility({visibilityProperty:true}))"
    }]);
    if (signingIn) throw new AiError('请先在内置浏览器完成登录并关闭登录对话框。');
  }
  async captureProfile(value: string, withImage: boolean, signal:AbortSignal, publicPage=false) {
    const win = this.win;
    const url = webUrl(value);
    const check = () => {
      signal.throwIfAborted();
      if (!win || win !== this.win || win.isDestroyed() || this.original?.href !== url.href ||
          !samePosting(url, new URL(win.webContents.getURL())))
        throw new AiError('请在内置浏览器返回原履历网页，再读取。');
    };
    check();
    const wc = win!.webContents;
    const checkLogin = async () => {
      await this.requireReadablePage(wc);
      check();
    };
    const paragraphs = new Set<string>();
    let title='', textChars=0;
    const readText = async () => {
      const data = await wc.executeJavaScriptInIsolatedWorld(999,[{code:'('+visibleReference.toString()+')('+publicPage+',false)'}]);
      if (typeof data.body!=='string' || data.body.length>200000) throw new AiError('网页文字超过 200,000 字符，请分段整理。');
      title=data.title;
      for (const p of data.body.split('\n\n')) if (p && !paragraphs.has(p)) {
        textChars += p.length+(paragraphs.size?2:0);
        if (textChars>85000) throw new AiError('履历网页文字超过 85,000 字符，请分段整理。');
        paragraphs.add(p);
      }
    };
    const {images,coverage} = await captureWebSegments(wc,{images:withImage,check:checkLogin,readText});
    if (!paragraphs.size && !images.length) throw new AiError('请先展开履历内容再读取。');
    return {title,text:[...paragraphs].join('\n\n'),image:images[0],
      ...(images.length>1?{extraImages:images.slice(1)}:{}),coverage};
  }
  async publicProfile(value:string, parent:BrowserWindow, image:boolean, signal:AbortSignal) {
    const bounded=AbortSignal.any([signal,AbortSignal.timeout(70000)]);
    const stop=()=>this.close();
    bounded.addEventListener('abort',stop,{once:true});
    try {
      bounded.throwIfAborted();
      const opened=await this.open(value,parent,true,true);
      if(!opened.ok) throw new AiError(opened.message);
      return await this.captureProfile(value,image,bounded,true);
    } finally {bounded.removeEventListener('abort',stop);this.close();}
  }
  async renderPublic(value:string, parent:BrowserWindow, withImage:boolean, signal:AbortSignal) {
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(24000)]);
    const close = () => this.close();
    bounded.addEventListener('abort', close, {once:true});
    try {
      bounded.throwIfAborted();
      const opened = await this.open(value,parent,true);
      if (!opened.ok || !this.win) throw new AiError('网页无法载入，请核对地址或使用内置浏览器。');
      const wc=this.win.webContents;
      const start=this.original!;
      const check=()=>{
        bounded.throwIfAborted();
        if (wc.isDestroyed() || !samePosting(start,new URL(wc.getURL())))
          throw new AiError('网页已跳转，请核对并选择最终页面。');
      };
      check();
      await wc.executeJavaScriptInIsolatedWorld(999,[{code:`(async()=>{
        const pause=ms=>new Promise(r=>setTimeout(r,ms));
        await pause(450);
        for(let i=0;i<16;i++){
          const y=scrollY;
          scrollBy({top:innerHeight*.85,behavior:'instant'});
          await pause(110);
          if(scrollY===y)break;
        }
        scrollTo({top:0,behavior:'instant'});await pause(300);
      })()`}]);
      check();
      const {title,body}=await wc.executeJavaScriptInIsolatedWorld(999,[{code:'('+visibleReference.toString()+')(true)'}]);
      await this.requireReadablePage(wc);
      check();
      if (typeof body !== 'string' || body.length>200000) throw new AiError('网页超过正文预算，请分段引用。');
      if (!body.trim() && !withImage) throw new AiError('网页没有可读取的文字，可选择页面截图。');
      const shot=withImage?await wc.capturePage(undefined,{stayHidden:true,stayAwake:true}):null;
      if (shot) await this.requireReadablePage(wc);
      check();
      if (shot?.isEmpty()) throw new AiError('未能截取页面，请重新读取。');
      return {url:start.origin+start.pathname,title,text:body,
        image:shot?'data:image/jpeg;base64,'+shot.toJPEG(82).toString('base64'):undefined,
        warnings:[withImage?'正文来自当前加载的页面，截图仅覆盖首屏。':'正文来自当前加载的页面，未附截图。']};
    } finally {bounded.removeEventListener('abort',close);this.close();}
  }
  async readPosting(reference:boolean, publicPage:boolean, signal:AbortSignal, initial?:VacancyDraft, dynamicShell=false): Promise<VacancyReply> {
    const win=this.win, start=this.original;
    if (!win || win.isDestroyed() || !start) throw new AiError('请先打开职缺浏览窗口。');
    const wc=win.webContents, here=wc.getURL();
    const check=async () => {
      signal.throwIfAborted();
      if (this.win!==win || wc.isDestroyed() || !here || wc.getURL()!==here || !samePosting(start,new URL(here)))
        throw new AiError('请先在浏览窗口回到原来的职缺详情，再继续读取。');
      await this.requireReadablePage(wc);
      if (this.win!==win || wc.isDestroyed() || wc.getURL()!==here) throw new AiError('网页已切换，请在目标职缺重新读取。');
    };
    await check();
    const url=start.origin+start.pathname;
    const scopedJijis=/^(www\.)?jijis\.org\.hk$/i.test(start.hostname) && /^\/job-search\/view\/\d+\/?$/.test(start.pathname);
    if(scopedJijis) initial=undefined; // A static SPA shell cannot verify the intended posting.
    let rendered:VacancyDraft|undefined;
    let pendingSections=false;
    const readText=async () => {
      let current:VacancyDraft|undefined;
      if (reference && !scopedJijis) {
        const data=await wc.executeJavaScriptInIsolatedWorld(999,[{code:'('+visibleReference.toString()+')('+publicPage+')'}]);
        if (data.body?.length>200000) throw new AiError('网页过长，请选中要引用的段落后重试。');
        if (data.body?.trim()) current=validateVacancy({...emptyVacancy,url,title:data.title,body:data.body});
      } else {
        const data:PageFields=await wc.executeJavaScriptInIsolatedWorld(999,[{code:'('+(scopedJijis?jijisDetail:visibleJob).toString()+')()'}]);
        pendingSections=!!data.pendingSections;
        current=fromFields(data,url);
        if (current && !data.ambiguous && data.body.trim().length>=40)
          current.body=combineWebText(current.body,data.body);
      }
      if (current) {
        const body=scopedJijis ? current.body : combineWebText(rendered?.body ?? '',current.body);
        rendered=validateVacancy({...current,body});
      }
    };
    // JIJIS renders the job description and requirements independently. A valid
    // description alone does not show that the requirements have finished loading.

    if (scopedJijis) {
      await readText();
      const until=Date.now()+4500;
      while (pendingSections && Date.now()<until) {
        await new Promise(r=>setTimeout(r,250)); await check(); await readText();
      }
    }
    const captureOptions={images:true,vacancy:true,check,readText, maskScreenshot:async()=>{
      // Match the screenshot to the public content being read. Forms and session UI
      // must stay out of any image that could later be sent to a provider.
      const active=':root[data-ca-capturing] ';
      let css=active+':is(nav,[role=navigation],form,input,textarea,select,[contenteditable=true],[role=dialog],[role=menu],iframe) {visibility:hidden!important}';
      if(scopedJijis) {
        const data:PageFields=await wc.executeJavaScriptInIsolatedWorld(999,[{code:'('+jijisDetail.toString()+')(true)'}]);
        if(!data.body)throw new AiError('请在内置浏览器登录并展开目标职缺。');
        css=active+'body,'+active+'body *{visibility:hidden!important}'+active+'body [data-ca-job-ink]{visibility:visible!important}';
      }
      const key=await wc.insertCSS(css,{cssOrigin:'user'});
      await wc.executeJavaScriptInIsolatedWorld(999,[{code:"document.documentElement.setAttribute('data-ca-capturing','');void document.body.offsetHeight"}]);
      return async()=>{
        if(wc.isDestroyed())return;
        await wc.executeJavaScriptInIsolatedWorld(999,[{code:"document.documentElement.removeAttribute('data-ca-capturing');void document.body.offsetHeight"}]);
        await wc.removeInsertedCSS(key);
        if(scopedJijis)await wc.executeJavaScriptInIsolatedWorld(999,[{code:"document.querySelectorAll('[data-ca-job-ink]').forEach(n=>n.removeAttribute('data-ca-job-ink'))"}]);
      };
    }};
    const {images,coverage}=await captureWebSegments(wc,captureOptions);
    // A slow SPA may render its first scoped job card after the first viewport settles.
    // Re-capture the loaded page in that case; never expose screenshots of a login shell.
    if (!rendered && !initial) {
      const until=Date.now()+2800;
      while (!rendered && Date.now()<until) {
        await new Promise(r=>setTimeout(r,250)); await check(); await readText();
      }
      if (rendered) {
        const verified=await captureWebSegments(wc,captureOptions);
        return {ok:true,draft:rendered,review:{id:randomUUID(),...verified}};
      }
    }
    if (!initial && !rendered) throw new AiError(reference ? '请在原网页选中或展开要引用的资料，再点「继续读取」。' :
      '请在内置浏览器登录或展开目标职缺的职责和要求，再点「继续读取」。');
    const draft=rendered && scopedJijis ? rendered : rendered && initial ? validateVacancy({...initial,
      title:initial.title || rendered.title, company:initial.company || rendered.company,
      body:dynamicShell ? rendered.body : combineWebText(initial.body,rendered.body)
    }) : (rendered ?? initial)!;
    return {ok:true,draft,review:{id:randomUUID(),images,coverage:pendingSections?'partial':coverage}};
  }
  async capture(reference=false, signal=AbortSignal.timeout(70000)): Promise<VacancyReply> {
    try {
      const result=await this.readPosting(reference,false,signal);
      this.close();
      return result;
    } catch (e) { return safeFailure(e); }
  }
  async returnToPosting() {
    if (!this.win || this.win.isDestroyed() || !this.original)
      return { ok: false, message: '请先打开职缺浏览窗口。' };
    const win = this.win;
    if (process.env.CAREER_TEST_MODE !== '1') win.focus();
    void win.loadURL(this.original.href).catch(() => {});
    return {
      ok: true,
      message: '已在同一个浏览窗口重新打开原职缺。看到职责和要求后点「继续读取」。',
    };
  }
  async screenshot(): Promise<VacancyReply> {
    if (this.recognizerBusy) return { ok: false, message: '正在识别上一张截图。' };
    this.recognizerBusy = true;
    try {
      const item = (await clipboard.read()).find((entry) => entry.types.includes('image/png'));
      if (!item) throw new AiError('剪贴板里没有截图。请先用 Win + Shift + S 截取职缺正文。');
      const blob = await item.getType('image/png');
      if (!(blob instanceof Blob) || !blob.size || blob.size > 50 * 1024 * 1024)
        throw new AiError('图片无内容或超过 50 MiB，请缩小后重试。');
      const png = Buffer.from(await blob.arrayBuffer());
      if (png.length < 24 || png.readUInt32BE(16) * png.readUInt32BE(20) > 20000000)
        throw new AiError('请只截取职缺正文区域后重试。');
      const parsed = await parseMaterial('png', png, AbortSignal.timeout(150000));
      const body = parsed.pages
        .map((p) => p.text)
        .join('\n')
        .trim();
      if (!body) throw new AiError('未识别到文字。请换一张更清晰的截图或粘贴正文。');
      return { ok: true, draft: validateVacancy({ ...emptyVacancy, body }) };
    } catch (e) {
      return safeFailure(e);
    } finally {
      this.recognizerBusy = false;
    }
  }
}
