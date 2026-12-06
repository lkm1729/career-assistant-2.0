import { defaultPrompts, type WorkspaceDraft } from './contracts';
export const lengths=['简短','标准','详细'] as const, formats=['简约','普通','齐整'] as const,styles=['标准','简约','学术'] as const;
export interface ThankYouBrief {company:string; recipient:string; topics:string[]; length:string;format:string;style:string;}
export function emptyBrief():ThankYouBrief{return {company:'',recipient:'',topics:[''],length:'标准',format:'简约',style:'标准'};}
export function readBrief(value:unknown):ThankYouBrief{
 const v=value as ThankYouBrief;
 if(!v||typeof v.company!=='string'||v.company.length>240||typeof v.recipient!=='string'||v.recipient.length>240||!Array.isArray(v.topics)||v.topics.length>40||v.topics.some(s=>typeof s!=='string'||s.length>1600)||!(lengths as readonly string[]).includes(v.length)||!(formats as readonly string[]).includes(v.format)||!(styles as readonly string[]).includes(v.style))throw Error('感谢信资料无效。');
 return {company:v.company,recipient:v.recipient,topics:v.topics.slice(),length:v.length,format:v.format,style:v.style};
}
export function briefText(v:ThankYouBrief){
 return [v.company&&'公司名称：'+v.company,v.recipient&&'收件人：'+v.recipient,...v.topics.filter(t=>t.trim()).map((t,i)=>'讨论要点 '+(i+1)+'：'+t),'篇幅：'+v.length,'格式：'+v.format,'文风：'+v.style].filter(Boolean).join('\n');
}

export function thankYouRequestText(draft: Pick<WorkspaceDraft, 'thankYou' | 'prompt' | 'evidenceText'>) {
  if (draft.thankYou) return briefText(draft.thankYou);
  const { prompt, evidenceText } = draft;
  if (!evidenceText) return prompt;
  if (prompt === evidenceText) return '';
  const oldSuffix = '\n\n' + evidenceText;
  return prompt.endsWith(oldSuffix) ? prompt.slice(0, -oldSuffix.length) : prompt;
}

const legacySystemPrompt = defaultPrompts.thanks.replace(
  '返回邮件正文和简明设计说明。',
  '返回正文、排版建议和简明设计说明。',
);

export function writingRequestInput(page: string, draft: WorkspaceDraft) {
  const { prompt, systemPrompt, document } = draft;
  if (page !== 'thanks') return { prompt, systemPrompt, document };
  return {
    prompt: thankYouRequestText(draft),
    systemPrompt: systemPrompt === legacySystemPrompt ? defaultPrompts.thanks : systemPrompt,
    document,
  };
}
