import {UiLabel} from './ui-locale';
import {useUi} from './ui-locale';
import {useEffect,useState} from 'react';
import {Check} from 'lucide-react';
import {useAi} from './useAi';
import {Modal} from './Modal';
import {modelConnection} from '../shared/models';
import {importGroups,mergeSuggestions,type SuggestedRow} from '../shared/profile-import';
import {educationLists} from '../shared/profile-layout';
import type {CandidateProfile} from '../shared/candidate-profile';

import {ReadingProgress as ImportProgress} from './ReadingProgress';
export function ProfileAutofill({profile,helperId,onSettings,update,flush}:{profile:CandidateProfile;helperId?:string;onSettings:()=>void;update:(p:CandidateProfile)=>void;flush:()=>Promise<boolean>}) {
  const t=useUi();
  const {catalog}=useAi();
  const model=catalog?.models.find(m=>m.id===helperId),provider=catalog?.providers.find(p=>p.id===model?.providerId);
  const conn=model&&provider&&provider.protocol!=='gemini'?modelConnection(provider,model):null;
  const [source,setSource]=useState<{name:string;text:string;warnings:string[]}|null>(null),[rows,setRows]=useState<SuggestedRow[]|null>(null);
  const [scope,setScope]=useState('整份简历'),[school,setSchool]=useState('');
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState<{message:string;success?:boolean}|null>(null);
  useEffect(()=>{if(!feedback)return;const t=setTimeout(()=>setFeedback(null),5500);return()=>clearTimeout(t)},[feedback]);
  const schools=profile.details?.lists['教育经历']??[];
  const missingSchool = rows?.filter(r=>Object.hasOwn(educationLists,r.section)&&!r.school&&!school) ?? [];
  const close=()=>{if(!busy){setSource(null);setRows(null);}};
  async function pick(){
    if(!conn){onSettings();return;}
    if(!await flush()){setFeedback({message:"请先保存本机修改，再导入文件。"});return;}
    setBusy(true);setFeedback(null);
    try{
      const f=await window.career!.profile.pickSource();
      if(f?.text){setSource(f);setRows(null);setScope('整份简历');setSchool('');}
      else if(f)setFeedback({message:f.warnings[0] || '文件中没有可识别的履历文字。'});
    }catch{setFeedback({message:'无法读取文件，请选择清晰的 PDF 或图片重试。'});}
    finally{setBusy(false);}
  }
  async function run(){
    if(!source||!conn||!model)return;
    setBusy(true);
    try{
      const suggestions=await window.career!.profile.extract(source.text,scope,model.id,conn.revision);
      if(suggestions.length)setRows(suggestions);
      else{setSource(null);setFeedback({message:source.warnings.length?'已解析的页面中未找到相关资料，请核对原文件。':'文件中未找到此栏目的相关资料。'});}
    }catch{setFeedback({message:'子模型未能完成填充，请核对子模型设置后重试。'});}
    finally{setBusy(false);}
  }
  async function apply(){
    if(!rows||missingSchool.length)return;
    try{
      const next=mergeSuggestions(profile,rows,school);
      if(!next.count){setFeedback({message:'没有可追加的资料，请检查重复条目或选择所属院校。'});return;}
      update(next.profile);setSource(null);setRows(null);
      const ok=await flush();
      setFeedback({message:ok?'个人履历已自动填充':'履历已更新，保存失败，请重试保存。',success:ok});
    }catch{setFeedback({message:'履历超出栏目容量，请减少导入范围。'});}
  }
  return <section className="autofill-box"><button className="secondary" disabled={busy} onClick={()=>void pick()}>{t("导入 PDF / 图片自动填充")}</button>
    {busy&&!source&&<ImportProgress label="正在识别文件"/>}
    {feedback&&<div className="generation-toast" role="status">{feedback.success&&<Check/>}{t(feedback.message)}</div>}
    {source&&<Modal title={rows?'核对自动填充内容':'选择自动填充范围'} onClose={close}>
      <p>{source.name} · {provider?.name} / {model?.name}</p>
      {source.warnings.map((w,i)=><p key={i} className="field-hint">{w}</p>)}
      {!rows?<><label><UiLabel>{"目标栏目"}</UiLabel><select value={scope} disabled={busy} onChange={e=>setScope(e.target.value)}>{['整份简历',...Object.keys(importGroups)].map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label><details><summary><UiLabel>{"预览将发送的文件文字"}</UiLabel></summary><pre className="vacancy-snippet">{source.text}</pre></details></>:<pre className="vacancy-snippet">{rows.map(r=>[t(r.section),r.school,...Object.entries(r.values).map(([k,v])=>t(k)+'：'+v)].filter(Boolean).join('\n')).join('\n\n')}</pre>}
      {(rows?.some(r=>Object.hasOwn(educationLists,r.section))||Object.hasOwn(educationLists,scope))&&<label><UiLabel>{"未注明院校的条目归入"}</UiLabel><select disabled={busy} value={school} onChange={e=>setSchool(e.target.value)}><option value=""><UiLabel>{"按文件中的院校名称匹配"}</UiLabel></option>{schools.map(s=><option key={s.id} value={s.id}>{s.values['院校名称']||t('未命名院校')}</option>)}</select></label>}
      {missingSchool.length>0&&<div role="status"><p><UiLabel>{"以下条目缺少所属院校。请选定院校后再填入。"}</UiLabel></p><ul>{missingSchool.map((r,i)=><li key={i}>{t(r.section)} · {Object.values(r.values).join(' / ')}</li>)}</ul>{!schools.length&&<p><UiLabel>{"请先在教育经历中添加院校，再导入这些条目。"}</UiLabel></p>}</div>}
      {busy?<ImportProgress label="正在自动填充"/>:<button className="primary" disabled={missingSchool.length>0} onClick={()=>void(rows?apply():run())}>{t(rows?'确认填入履历':'确认发送给子模型')}</button>}
      {feedback&&<p role="status">{t(feedback.message)}</p>}
    </Modal>}
  </section>;
}
