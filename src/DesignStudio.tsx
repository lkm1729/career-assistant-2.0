import { useEffect, useRef, useState } from 'react';
import { useAi } from './useAi';
import { useUi } from './ui-locale';
import { printPresets, type PrintPreset, type PrintBlock } from '../shared/print-document';
import { bodyTypography, compactCvLayouts, cvLayout, resolveLayout, type ResumeLayout, type StyleReference } from '../shared/resume-layout';
import type { WorkspaceDraft } from '../shared/contracts';

type Props = {blocks:PrintBlock[];advice?:string;draft:WorkspaceDraft; change:(patch:Partial<WorkspaceDraft>)=>void; setBusy:(v:boolean)=>void};

function BodyTypographyField({ field, value, baseline, allowCustom, onValue }: {
  field: keyof typeof bodyTypography;
  value: number | undefined;
  baseline: number;
  allowCustom: boolean;
  onValue: (value: number | undefined) => void;
}) {
  const t = useUi();
  const size = field === 'size';
  const label = t(size ? '正文字号' : '行距');
  const unit = size ? ' pt' : '×';
  const presets = size ? [10,10.5,11,11.5,12] : [1,1.1,1.15,1.25,1.35,1.5,1.8,2];
  const { min, max, step } = bodyTypography[field];
  const [editing, setEditing] = useState(false);
  const [entry, setEntry] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const custom = allowCustom && (editing || (value !== undefined && !presets.includes(value)));
  const options = value !== undefined && !allowCustom && !presets.includes(value)
    ? [...presets, value].sort((a, b) => a - b)
    : presets;
  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);
  function commit(input: HTMLInputElement) {
    if (entry === null) return;
    const valid = input.value !== '' && input.validity.valid;
    setInvalid(!valid);
    setEntry(null);
    if (valid && input.valueAsNumber !== value) onValue(input.valueAsNumber);
  }
  return <div className="typography-field">
    <label>{label}
      <select className="themed-field" aria-label={label} value={custom ? 'custom' : value ?? ''} onChange={event => {
        const choice = event.target.value;
        setEditing(choice === 'custom');
        setEntry(null);
        setInvalid(false);
        if (choice !== 'custom') onValue(choice ? Number(choice) : undefined);
      }}>
        <option value="">{t('模板默认')} · {baseline}{unit}</option>
        {options.map(n => <option key={n} value={n}>{n}{unit}</option>)}
        {allowCustom && <option value="custom">{t('自定义…')}</option>}
      </select>
    </label>
    {custom && <label>
      <span>{t(size ? '自定义正文字号' : '自定义行距')}</span>
      <input className="themed-field" aria-label={t(size ? '自定义正文字号' : '自定义行距')}
        ref={inputRef} type="number" min={min} max={max} step={step}
        value={entry ?? String(value ?? baseline)} aria-invalid={invalid}
        onChange={event => { setEntry(event.target.value); setInvalid(false); }}
        onBlur={event => commit(event.currentTarget)}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
        }}/>
      <small>{min}–{max}{unit} · {t('步长')} {step}</small>
    </label>}
    {custom && invalid && <small role="status">{t('未应用，请输入范围内且符合步长的数值。')}</small>}
  </div>;
}

export function TypeSettings({draft,edit,busy,showPresets=false}:{draft:WorkspaceDraft;edit:Props['change'];busy:boolean;showPresets?:boolean}) {
  const t=useUi();
  const preset=draft.printPreset??'traditional',layout=draft.resumeLayout??{};
  const [fonts,setFonts]=useState<string[]>([]);
  useEffect(()=>{
    let active=true;
    void window.career!.design.fonts().then(f=>{if(active)setFonts(f);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  return (    <fieldset disabled={!!busy} className="design-fields">
      {showPresets && <label>{t('简历排版风格')}<select className="themed-field" value={preset} onChange={e=>edit({printPreset:e.target.value as PrintPreset,resumeLayout:undefined})}>
        {Object.entries(printPresets).map(([v,n])=><option key={v} value={v}>{t(n)}</option>)}</select></label>}
      <label>{t('系统字体')}<select className="themed-field" value={layout.font??''} onChange={e=>edit({resumeLayout:{...layout,font:e.target.value||undefined}})}>
        <option value="">{t('模板默认字体')}</option>{[...new Set([...(layout.font?[layout.font]:[]),...fonts])].map(f=><option key={f}>{f}</option>)}</select></label>
      <BodyTypographyField field="size" value={layout.size} baseline={showPresets ? cvLayout().size! : 11}
        allowCustom={showPresets} onValue={size => edit({resumeLayout:{...layout,size}})}/>
      <BodyTypographyField field="leading" value={layout.leading}
        baseline={showPresets ? cvLayout().leading! : Number(resolveLayout(preset).leading.toFixed(2))}
        allowCustom={showPresets} onValue={leading => edit({resumeLayout:{...layout,leading}})}/>
      {!showPresets && <label>{t('段后间距')}<select className="themed-field" value={layout.paragraphAfter??''} onChange={e=>edit({resumeLayout:{...layout,paragraphAfter:e.target.value?Number(e.target.value):undefined}})}>
        <option value="">{t('模板默认')} · {showPresets ? cvLayout().paragraphAfter : resolveLayout(preset).paragraphAfter} pt</option>
        {[...new Set([0,2,4,6,8,10,12,16,20,24,...(layout.paragraphAfter!==undefined?[layout.paragraphAfter]:[])])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} pt</option>)}
      </select></label>}
    </fieldset>);
}
export function DesignStudio({draft,change,setBusy,blocks,advice}:Props) {
  const t=useUi(), ai=useAi();
  const preset=draft.printPreset ?? 'traditional', layout=draft.resumeLayout ?? {};
  const [reference,setReference]=useState<StyleReference|null>(null);
  const [proposal,setProposal]=useState<{preset:PrintPreset;layout:ResumeLayout}|null>(null);
  const [busy,localBusy]=useState(''), [notice,setNotice]=useState(''), [version,setVersion]=useState('');
  const [confirmDelete,setConfirmDelete]=useState(false);
  const refId=useRef(''), locked=useRef(false), alive=useRef(true);
  const [brief,setBrief]=useState(draft.designBrief??'');
  const instructions = useRef<HTMLTextAreaElement>(null);
  const assistantSection = useRef<HTMLDetailsElement>(null);
  function insertAdvice() {
    const suggestion = advice?.trim();
    if (!suggestion) return;
    if (assistantSection.current) assistantSection.current.open = true;
    const next = brief.includes(suggestion) ? brief : [brief.trimEnd(), suggestion].filter(Boolean).join('\n\n');
    if (next.length > 32000) {
      setNotice('合并后超过 32,000 字符，请先精简自定义要求。');
    } else {
      pendingBrief.current = next;
      setBrief(next);
      setProposal(null);
      setNotice('');
    }
    instructions.current?.focus();
  }
  const latestChange=useRef(change);
  latestChange.current=change;
  const pendingBrief=useRef<string|null>(null);
  function persistBrief() {
    if(pendingBrief.current===null)return;
    const value=pendingBrief.current;
    pendingBrief.current=null;
    latestChange.current({designBrief:value});
  }
  useEffect(()=>{
    const timer=setTimeout(persistBrief,400);
    return ()=>clearTimeout(timer);
  },[brief]);
  useEffect(()=>()=>persistBrief(),[]);
  const record=draft.designHistory?.find(v=>v.id===version);
  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false;if(refId.current)void window.career!.design.release(refId.current);};
  },[]);
  async function act(label:string,fn:()=>Promise<void>){
    if(locked.current)return;
    locked.current=true;localBusy(label);setBusy(true);setNotice('');
    try {await fn();} catch {if(alive.current)setNotice('操作未完成，请核对文件、模型设置或重试。');}
    finally {locked.current=false;if(alive.current){localBusy('');setBusy(false);}}
  }
  function edit(patch:Partial<WorkspaceDraft>){setProposal(null);change(patch);}
  function snapshot(active:PrintPreset,format:ResumeLayout){
    return {id:crypto.randomUUID(),date:new Date().toISOString(),preset:active,layout:format};
  }
  const history=draft.designHistory??[];
  function saveVersion(){
    if(history.length>=40){setNotice('排版版本已满，请先删除旧版本。');return;}
    const saved=snapshot(preset,layout);
    change({designHistory:[saved,...history]});setVersion(saved.id);setNotice('已保存排版版本。');
  }
  function applyPlan(plan:{preset:PrintPreset;layout:ResumeLayout}) {
    if(history.length>=40){setNotice('排版版本已满，请先删除旧版本。');return;}
    change({printPreset:plan.preset,resumeLayout:plan.layout,designHistory:[snapshot(preset,layout),...history]});
    setProposal(null);setNotice('已应用方案，可从排版版本恢复上一个样式。');
  }
  const headings=[...new Set(blocks.filter(b=>b.kind.startsWith('h') && b.text.length<=240).map(b=>b.text))].slice(0,60);
  async function fitPage() {
    setProposal(null);
    const count = (v:ResumeLayout) => window.career!.design.pages(blocks,preset,v);
    if (await count(cvLayout(layout)) === 1) {setNotice('当前简历已是 1 页 A4。');return;}
    for (const candidate of compactCvLayouts(layout)) {
      if (await count(candidate) === 1) {
        setProposal({preset,layout:candidate});
        setNotice('已试排为 1 页 A4，可应用到预览。');
        return;
      }
    }
    setNotice('紧凑试排仍超过一页。可在修改要求中指定优先保留的经历，或导出全部页面。');
  }
  return <section className="design-studio">
    <TypeSettings draft={draft} edit={edit} busy={!!busy} showPresets/>
    <div className="design-actions">
      <button className="secondary" disabled={!!busy || !blocks.length} onClick={()=>void act('正在本机试排…',fitPage)}>{t('本机试排至一页')}</button>
      <button className="secondary" disabled={!!busy || !advice?.trim()} onClick={insertAdvice}><span className="ai-glyph" aria-hidden="true">AI</span> {t('填入本版 AI 美化建议')}</button>
      <small>{t(advice ? '可编辑要求，点「发送并生成排版方案」时才调用模型。' : '生成正式简历后可使用该版本的建议。')}</small>
    </div>
    <small>{t('模型可在本机试排一次，根据实际页数调整方案，最多两次模型请求。')}</small>
    <details ref={assistantSection}><summary>{t('参考样本与 AI 排版')}</summary>
      <fieldset className="design-assistant" disabled={!!busy}>
        <label>{t('自定义排版要求')}<textarea className="themed-field" ref={instructions} rows={4} maxLength={32000} value={brief} onBlur={persistBrief}
          placeholder={t('例如：姓名居中，海军蓝标题，正文 10.5 pt。')} onChange={e=>{pendingBrief.current=e.target.value;setBrief(e.target.value);setProposal(null);}}/></label>
        <div className="design-actions"><button className="secondary" onClick={()=>void act('正在读取参考首页…',async()=>{
          const picked=await window.career!.design.pick();
          if(!picked)return;
          if(!alive.current){void window.career!.design.release(picked.id);return;}
          refId.current=picked.id;setReference(picked);setProposal(null);
        })}>{t('选择参考简历首页')}</button>
        {reference && <button className="text-button" onClick={()=>{void window.career!.design.release(reference.id);refId.current='';setReference(null);setProposal(null);}}>{t('移除参考')}</button>}</div>
        {reference && <figure><img src={reference.image} alt={t('将发送的参考首页')} /><figcaption>{reference.name}</figcaption></figure>}
        <small>{t('发送内容为排版要求、标题、当前样式和选中的参考首页。')} {ai.connection?.providerName} / {ai.connection?.modelName}</small>
      </fieldset>
    </details>
        <button className="beauty-button decisive" disabled={!!busy||!ai.connection||(!reference&&!brief.trim())} onClick={()=>void act('正在生成排版方案…',async()=>{
          const next=await window.career!.design.suggest({preset,layout:cvLayout(layout),brief,headings,localBlocks:blocks,revision:ai.connection!.revision,referenceId:reference?.id});
          if(alive.current)setProposal(next);
        })}>{t('发送并生成排版方案')}</button>
        {proposal && <div className="design-offer">
          <strong>{t(printPresets[proposal.preset])}</strong> · {proposal.layout.font||t('模板默认字体')} · {cvLayout(proposal.layout).size} pt · {cvLayout(proposal.layout).leading}×
          <button className="primary" onClick={()=>applyPlan(proposal)}>{t('应用到预览')}</button></div>}
    {busy && <div className="design-actions"><span className="ai-thinking" role="status">{t(busy)}</span><button className="secondary" onClick={()=>void window.career!.design.cancel()}>{t('取消')}</button></div>}
    <details><summary>{t('排版版本')} · {history.length}</summary><fieldset className="design-actions" disabled={!!busy}>
      <button className="secondary" onClick={saveVersion}>{t('保存当前排版')}</button>
      <select aria-label={t('排版版本')} className="themed-field" value={version} onChange={e=>{setVersion(e.target.value);setConfirmDelete(false);}}>
        <option value="">{t('选择版本')}</option>{history.map(v=><option key={v.id} value={v.id}>{new Date(v.date).toLocaleString()} · {t(printPresets[v.preset])}</option>)}</select>
      <button className="secondary" disabled={!record} onClick={()=>{if(record)edit({printPreset:record.preset,resumeLayout:record.layout});}}>{t('恢复排版')}</button>
      <button className="text-button danger" disabled={!record} onClick={()=>{if(confirmDelete){change({designHistory:history.filter(v=>v.id!==version)});setVersion('');}setConfirmDelete(!confirmDelete);}}>{t(confirmDelete?'确认删除':'删除版本')}</button>
    </fieldset></details>
    {notice && <small role="status">{t(notice)}</small>}
  </section>;
}

export function CloudExport({run,letter=false}: {letter?:boolean; run:(fn:()=>Promise<string>)=>Promise<void>}) {
  const t = useUi();
  return <div className="design-actions">
    <small>{t(letter?'保存 Word 后，可在 Google Docs 中手动上传求职信。':'导出后，可到网站手动上传简历。')}</small>
    {(letter ? ['google'] as const : ['google','canva'] as const).map(target =>
      <button key={target} className="secondary" onClick={() => void run(() => window.career!.design.openWebsite(target))}>
        {target === 'google' ? 'Google Docs' : 'Canva'} ↗
      </button>)}
  </div>;
}
