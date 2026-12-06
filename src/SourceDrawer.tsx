import { useContext, useEffect, useRef, useState } from 'react';
import { Globe2, Hand } from 'lucide-react';
import { Modal } from './Modal';
import { UiLocale, useUi } from './ui-locale';
import { useAi } from './useAi';
import { profileWebsites, readProfile, siteImages, type CandidateProfile, type SiteSnapshot } from '../shared/candidate-profile';
import {SiteLibrary, SitePreview} from './SiteLibrary';
import { modelConnection, resolvedConnection } from '../shared/models';

type Props = {
  profile: CandidateProfile;
  update: (next: CandidateProfile) => void;
  flush: () => Promise<boolean>;
  helperId?: string;
};
export function SourceDrawer({profile,update,flush,helperId}: Props) {
  const t = useUi(), language = useContext(UiLocale), ai = useAi();
  const api = window.career!.profile;
  const [open,setOpen] = useState(false), [site,setSite] = useState('');
  const [withImage,setWithImage] = useState(false), [browser,setBrowser] = useState(false);
  const [role,setRole] = useState<'main'|'helper'|'auto'>('main');
  const [sendImage,setSendImage] = useState(true), [review,setReview] = useState(false);
  const [busy,setBusy] = useState(''), [notice,setNotice] = useState('');
  const lock = useRef(false), latest = useRef(profile), alive = useRef(true);
  latest.current = profile;
  const sites = profileWebsites(profile);
  const target = sites.find(s=>s.url===site)?.url ?? sites[0]?.url ?? '';
  const saved = profile.websites?.find(s=>s.url===target);
  const shots = saved ? siteImages(saved) : [];
  const model = ai.catalog?.models.find(m=>m.id===helperId);
  const provider = ai.catalog?.providers.find(p=>p.id===model?.providerId);
  const helper = model && provider && provider.protocol !== 'gemini' ? modelConnection(provider,model) : null;
  const main = ai.catalog && resolvedConnection(ai.catalog,'match');
  const conn = role === 'helper' ? helper : main;
  useEffect(()=>{
    alive.current = true;
    return ()=>{alive.current=false; void api.closeSite().catch(()=>{});};
  },[api]);
  function close() {
    if (lock.current) return;
    void api.closeSite().catch(()=>{});
    setBrowser(false); setOpen(false); setReview(false); setNotice('');
  }
  async function act(label: string, fn:()=>Promise<void>) {
    if (lock.current || ai.busy) return false;
    lock.current=true; ai.setExtraBusy(true); setBusy(label); setNotice('');
    try {
      if (!(await flush())) throw Error(t('请先保存个人履历。'));
      await fn();
      return true;
    } catch (e) {
      if (alive.current) setNotice((e as Error).message.replace(/^Error invoking remote method '[^']+': (?:AiError|Error): /,''));
      return false;
    } finally {lock.current=false;ai.setExtraBusy(false);if(alive.current)setBusy('');}
  }
  async function storeSite(snapshot:SiteSnapshot) {
    const current=latest.current;
    if (!alive.current || !profileWebsites(current).some(s=>s.url===snapshot.url)) throw Error(t('履历网站已变更，请重试。'));
    const next=readProfile({...current,websites:[...(current.websites ?? []).filter(s=>s.url!==snapshot.url),snapshot]});
    update(next);
    if (!(await flush())) throw Error(t('保存失败，请重试'));
    setReview(false);
  }
  function read(mode:'public'|'capture') {
    void act('web',async()=>{
      const snapshot=await api.readSite(target,withImage,mode);
      if (mode==='capture') setBrowser(false);
      await storeSite(snapshot);
      setNotice(t('网页已保存到个人履历，可在工作台引用。'));
    });
  }
  return <section className="source-drawer">
    <div className="beauty-entry">
      <small className="beauty-tip">{t('需要读取网页？请使用此功能')} <Hand size={17} aria-hidden="true"/></small>
      <button className="beauty-button" onClick={()=>setOpen(true)} aria-expanded={open}>
        <Globe2 size={20}/>{t('网页链接读取')}
      </button>
    </div>
    {open && <Modal title="网页链接读取" onClose={close}>
      {!sites.length ? <p>{t('请先填写个人网站或项目网址，并允许工作台引用个人履历。')}</p> : <>
        <fieldset className="source-list" disabled={!!busy}>
          <legend>{t('履历网站')}</legend>
          <select className="themed-field" aria-label={t('履历网站')} value={target} disabled={browser}
            onChange={e=>{setSite(e.target.value);setReview(false);setNotice('');}}>
            {sites.map(s=><option key={s.url} value={s.url}>{s.name} · {s.url}</option>)}
          </select>
          <label><input type="checkbox" checked={withImage} onChange={e=>setWithImage(e.target.checked)}/> {t('整页分段截图')}</label>
          <div className="design-actions">
            {browser ? <>
              <button className="primary" onClick={()=>read('capture')}>{t('读取已登录的履历网页')}</button>
              <button className="secondary" onClick={()=>void act('browser',()=>api.returnSite())}>{t('返回原履历网页')}</button>
              <button className="text-button" onClick={()=>void act('browser',async()=>{await api.closeSite();setBrowser(false);})}>{t('关闭浏览窗口')}</button>
            </> : <>
              <button className="primary" onClick={()=>read('public')}>{t('读取履历网站')}</button>
              <button className="secondary" onClick={()=>void act('browser',async()=>{await api.browseSite(target);setBrowser(true);})}>{t('在内置浏览器登录')}</button>
            </>}
          </div>
        </fieldset>
        {saved && <section className="source-list">
          <h3>{saved.title || target}</h3>
          <small>{saved.url} · {new Date(saved.capturedAt).toLocaleString()}</small>
          <p>{saved.coverage==='partial' ? t('已到截取上限，仅覆盖部分页面') : saved.coverage==='complete' ? t('已读到当前页面底部') : t('旧版快照')} · {shots.length} {t('张图')}</p>
          <fieldset className="source-list" disabled={!!busy}><legend>{t('解读模型')}</legend>
            <select className="themed-field" value={role} aria-label={t('解读模型')} onChange={e=>{setRole(e.target.value as typeof role);setReview(false);}}>
              <option value="main">{t('空缺评估主模型')}</option>
              {helper && <option value="helper">{t('子模型')} · {helper.modelName}</option>}
              {helper && <option value="auto">{t('由主模型按需分派给子模型')}</option>}
            </select>
            {saved.image && <label><input type="checkbox" checked={sendImage} onChange={e=>{setSendImage(e.target.checked);setReview(false);}}/>{t('同时发送页面图像')}</label>}
            {review && <>
              <p>{conn?.providerName} / {conn?.modelName}{role==='auto' && helper && ' → '+helper.modelName} · {saved.text.length} {t('字符')} · {sendImage?shots.length:0} {t('张图')} · {t('最多请求次数')} {Math.max(1,Math.ceil((sendImage?shots.length:0)/8))*(role==='auto'?2:1)}</p>
              <details><summary>{t('预览本次发送内容')}</summary><SitePreview site={saved} images={sendImage}/></details>
            </>}
            <button className="secondary" disabled={!conn} onClick={()=>{
              if (!review) {setReview(true);return;}
              void act('model',async()=>{
                const result=await window.career!.materials.inspect('match',role,conn!.revision,saved.capturedAt,!!saved.image && sendImage,language,role==='auto'?helper?.revision:undefined,target);
                await storeSite({...saved,notes:result.models.join(' → ')+'\n'+result.text});
              });
            }}>{t(review?'确认发送并解读':'核对解读资料')}</button>
          </fieldset>
          {saved.notes && <section><h3>{t('本次解读')}</h3><pre className="vacancy-snippet">{saved.notes}</pre></section>}
        </section>}
      </>}
      <SiteLibrary sites={profile.websites ?? []} disabled={!!busy} remove={rows=>act('manage',async()=>{
        const current=latest.current;
        const keep=(current.websites ?? []).filter(s=>!rows.some(r=>s.url===r.url && s.capturedAt===r.capturedAt));
        if((current.websites?.length ?? 0)-keep.length!==rows.length) throw Error(t('履历网站已变更，请重试。'));
        update({...current,websites:keep});
        if (!await flush()) {
          update({...latest.current,websites:current.websites});
          throw Error(t('保存失败，请重试'));
        }
        setReview(false); setNotice(t('已删除所选网页快照。'));
      })}/>
      {busy && <div role="status"><span className="ai-thinking">{t(busy==='model'?'正在解读…':'正在读取…')}</span>
        {(busy==='model' || busy==='web') && <button className="text-button" onClick={()=>void (busy==='model'?window.career!.materials.cancelInspection():window.career!.materials.cancelImport())}>{t('取消')}</button>}</div>}
      {notice && <p role="status">{notice}</p>}
    </Modal>}
  </section>;
}
