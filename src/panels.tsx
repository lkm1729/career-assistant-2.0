import { emailDocument } from '../shared/email-document';
import {UiLabel} from './ui-locale';
import {ThankYouFields} from './ThankYouFields';
import {useUi} from './ui-locale';
import { versionLabel } from '../shared/version-display';
import { ProfileImport } from './CandidateProfile';
import type { CandidateProfile } from '../shared/candidate-profile';
import {externalLink} from '../shared/letter-print';
import {letterBlocks, resumeBlocks} from './letter-markdown';
import {contactLinks} from './contact-links';
import {ContactLink} from './ContactLink';
import {cvLayout} from '../shared/resume-layout';
import { withoutCvIntroRule } from '../shared/writing-format';
import {LetterFocus} from './LetterFocus';
import { layoutCss, printStyle, type PrintBlock } from '../shared/print-document';
import { WordLayoutSheet } from './WordLayoutSheet';
import { PrintSheet } from './PrintSheet';
import { Mail, Palette, Star, Pointer } from 'lucide-react';
import { DesignStudio, CloudExport, TypeSettings } from './DesignStudio';
import {letterOptions,type LetterStyle} from '../shared/letter-style';
import { Modal } from './Modal';
import { ConnectionBadge } from './RunInfo';
import { resolvedConnection } from '../shared/models';
import { ResultHeader, ResultJump } from './ResultHeader';
import { referenceLabels, readableReferences } from '../shared/reference-display';
import { Materials } from './Materials';
import type { ScoreState } from './useScore';
import type { MatchState } from './useMatch';
import type { InterviewState } from './useInterview';
import { ModelPicker, PageParameters } from './ModelPicker';
import { useAi } from './useAi';
import { GeneratedAdvice } from './ai-controls';
import { useState, useRef, useEffect, useMemo, useContext } from 'react';
import { UiLocale } from './ui-locale';
import Markdown from 'react-markdown';
import bracketPlaceholderPlugin from './placeholder-markdown';
import { MarkedText } from './MarkedText';
import {
  FileText,
  ImagePlus,
  Paperclip,
  Link2,
  LockKeyhole,
  Sparkles,
  Copy,
  Download,
  ArrowUpRight,
  History as HistoryIcon,
  PencilLine,
  ScanLine,
  Check,
  ChevronRight,
} from 'lucide-react';
import type { WorkspaceDraft, WorkspaceId, ViewMode } from '../shared/contracts';
import { defaultPrompts } from '../shared/contracts';
import { pages, dimensions } from './content';
import { SystemPrompt } from './controls';

export function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 255 170" fill="none" aria-hidden="true">
      <defs><linearGradient id="sunset-art" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#bea2e1"/><stop offset=".55" stopColor="#efd0df"/><stop offset="1" stopColor="#ffe5a2"/></linearGradient></defs>
      <circle cx="143" cy="88" r="74" fill="url(#sunset-art)" opacity=".72"/>
      <circle cx="208" cy="42" r="5" fill="var(--accent)" opacity=".28" />
      <path
        d="M53 119l9-4m-2 12l7-5M210 104l10 4m-13 3l7 6"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".4"
      />
      <g transform="rotate(-10 130 85)">
        <rect
          x="87"
          y="21"
          width="98"
          height="128"
          rx="12"
          fill="var(--surface)"
          stroke="var(--line)"
          strokeWidth="1.5"
        />
        <circle cx="113" cy="49" r="12" fill="var(--accent-soft)" />
        <path
          d="M108 50a5 5 0 0110 0m-11 7a7 7 0 0112 0"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <rect x="135" y="41" width="34" height="5" rx="2.5" fill="var(--text)" opacity=".7" />
        <rect x="135" y="52" width="25" height="4" rx="2" fill="var(--muted)" opacity=".4" />
        {[78, 88, 98, 119, 129].map((y, i) => (
          <rect
            key={y}
            x="102"
            y={y}
            width={i === 2 || i === 4 ? 43 : 67}
            height="4"
            rx="2"
            fill="var(--muted)"
            opacity=".22"
          />
        ))}
      </g>
      <rect
        x="164"
        y="113"
        width="47"
        height="36"
        rx="12"
        fill="var(--accent)"
        transform="rotate(8 188 131)"
      />
      <path
        d="M179 130l6 6 12-13"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M73 60V44m-8 8h16" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
export function InputPanel({
  helperId,
  resumeDocument,
  id,
  draft,
  onChange,
  onSettings,
  profile,
  score,
  match,
  interview,
}: {
  interview?: InterviewState;
  resumeDocument?: string;
  helperId?: string;
  profile?: CandidateProfile | null;
  score?: ScoreState;
  match?: MatchState;
  id: WorkspaceId;
  draft: WorkspaceDraft;
  onChange: (patch: Partial<WorkspaceDraft>) => void;
  onSettings: () => void;
}) {
  const t=useUi();
  const ai = useAi();
  const page = pages[id];
  const pending =
    id === 'interview'
      ? interview!.busy || interview!.preparing
      : id === 'match'
        ? match!.busy || match!.preparing
        : id === 'score'
          ? score!.busy || score!.preparing
          : ai.pageBusy;
  return (
    <section className="card input-panel" aria-labelledby="input-heading">
      <fieldset className="workspace-fields" disabled={pending}>
        <div className="card-heading">
          <div className="section-title">
            <span className="step-number">01</span>
            <h2 id="input-heading"><UiLabel>{"输入资料"}</UiLabel></h2>
          </div>
          <ModelPicker page={id} onSettings={onSettings} />
        </div>
        <PageParameters key={`parameters-${id}`} page={id} />
        {id==='letter' && <div className="design-fields letter-options">
          {(Object.keys(letterOptions) as (keyof LetterStyle)[]).map(k=><label key={k}>{t({length:'求职信篇幅',format:'信件格式',tone:'文风'}[k])}
            <select className="themed-field" value={draft.letterStyle?.[k]??''} onChange={e=>onChange({letterStyle:{...draft.letterStyle,[k]:e.target.value||undefined}})}>
              <option value="">{t('遵循撰写要求')}</option>
              {letterOptions[k].map(v=><option key={v} value={v}>{t(v)}</option>)}
            </select></label>)}
        </div>}
        {id==="thanks"? <ThankYouFields draft={draft} onChange={onChange}/>:id!=='match' && id!=='interview' && <><div className="prompt-heading"><label className="field-label" htmlFor="user-prompt">
          {t(page.inputLabel)}
          {id === 'score' && <span className="optional">选填</span>}
        </label>
        {id==='letter' && <LetterFocus draft={draft} cv={resumeDocument ?? ''} profile={profile ?? null}
          match={match?.current ?? null} apply={prompt=>onChange({prompt})}/>}
        </div>
        <div className="prompt-wrap">
          <textarea
            id="user-prompt"
            className="prompt-input"
            placeholder={t(page.placeholder)}
            value={draft.prompt}
            maxLength={100000}
            onChange={(event) =>
              onChange({
                prompt: event.target.value,
                ...(id === 'resume' ? { applicationJob: undefined } : {}),
              })
            }
          />
          <span className="character-count">{draft.prompt.length.toLocaleString()} {t("字符")}</span>
        </div>
        </>}
        {id === 'interview' && (
          <label className="score-paste">
            {t("简历详情（仅本页使用）")}
            <textarea
              aria-label="面试使用的简历详情"
              rows={8}
              maxLength={500000}
              value={draft.resumeText ?? ''}
              onChange={(e) => onChange({ resumeText: e.target.value })}
              placeholder={t("粘贴用于面试的简历正文或经历摘要。")}
            />
          </label>
        )}
        {id === 'letter' && (
          <label className="score-paste">
            {t("用于撰写的简历正文")}
            <textarea
              aria-label="求职信使用的简历正文"
              rows={7}
              maxLength={500000}
              value={draft.resumeText ?? ''}
              onChange={(e) => onChange({ resumeText: e.target.value })}
              placeholder={t("粘贴希望用于求职信的简历正文或经历摘要。")}
            />
          </label>
        )}
        {id !== 'score' && id !== 'thanks' && (
          <ProfileImport profile={profile ?? null}
            limit={(id === 'resume' ? 100000 : 500000) - (id === 'match' ? draft.document : id === 'resume' ? draft.prompt : draft.resumeText ?? '').length - 2}
            onUse={text=>{
              const field = id === 'match' ? 'document' : id === 'resume' ? 'prompt' : 'resumeText';
              onChange({[field]:[draft[field],text].filter(Boolean).join('\n\n')});
            }}/>
        )}
        {id === 'match' && (
          <label className="score-paste">
            <UiLabel>{"本页简历正文"}</UiLabel>
            <textarea
              aria-label="匹配使用的简历正文"
              rows={8}
              maxLength={500000}
              value={draft.document}
              onChange={(e) => onChange({ document: e.target.value })}
              placeholder={t("粘贴用于对照岗位要求的简历正文。")}
            />
          </label>
        )}
        {id === 'score' && (
          <label className="score-paste">
            本页简历文字（可替代附件，不能评价视觉排版）
            <textarea
              aria-label="评分简历文字"
              rows={7}
              maxLength={100000}
              value={draft.document}
              onChange={(e) => onChange({ document: e.target.value })}
            />
          </label>
        )}
        <section className="reference-cvs">
          <h2>{t('参考简历')}</h2>
          <Materials key={id} page={id} resumeOnly helperId={helperId}/>
        </section>
        {['match','letter','interview'].includes(id) && draft.evidenceText?.trim() && <details>
          <summary>{t('旧版补充资料（随本页发送）')}</summary>
          <pre className="vacancy-snippet">{draft.evidenceText}</pre>
          <button className="secondary" type="button" onClick={()=>{
            const key=id==='match'?'document':'resumeText';
            const combined=[draft[key],draft.evidenceText].filter(Boolean).join('\n\n');
            if(combined.length<=500000)onChange({[key]:combined,evidenceText:''});
          }} disabled={[(id==='match'?draft.document:draft.resumeText),draft.evidenceText].filter(Boolean).join('\n\n').length>500000}>
            {t('移入本页履历正文')}
          </button>
        </details>}
        <SystemPrompt
          page={id}
          key={`prompt-${id}`}
          value={draft.systemPrompt}
          defaultValue={defaultPrompts[id]}
          onChange={(systemPrompt) => onChange({ systemPrompt })}
        />
      </fieldset>
      <ConnectionBadge
        connection={
          id === 'interview' && interview?.busy
            ? interview.runningConnection
            : id === 'score' && score?.busy
              ? score.runningConnection
              : id === 'match' && match?.busy
                ? match.runningConnection
                : (id === 'resume' || id === 'letter' || id === 'thanks') && ai.pageBusy && ai.generating
                  ? ai.runningConnection
                  : ai.catalog
                    ? resolvedConnection(ai.catalog, id)
                    : null
        }
        label={
          (id === 'interview' && interview?.busy) ||
          (id === 'score' && score?.busy) ||
          (id === 'match' && match?.busy) ||
          ((id === 'resume' || id === 'letter' || id === 'thanks') && ai.pageBusy && ai.generating)
            ? '本次运行使用'
            : '下次使用'
        }
      />
      <div className="input-footer">
        <div className="privacy-note">
          <LockKeyhole size={14} />
          <span>{t("草稿本地保存；生成前确认发送内容")}</span>
        </div>
        <button
          className="primary"
          disabled={
            (id === 'interview'
              ? !ai.catalog?.pages.interview.modelId
              : id === 'match'
                ? !ai.catalog?.pages.match.modelId
                : id === 'score'
                  ? !ai.catalog?.pages.score.modelId
                  : !ai.connection) ||
            ai.busy ||
            !!ai.testing
          }
          onClick={() =>
            void (id === 'interview'
              ? interview!.prepare()
              : id === 'score'
                ? score!.prepare()
                : id === 'match'
                  ? match!.prepare()
                  : ai.prepare())
          }
          title={id !== 'match' ? '发送前将展示资料与供应商供确认' : '发送前将展示岗位与简历供确认'}
        >
          <Sparkles size={17} />
          {t(page.action)}
          <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="result-navigation">
        <ResultJump page={id} />
        <span>{t("回答、分项依据与建议在下方独立展示")}</span>
      </div>
      <p className="stage-caption">
        {id === 'interview'
          ? t('面试回答以本页岗位和简历为依据。')
          : id === 'resume' || id === 'letter' || id === 'thanks'
            ? id === 'resume'
              ? t('可从个人履历引用已读取的项目网页。')
              : t(id === 'thanks' ? '按本页面试讨论撰写并调整感谢信。' : '支持本页简历、岗位与补充材料生成、调整和恢复求职信；发送前单独确认。')
            : id === 'score'
              ? '固定30/30/20/20权重；视觉缺失或覆盖不完整时仅显示部分评价。'
              : t("逐项核实岗位与简历证据；覆盖率不是录用概率或招聘方ATS分数。")}
      </p>
    </section>
  );
}
const markdownComponents = {
  a: ({ children,href }: { children?: React.ReactNode;href?:string }) => (
    <span className="inert-link" data-print-url={href && externalLink(href)}>{children}</span>
  ),
  img: ({ alt }: { alt?: string }) => (
    <span className="image-placeholder">[图片：{alt || '未加载'}]</span>
  ),
};
const resumeComponents = {...markdownComponents, a: ({children, href}:{children?:React.ReactNode;href?:string}) =>
  <ContactLink href={href} className="inert-link">{children}</ContactLink>};
const resumePlugins = [contactLinks];
export function WritingPanel({
  id,
  draft,
  onChange,
  onHistory,
  editRequest,
}: {
  id: WorkspaceId;
  draft: WorkspaceDraft;
  onChange: (patch: Partial<WorkspaceDraft>) => void;
  onHistory: () => void;
  editRequest: number;
}) {
  const t=useUi();
  const language = useContext(UiLocale);
  const ai = useAi();
  const [mode, setMode] = useState<ViewMode>('preview');
  useEffect(() => {
    if (editRequest) setMode('source');
  }, [editRequest]);
  const [message, setMessage] = useState('');
  const [copyNotice, setCopyNotice] = useState(0);
  const copyAttempt = useRef(0);
  useEffect(() => {
    if (!copyNotice) return;
    const timer = setTimeout(() => setCopyNotice(0), 2200);
    return () => clearTimeout(timer);
  }, [copyNotice]);
  useEffect(() => {
    copyAttempt.current++;
    setCopyNotice(0);
    return () => {
      copyAttempt.current++;
    };
  }, [id]);
  const previewRef = useRef<HTMLDivElement>(null);
  const [printBlocks, setPrintBlocks] = useState<PrintBlock[] | null>(null);
  const [printMessage, setPrintMessage] = useState('');
  const [printing, setPrinting] = useState(false);

  const [designBusy,setDesignBusy] = useState(false);
  const exportLock=useRef(false);
  async function runExport(work:()=>Promise<string>) {
    if(exportLock.current || designBusy)return;
    exportLock.current=true;setPrinting(true);setPrintMessage('');
    try { setPrintMessage(await work()); }
    catch (error) {
      const known = (error as Error).message?.replace(/^Error invoking remote method '[^']+': Error: /, '');
      setPrintMessage(known && /^(Google|Canva|请|无法|账号|授权)/.test(known) ? known : '导出未完成，请检查目标位置或账号授权后重试。');
    }
    finally {exportLock.current=false;setPrinting(false);}
  }
  function showPrint() {
    setPrintMessage('');
    setPrintBlocks(id === 'resume' ? resumeBlocks(displayDocument) : letterDocument);
  }
  const version = ai.versions.find((v) => v.number === draft.currentVersionNumber);
  const labels = useMemo(() => referenceLabels(version?.materials), [version?.materials]);
  const displayDocument = useMemo(
    () => readableReferences(id === 'resume' ? withoutCvIntroRule(draft.document) : draft.document, labels, true),
    [id, draft.document, labels],
  );
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const letterDocument = useMemo(() => id === 'letter' || id === 'thanks' ? letterBlocks(displayDocument) : [], [displayDocument,id]);
  const email = useMemo(() => id === 'thanks' ? emailDocument(letterDocument) : null, [letterDocument,id]);
  const exportLayout = id === 'resume' ? cvLayout(draft.resumeLayout) : draft.resumeLayout ?? {};
  // Confirmation/stream state must not reparse an unchanged document. The exact text
  // remains the dependency, so edits, clear/undo and version changes invalidate it.
  const renderedDocument = useMemo(
    () => (
      <Markdown
        skipHtml
        components={id === 'resume' ? resumeComponents : markdownComponents}
        remarkPlugins={id === 'resume' ? resumePlugins : undefined}
        rehypePlugins={[bracketPlaceholderPlugin]}
      >
        {displayDocument}
      </Markdown>
    ),
    [displayDocument,id],
  );
  const page = pages[id];
  // The rendered Markdown tree supplies deterministic text without executing HTML or loading remote resources.
  const plainText = () => email ? email.text : id==='letter' ? letterDocument.map(b=>b.kind==='li'?(b.marker??'•')+' '+b.text:b.text).join('\n\n') : previewRef.current?.innerText?.trim() ?? '';
  async function copy() {
    const attempt = ++copyAttempt.current;
    setCopyNotice(0);
    try {
      if (!window.career) throw new Error('Desktop clipboard unavailable');
      await window.career.copyDocument(
        id as 'resume' | 'letter' | 'thanks',
        mode === 'raw' ? plainText() : mode === 'source' ? draft.document : displayDocument,
        id === 'thanks' && mode === 'preview',
      );
      if (attempt !== copyAttempt.current) return;
      setMessage('内容已复制');
      setCopyNotice(attempt);
    } catch {
      if (attempt !== copyAttempt.current) return;
      setMessage('复制失败，请在编辑区手动选择复制');
    }
  }
  async function exportDraft() {
    try {
      const saved = await window.career?.exportDocument(
        id,
        mode === 'raw' ? 'txt' : 'md',
        mode === 'raw' ? plainText() : mode === 'source' ? draft.document : displayDocument,
      );
      setMessage(saved ? '草稿已导出' : '已取消导出');
    } catch {
      setMessage('导出失败，草稿仍保留在工作区');
    }
  }
  return (
    <>
      {copyNotice > 0 && (
        <div
          key={copyNotice}
          className="copy-toast"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <Check size={16} aria-hidden="true" />
          {t("内容已复制")}
        </div>
      )}
      <fieldset className="workspace-fields" disabled={ai.pageBusy}>
        <section
          className="card output-panel ai-result-panel"
          aria-label={id === 'thanks' ? '感谢信 AI 回答区' : id === 'letter' ? '求职信 AI 回答区' : '简历 AI 回答区'}
        >
          <ResultHeader
            title={t(page.output)}
            pending={ai.pageBusy}
            generating={ai.generating && ai.pageBusy}
            generatedAt={version?.createdAt}
            status={
              ai.generating && ai.pageBusy
                ? draft.document
                  ? '正在生成 · 下方保留原正文'
                  : '正在生成 · 尚未保存'
                : ai.pageBusy
                  ? '正在处理本页操作'
                  : version
                    ? version.document === draft.document
                      ? (ai.versions.some((v) => v.number > version.number)
                          ? '历史 AI 结果 · '
                          : 'AI 正式结果 · ') + versionLabel(ai.versions, version.number)
                      : '手动编辑稿 · 基于 ' + versionLabel(ai.versions, version.number)
                    : draft.document
                      ? '本地草稿 · 非 AI 正式结果'
                      : '等待生成'
            }
          />
          <div className="card-heading">
            <div className="section-title">
              <span className="field-label">{t("当前工作正文")}</span>
              <span className="pill muted" aria-label="当前正文版本">
                {draft.currentVersionNumber
                  ? `${ai.versions.find((v) => v.number === draft.currentVersionNumber)?.document === draft.document ? '正式版本' : '编辑稿 · 基于'} ${versionLabel(ai.versions, draft.currentVersionNumber)}`
                  : t("本地草稿 · 未形成正式版本")}
              </span>
            </div>
            <div className="output-actions">
              {id==='resume' ? <div className="beauty-entry">
                <small className="beauty-tip">{t('需要美化？请使用此功能')} <Pointer size={16} style={{transform:'rotate(90deg)'}} aria-hidden="true"/></small>
                <button className="beauty-button" disabled={!draft.document} onClick={showPrint}><span className="palette-mark"><Palette size={20}/><Star className="spark" size={11} fill="currentColor"/></span>{t('简历美化/导出')}</button>
              </div> : id === 'letter' ?
                <button className="beauty-button" disabled={!draft.document} onClick={showPrint}><Mail size={20} aria-hidden="true"/>{t('求职信设计导出')}</button>
                : null}
              <button
                className="icon-button"
                title={t("复制正文")}
                aria-label={t("复制正文")}
                disabled={!draft.document}
                onClick={copy}
              >
                <Copy size={16} />
              </button>
              {id !== "thanks" && <button
                className="icon-button"
                title={t("导出草稿")}
                aria-label={t("导出草稿")}
                disabled={!draft.document}
                onClick={exportDraft}
              >
                <Download size={17} />
              </button>}
            </div>
          </div>
          <div className="output-toolbar">
            <div className="segmented" role="group" aria-label="正文显示方式">
              {(['preview', 'source', ...(id === 'letter' || id === 'thanks' ? ['raw'] : [])] as ViewMode[]).map(
                (value) => (
                  <button key={value} aria-pressed={mode === value} onClick={() => setMode(value)}>
                    {value === 'preview'
                      ? t("阅读预览")
                      : value === 'source'
                        ? t("Markdown 编辑")
                        : 'Raw Text'}
                  </button>
                ),
              )}
            </div>
            <label className="working-version">
              {t("工作版本")}
              <select
                aria-label={t("切换工作版本")}
                value={draft.currentVersionNumber ?? ''}
                disabled={ai.busy || !!ai.testing || !ai.versions.length}
                onChange={(event) =>
                  void ai.switchVersion(Number(event.target.value)).then((ok) => {
                    if (ok) setMode('source');
                  })
                }
              >
                <option value="" disabled>
                  {t("本地草稿")}
                </option>
                {ai.versions.map((v) => (
                  <option key={v.runId} value={v.number}>
                    {versionLabel(ai.versions, v.number)}
                  </option>
                ))}
              </select>
              {draft.currentVersionNumber && (
                <button
                  className="text-button"
                  disabled={ai.busy || !!ai.testing}
                  onClick={() => {
                    onHistory();
                    void ai.prepareRestore(draft.currentVersionNumber!);
                  }}
                >
                  {t("回滚")}
                </button>
              )}
            </label>
          </div>
          <div className="document-canvas">
            {printBlocks && (
              <Modal
                title="A4 排版预览"
                onClose={() => {
                  if (!printing && !designBusy) setPrintBlocks(null);
                }}
              >
                {id === 'resume' && <fieldset className="workspace-fields" disabled={printing}>
                  <DesignStudio draft={draft} change={onChange} setBusy={setDesignBusy} blocks={printBlocks} advice={version?.document===draft.document?version?.suggestions:undefined}/>
                </fieldset>}
                {id==='letter' && <TypeSettings draft={draft} edit={onChange} busy={printing}/>}
                <WordLayoutSheet
                  key={JSON.stringify([draft.printPreset, exportLayout])}
                  blocks={printBlocks}
                  preset={draft.printPreset ?? 'traditional'}
                  layout={exportLayout}
                  resume={id === 'resume'}
                />
                <fieldset className="design-actions" disabled={printing || designBusy || !printBlocks.length}><button
                  className="primary"
                  onClick={()=>void runExport(()=>window.career!.exportA4(id as 'resume'|'letter'|'thanks',printBlocks,draft.printPreset,exportLayout))}
                >
                  {t("保存 PDF")}
                </button>
                <button className="secondary" onClick={()=>void runExport(()=>window.career!.design.word(id as 'resume'|'letter'|'thanks',printBlocks,draft.printPreset??'traditional',exportLayout))}>{t('保存 Word')}</button>
                {id==='resume' && <button className="secondary" onClick={()=>void runExport(()=>window.career!.design.png(printBlocks,draft.printPreset??'traditional',exportLayout))}>{t('保存 PNG')}</button>}
                {(id==='resume' || id==='letter') && <CloudExport letter={id==='letter'} run={runExport}/>}
                </fieldset>
                <span role="status">{t(printMessage)}</span>
              </Modal>
            )}
            {mode === 'source' ? (
              <textarea
                ref={editorRef}
                aria-label={t("正文草稿")}
                className="document-editor"
                value={draft.document}
                maxLength={500000}
                onChange={(event) => onChange({ document: event.target.value })}
                placeholder={
                  id === 'resume'
                    ? '# 你的姓名\n\n## 职业摘要\n从这里开始整理真实的经历……'
                    : '尊敬的招聘团队：\n\n从这里开始撰写你的求职信……'
                }
                spellCheck={false}
              />
            ) : !draft.document ? (
              <div className="empty-document">
                <div className="empty-icon">
                  <PencilLine size={28} strokeWidth={1.5} />
                </div>
                <h3>{t("好的表达，从真实经历开始")}</h3>
                <p>
                  {t("AI 结果将在这里呈现。你也可以先手动整理草稿，")}
                  <br />
                  {t("所有修改都会保存在当前标签页。")}
                </p>
                <button
                  className="text-button"
                  onClick={() => {
                    setMode('source');
                    requestAnimationFrame(() => editorRef.current?.focus());
                  }}
                >
                  {t("手动撰写草稿")}
                  <ArrowUpRight size={15} />
                </button>
              </div>
            ) : mode === 'raw' ? (
              <div className="raw-document"><MarkedText text={plainText()} /></div>
            ) : null}
            <div
              ref={previewRef}
              className={`markdown-body ${id === 'letter' ? 'letter-canvas' : ''} ${mode !== 'preview' || !draft.document ? 'text-extraction' : ''}`}
              aria-hidden={mode !== 'preview' || !draft.document}
              inert={mode !== 'preview' || !draft.document}
            >
              {id==='letter' ? <>
                <style>{printStyle + layoutCss(draft.printPreset ?? 'traditional',draft.resumeLayout)}</style>
                <PrintSheet workbench blocks={letterDocument} preset={draft.printPreset ?? 'traditional'} layoutJson={JSON.stringify(draft.resumeLayout ?? {})}/>
              </> : email ? <article className="email-preview" onClick={event=>{
                const link=(event.target as HTMLElement).closest('a');
                if(link){event.preventDefault();const href=externalLink(link.href);if(href)void window.career!.design.openContact(href).catch(()=>setMessage('无法打开链接'));}
              }} dangerouslySetInnerHTML={{__html:email.html}}/> : renderedDocument}
            </div>
          </div>
          <div className="output-footnote">
            <span>
              {message ||
                t(id === 'thanks' ? '阅读预览可复制带格式的邮件正文。' : '阅读预览使用易读引用；Markdown 编辑保留原文与技术编号。复制/导出遵循当前视图。')}
            </span>
            {message && <Check size={14} />}
          </div>
        </section>
        {(id === 'resume' || id === 'letter' || id === 'thanks') && <GeneratedAdvice language={language}/>}
        <section className="card refinement-panel">
          <div className="card-heading">
            <div className="section-title">
              <span className="step-number">03</span>
              <h2>{t("继续调整与版本")}</h2>
            </div>
            <button className="text-button" onClick={onHistory}>
              <HistoryIcon size={16} />
              {t("查看记录")}
            </button>
          </div>
          <label className="sr-only" htmlFor="refinement">
            {t("修改要求")}
          </label>
          <textarea
            id="refinement"
            rows={2}
            maxLength={50000}
            value={draft.refinement}
            onChange={(event) => onChange({ refinement: event.target.value })}
            placeholder={t("告诉我还想如何调整，例如：语气更自然，保留项目成果，缩短到一页……")}
          />
          <ConnectionBadge
            connection={ai.pageBusy && ai.generating ? ai.runningConnection : ai.connection}
            label={ai.pageBusy && ai.generating ? '本次运行使用' : '下次使用'}
          />
          <div className="refinement-footer">
            <span>{t("修改要求会暂存；成功后创建新的 V 版本，原版本和输入快照仍保留。")}</span>
            <button
              className="secondary"
              disabled={
                (id !== 'resume' && id !== 'letter' && id !== 'thanks') ||
                !ai.connection ||
                ai.busy ||
                !!ai.testing ||
                !draft.refinement.trim() ||
                !draft.document.trim()
              }
              onClick={() => void ai.prepareRefinement()}
            >
              <Sparkles size={15} />
              {t("继续调整")}
            </button>
          </div>
        </section>
      </fieldset>
    </>
  );
}
export function EvaluationPanel({ id }: { id: 'score' | 'match' }) {
  const t = useUi();
  const [selected, setSelected] = useState(0);
  return (
    <section className="card evaluation-panel" aria-labelledby="evaluation-heading">
      <div className="card-heading">
        <div className="section-title">
          <span className="step-number">02</span>
          <h2 id="evaluation-heading">{pages[id].output}</h2>
        </div>
        <span className="pill muted">{t("尚未评估")}</span>
      </div>
      <div className="score-overview">
        <div>
          <span className="small-label">{id === 'score' ? '综合评分' : t("岗位匹配度")}</span>
          <div className="score-number">
            —<span>/ 100</span>
          </div>
        </div>
        <div className="score-explanation">
          <div className="score-track" />
          <p>等待真实资料与模型分析 · 不显示演示分数</p>
        </div>
        <ScanLine size={37} strokeWidth={1} />
      </div>
      {id === 'score' ? (
        <>
          <div className="dimension-grid" role="group" aria-label="评分维度">
            {dimensions.map((dimension, index) => (
              <button
                key={dimension.name}
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
              >
                <span className="dimension-top">
                  {dimension.name}
                  <span>{dimension.weight}</span>
                </span>
                <strong>—</strong>
                <span className="dimension-bottom">
                  查看评价标准
                  <ChevronRight size={13} />
                </span>
              </button>
            ))}
          </div>
          <div className="dimension-description">
            <h3>{dimensions[selected].name}</h3>
            <p>{dimensions[selected].description}</p>
            <span>目前展示的是评价标准，不是对你的简历的评价。</span>
          </div>
        </>
      ) : (
        <div className="match-outline">
          <h3>每一项匹配，都应该有依据</h3>
          <div>
            <span>{t("岗位要求")}</span>
            <span>用户材料中的证据</span>
            <span>{t("匹配状态")}</span>
          </div>
          <p>分析后将逐项呈现证据、优势与差距，并单独提示硬性条件。</p>
        </div>
      )}
      <div className="summary-block">
        <h3>Summary</h3>
        <p>
          {id === 'score'
            ? '完成分析后，这里将总结评分依据与优先改进建议。视觉资料不足时会明确标注，不生成完整总分。'
            : '完成分析后，这里将给出是否建议申请及理由。未找到证据，不等于你没有这项能力。'}
        </p>
      </div>
    </section>
  );
}
