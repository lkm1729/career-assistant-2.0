import { useContext, useRef, useState } from 'react';
import { modelConnection, readerImageCapability, resolvedConnection } from '../shared/models';
import { readingBatches, type Material } from '../shared/materials';
import { Modal } from './Modal';
import { UiLocale, useUi } from './ui-locale';
import { useAi } from './useAi';
import { ReadingProgress } from './ReadingProgress';

export function ResumeReader({ item, helperId, close }: {item:Material; helperId?:string; close:()=>void}) {
  const ai=useAi(), t=useUi(), language=useContext(UiLocale);
  const [role,setRole]=useState<'main'|'helper'|'auto'>('main');
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const lock=useRef(false);
  const model=ai.catalog?.models.find(m=>m.id===helperId);
  const provider=ai.catalog?.providers.find(p=>p.id===model?.providerId);
  const helper=model && provider && provider.protocol!=='gemini' ? modelConnection(provider,model) : undefined;
  const main=ai.catalog && resolvedConnection(ai.catalog,item.workspace);
  const first=role==='helper'?helper:main;
  const count=item.pages.filter(p=>p.image).length;
  const [includeImages,setImages]=useState(count>0);
  const imageCount=includeImages?count:0;
  const missingText=item.pages.some(p=>!p.text.trim() && !(includeImages && p.image));
  const unsupported=(id?:string)=>readerImageCapability(ai.catalog,id)==='unsupported';
  const blocked=imageCount>0 && unsupported(first?.modelConfigId) && !(role==='auto' && helper && !unsupported(helper.modelConfigId));
  let requests=0, batchError='';
  try {
    const pages=includeImages ? item.pages : item.pages.map(p=>({...p,image:undefined}));
    requests=readingBatches(pages).length*(role==='auto'?2:1);
  } catch(e) {batchError=(e as Error).message;}
  async function send() {
    if(lock.current || ai.busy || !first) return;
    lock.current=true;setBusy(true);ai.setExtraBusy(true);setError('');
    try {
      await window.career!.materials.inspect(item.workspace,role,first.revision,item.revision,!!imageCount,language,
        role==='auto'?helper?.revision:undefined,undefined,item.id);
      window.dispatchEvent(new Event('career-materials-changed'));
      close();
    } catch(e) {setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (?:AiError|Error): /,''));}
    finally {lock.current=false;setBusy(false);ai.setExtraBusy(false);}
  }
  return <Modal title="读取参考简历" onClose={()=>{if(!lock.current)close();}}>
    <h3>{item.name}</h3>
    <fieldset className="source-list" disabled={busy}>
      <label>{t('读取模型')} <select className="themed-field" value={role} onChange={e=>{setRole(e.target.value as typeof role);setError('');}}>
        <option value="main">{t('仅主模型')}</option>
        {helper && <option value="helper">{t('子模型')}</option>}
        {helper && main && <option value="auto">{t('由主模型按需分派给子模型')}</option>}
      </select></label>
      {count>0 && <label><input type="checkbox" checked={includeImages} onChange={e=>setImages(e.target.checked)}/> {t('同时读取页面图像')}</label>}
      <p>{first ? first.providerName+' / '+first.modelName : t('请先选择模型')}
        {role==='auto' && helper && ' → '+helper.providerName+' / '+helper.modelName}</p>
      <p>{item.pages.length} {t('页')} · {item.pages.reduce((n,p)=>n+p.text.length,0)} {t('字符')} · {imageCount} {t('张图')} · {t('最多请求次数')} {requests}</p>
      {blocked && <p role="alert">{t('所选模型已标记为不支持图像，请更改读取模型。')}</p>}
      {batchError && <p role="alert">{t(batchError)}</p>}
      {missingText && <p role="alert">{t('有页面缺少文字，请同时读取图像。')}</p>}
      <button className="beauty-button decisive" disabled={!first || blocked || missingText || !!batchError}
        onClick={()=>void send()}>{t('确认读取这份简历')}</button>
    </fieldset>
    {busy && <div className="design-actions"><ReadingProgress label="正在读取简历"/><button className="secondary" onClick={()=>void window.career!.materials.cancelInspection()}>{t('取消读取')}</button></div>}
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
