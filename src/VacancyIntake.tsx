import {UiLabel} from './ui-locale';
import {useUi} from './ui-locale';
import { useEffect, useRef, useState } from 'react';
import { useAi } from './useAi';
import { vacancyLayoutConnection, readerImageCapability } from '../shared/models';
import {layoutScreens} from '../shared/vacancy-layout';
import { Link2, ScanLine } from 'lucide-react';
import {
  emptyVacancy,
  vacancyInput,
  vacancyLimits,
  type VacancyDraft,
  type VacancyReply,
  type VacancyReview,
} from '../shared/vacancy';
import type { WorkspaceDraft, WorkspaceId } from '../shared/contracts';
import { Modal } from './Modal';
import { WebReadReview } from './WebReadReview';
import { WebSourceText } from './WebSourceText';

export function VacancyIntake({
  page, draft, helperId,reference=false,onSave,onFiles,
  onChange, onScreenshot,
}: {
  page: WorkspaceId; draft: WorkspaceDraft; helperId?:string;reference?:boolean;
  onSave?:(v:VacancyDraft, reviewId?:string)=>Promise<void>;
  onFiles?:(clipboard:boolean)=>Promise<boolean>;
  onScreenshot?:()=>Promise<void>;
  onChange: (p: Partial<WorkspaceDraft>) => void;
}) {
  const t=useUi();
  const {catalog} = useAi();
  const route = catalog && vacancyLayoutConnection(catalog,page,helperId);
  const connection = route?.connection;
  const [formatting, setFormatting] = useState(false);
  const canReadScreens = readerImageCapability(catalog,connection?.modelConfigId) === 'supported';
  const field=reference?'referenceDraft':'vacancy';
  const v = draft[field] ?? emptyVacancy;
  const hasFields = Boolean(v.title || v.company || v.body);
  const [busy, setBusy] = useState(false),
    lock = useRef(false),
    alive = useRef(true);
  const [notice, setNotice] = useState(''),
    [browser, setBrowser] = useState(false);
  const [dialog, setDialog] = useState<'new' | null>(null);
  const [candidate, setCandidate] = useState<VacancyDraft | null>(null);
  const [candidateReview,setCandidateReview] = useState<VacancyReview>();
  const [review,setReview] = useState<VacancyReview>();
  const screens=review && canReadScreens ? layoutScreens(review.images) : [];
  const [details, setDetails] = useState(reference || hasFields || !!v.url);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void window.career?.vacancy.close().catch(() => {});
    };
  }, []);
  function setFields(p: Partial<VacancyDraft>) {
    onChange({ [field]: { ...v, ...p } });
  }
  async function act(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await work();
    } catch (error) {
      if (alive.current) setNotice(error instanceof Error ? error.message : '操作未完成，请核对输入或本页资料数量后重试。');
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function receive(result: VacancyReply, screenshot = false) {
    if (!alive.current) return;
    setDetails(true);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    if (screenshot) {
      const body = [v.body, result.draft.body].filter(Boolean).join('\n\n');
      if (body.length > vacancyLimits.body) {
        setNotice('合并后正文过长，请分段整理后再补贴。');
        return;
      }
      setFields({ body });
      setNotice('截图已在本机转为文字，请核对数字、专有名词和换行。');
      return;
    }
    const next = { ...result.draft, url: v.url,tag:v.tag,employment:v.employment };
    let message='已读取网页。请核对公司、职位和正文，并补齐缺失内容。';
    if(connection && next.body.trim()) {
      const selected=canReadScreens && result.review ? layoutScreens(result.review.images) : [];
      setFormatting(true);
      try {
        next.body=await window.career!.vacancy.formatBody(page,next.body,connection.modelConfigId!,connection.revision,selected.length?result.review?.id:undefined);
        message=selected.length ? '已按正文及 '+selected.length+'/'+result.review!.images.length+' 张截图完成排版。' : '已按正文完成排版。';
      } catch {
        message='排版失败，已保留原文。可点击「重新排版」重试。';
      } finally { if(alive.current)setFormatting(false); }
      if(!alive.current)return;
    }
    setNotice(message);
    if (hasFields) {
      setCandidate(next);
      setCandidateReview(result.review);
      return;
    }
    setReview(result.review);
    setFields(next);
  }
  async function addFiles(clipboard:boolean){
    if(await onFiles?.(clipboard))setNotice('已导入本页，可预览后勾选引用。');
  }
  async function format(withImages:boolean) {
    if(!connection)return;
    setDialog(null);
    setFormatting(true);
    try {
      const body=await window.career!.vacancy.formatBody(page,v.body,connection.modelConfigId!,connection.revision,withImages?review?.id:undefined);
      if(alive.current){setFields({body});setNotice('排版已完成，可以核对并保存。');}
    } catch {
      if(alive.current)setNotice('排版失败，已保留原文。可点击「重新排版」重试。');
    } finally {if(alive.current)setFormatting(false);}
  }
  const closeBrowser = () => {
    setBrowser(false);
    void window.career?.vacancy.close(review?.id);
  };
  return (
    <section className="card vacancy-intake" aria-label={t("职缺导入")}>
      <h2>
        <Link2 size={20} /> {t(reference?'添加职缺参考资料':'填写职缺内容')}</h2>
      <fieldset className="workspace-fields" disabled={busy}>
        {connection && <small className="vacancy-routing-note">
          {t('读取时自动排版')} · {connection.providerName} / {connection.modelName} · {t(canReadScreens?'发送正文及最多 64 张截图':'仅发送正文')}
        </small>}
        <label htmlFor="vacancy-url">{t(reference?'参考网页链接':'职缺链接')}</label>
        <div className="vacancy-link">
          <input
            id="vacancy-url"
            type="url"
            placeholder="https://…"
            value={v.url}
            maxLength={vacancyLimits.url}
            readOnly={browser || (hasFields && !!v.url)}
            onChange={(e) => setFields({ url: e.target.value })}
          />
          <button
            className="primary"
            disabled={!v.url.trim()}
            onClick={() =>
              void act(async () => receive(await window.career!.vacancy.read(v.url.trim(),reference,review?.id)))
            }
          >
            {t(reference?'读取参考网页':'读取职缺')}
          </button>
        </div>
        <div className="vacancy-actions">
          {onScreenshot && !browser && <button className="secondary" disabled={!v.url.trim()}
            onClick={() => void act(async () => {await onScreenshot(); setNotice('参考网页正文和首屏截图已保存。');})}>
            {t('保存网页首屏截图')}</button>}
          {browser ? (
            <>
              <button
                className="secondary"
                onClick={() =>
                  void act(async () => {
                    const result = await window.career!.vacancy.capture(reference,review?.id);
                    if (result.ok) setBrowser(false);
                    await receive(result);
                  })
                }
              >
                {t("继续读取")}
              </button>
              <button
                className="secondary"
                onClick={() =>
                  void act(async () => {
                    const r = await window.career!.vacancy.returnToPosting();
                    if (alive.current) setNotice(r.message);
                  })
                }
              >
                {t("返回原职缺")}
              </button>
              <button className="secondary" onClick={closeBrowser}>
                {t("关闭浏览窗口")}
              </button>
            </>
          ) : (
            <button
              className="secondary"
              disabled={!v.url.trim()}
              onClick={() =>
                void act(async () => {
                  const result = await window.career!.vacancy.browse(v.url.trim());
                  if (alive.current) {
                    setBrowser(result.ok);
                    setNotice(result.message);
                    if (!result.ok) setDetails(true);
                  }
                })
              }
            >
              {t("打开内置浏览器")}
            </button>
          )}
          {onFiles && <><button className="secondary" onClick={()=>void act(()=>addFiles(false))}>{t('添加图片或文件')}</button>
          <button className="secondary" onClick={()=>void act(()=>addFiles(true))}>{t('添加剪贴板截图')}</button></>}
          <button className="secondary" onClick={() => setDetails(true)}>
            {t("粘贴或编辑正文")}
          </button>
          <button
            className="secondary"
            onClick={() =>
              void act(async () => receive(await window.career!.vacancy.screenshot(), true))
            }
          >
            <ScanLine size={15} /> <UiLabel>{"粘贴截图识别"}</UiLabel></button>
          {(hasFields || v.url) && (
            <button className="secondary" onClick={() => setDialog('new')}>
              {t(reference?'换一份参考资料':'换一个职缺')}
            </button>
          )}
        </div>
        <p className="vacancy-routing-note">
          {t('保存时将网页正文和分段截图存入本页资料。勾选引用后，可在发送预览中核对图片数量。')}
        </p>
        {(details || hasFields) && (
          <div className="vacancy-fields">
            <label>
              {t(reference?'参考资料标题':'职位名称')}
              <input
                value={v.title}
                maxLength={240}
                onChange={(e) => setFields({ title: e.target.value })}
              />
            </label>
            {!reference && <label>
              <UiLabel>{"公司名称"}</UiLabel>
              <input
                value={v.company}
                maxLength={240}
                onChange={(e) => setFields({ company: e.target.value })}
              />
            </label>
            }
            {!reference && <label>{t('职位性质')}<select aria-label={t('职位性质')} className="themed-field" value={v.employment??''} onChange={e=>setFields({employment:e.target.value})}>
              {['','全职','兼职','合约','临时','实习','其他'].map(o=><option key={o} value={o}>{t(o||'未指定')}</option>)}</select></label>}
            <label>{t('资料标签')}<input maxLength={120} value={v.tag??''} onChange={e=>setFields({tag:e.target.value})}/></label>
            <label className="vacancy-body">
              {t(reference?'参考资料正文':'职缺原文')}
              <textarea
                aria-label={t(reference?'参考资料正文':'职缺原文')}
                rows={7}
                value={v.body}
                maxLength={vacancyLimits.body}
                placeholder={t("粘贴职责、任职要求等原文，可补充网页遗漏的段落。")}
                onChange={(e) => setFields({ body: e.target.value })}
              />
            </label>
            <div className="vacancy-body design-actions">
              {connection && v.body.trim() && <button className="secondary" onClick={()=>void act(()=>format(screens.length>0))}>{t('重新排版')}</button>}
              {onSave && <button className="primary" disabled={!v.body.trim()} onClick={()=>void act(async()=>{await onSave(v,review?.id);setReview(undefined);setNotice(reference ? '参考资料已保存。' : '已保存当前职缺，可用于生成。');})}>{t(reference?'保存职缺参考资料':'保存职缺内容')}</button>}
            </div>
          </div>
        )}
      </fieldset>
      {review && !candidate && <WebReadReview key={review.id} review={review} body={v.body}/>}
      {v.body && <details className="vacancy-layout-preview">
        <summary>{t('正文排版预览')}</summary><WebSourceText text={v.body}/>
      </details>}
      <div role="status" aria-live="polite" className="vacancy-status">
        <span className={busy || formatting ? 'ai-thinking' : undefined}>{t(formatting ? '正在排版职缺正文…' : busy ? '正在读取…' : notice)}</span>
      </div>
      {dialog==='new' && (
        <Modal
          title="开始另一份职缺草稿？"
          onClose={() => setDialog(null)}
        >
          <p>
            {t("更换后可填写新的草稿。已保存的职缺及参考资料可在下方查看。")}
          </p>
          <button className="secondary" onClick={() => setDialog(null)}>
            {t("返回")}
          </button>{' '}
          <button
            className="primary"
            onClick={() => {
              closeBrowser();
              onChange({ [field]: { ...emptyVacancy } });
              setDialog(null);
              setReview(undefined);
              setDetails(false);
              setNotice('');
            }}
          >
            {t("确认")}
          </button>
        </Modal>
      )}
      {candidate && (
        <Modal title="更新已编辑的职缺草稿？" onClose={() => {setCandidateReview(undefined);setCandidate(null);}}>
          <p>{t("请选择保留目前的编辑，或使用以下新读取的网页内容。")}</p>
          {notice && <p role="status">{t(notice)}</p>}
          <pre className="vacancy-snippet">{vacancyInput(candidate)}</pre>
          <button className="secondary" onClick={() => {setCandidateReview(undefined);setCandidate(null);}}>
            {t("保留当前草稿")}
          </button>{' '}
          <button
            className="primary"
            onClick={() => {
              setFields(candidate);
              setReview(candidateReview);
              setCandidateReview(undefined);
              setCandidate(null);
              setNotice('网页内容已放入草稿。');
            }}
          >
            {t("采用网页内容")}
          </button>
        </Modal>
      )}
    </section>
  );
}
