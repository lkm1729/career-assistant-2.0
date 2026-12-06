import {useContext} from 'react';
import {Mail} from 'lucide-react';
import {UiLocale} from './ui-locale';
import {emptyBrief,briefText,lengths,formats,styles,type ThankYouBrief} from '../shared/thank-you';
import type {WorkspaceDraft} from '../shared/contracts';
export function ThankYouFields({draft,onChange}:{draft:WorkspaceDraft;onChange:(p:Partial<WorkspaceDraft>)=>void}){
 const v=draft.thankYou??emptyBrief(), en=useContext(UiLocale)==='en';
 function edit(patch:Partial<ThankYouBrief>){const next={...v,...patch};onChange({thankYou:next,prompt:briefText(next)});}
 const names:Record<string,string>={简短:'Short',标准:'Standard',详细:'Detailed',简约:'Simple',普通:'Regular',齐整:'Full business letter',学术:'Academic'};
 return <div className="thanks-fields">
 <details><summary>{en?'When to follow up':'什么时候值得写感谢信？'}</summary>{[
 [3,en?'You had a strong discussion. Follow up on a specific point.':'互动良好时，可就一个具体话题延伸。'],
 [2,en?'A brief clarification would improve one answer.':'有回答可以补充时，简洁说明一个要点。'],
 [1,en?'After an early interview, or while considering an offer, send a short note of appreciation.':'初选面试、考虑录用通知或录取机会较小时，可表达感谢，保持联系。']
 ].map(([n,text])=><p key={n} className="thank-rating"><span aria-label={n+' / 3'}>{Array.from({length:Number(n)},(_,i)=><Mail size={15} key={i}/>)}</span>{text}</p>)}</details>
 <div className="design-fields"><label>{en?'Company':'公司名称'}<input className="themed-field" maxLength={240} value={v.company} onChange={e=>edit({company:e.target.value})}/></label><label>{en?'Interviewer or HR contact':'HR／面试官姓名'}<input className="themed-field" maxLength={240} value={v.recipient} onChange={e=>edit({recipient:e.target.value})}/></label></div>
 {v.topics.map((topic,i)=><div className="thank-topic" key={i}><label>{en?'Discussion point':'面试讨论要点'} {i+1}<textarea className="themed-field" rows={2} maxLength={1600} value={topic} onChange={e=>edit({topics:v.topics.map((x,j)=>j===i?e.target.value:x)})}/></label><button className="text-button" onClick={()=>edit({topics:v.topics.filter((_,j)=>j!==i)})}>{en?'Remove':'移除'} {i+1}</button></div>)}
 <button className="secondary" disabled={v.topics.length>=40} onClick={()=>edit({topics:[...v.topics,'']})}>{en?'Add discussion point':'添加讨论要点'}</button>
 <div className="design-fields">{([['length',en?'Length':'篇幅',lengths],['format',en?'Format':'信件格式',formats],['style',en?'Style':'文风',styles]] as const).map(([k,label,options])=><label key={k}>{label}<select className="themed-field" value={v[k]} onChange={e=>edit({[k]:e.target.value})}>{options.map(o=><option key={o} value={o}>{en?(k==='style' && o==='简约' ? 'Conversational' : names[o]):o}</option>)}</select></label>)}</div>
 </div>;
}
