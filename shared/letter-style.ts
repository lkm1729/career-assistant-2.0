export const letterOptions = {
  length:['短 · 80–100 字/词（约 1/3 页 A4）','中 · 200–300 字/词（约 2/3 页 A4）','长 · 400–500 字/词（约 1 页 A4）'],
  format:['齐整','普通','简约'],
  tone:['标准','简约','学术'],
} as const;
export type LetterStyle = Partial<Record<keyof typeof letterOptions,string>>;
export function readLetterStyle(value:unknown):LetterStyle {
  if(!value || typeof value!=='object')throw Error('求职信选项无效。');
  const result:LetterStyle={};
  for(const key of Object.keys(letterOptions) as (keyof LetterStyle)[]){
    let option=(value as LetterStyle)[key];
    if(option===undefined)continue;
    const oldLength = key === 'length' ? ['短 · 50–80','中 · 150–200','长 · 300–400'].indexOf(option) : -1;
    if (oldLength >= 0) option = letterOptions.length[oldLength];
    if(!(letterOptions[key] as readonly string[]).includes(option))throw Error('求职信选项无效。');
    result[key]=option;
  }
  return result;
}
export function letterDirections(style?:LetterStyle) {
  if(!style)return '';
  return [style.length && '篇幅：'+style.length+'（中文按字，英文按词，大致目标）。',
    style.format && '信件格式：'+style.format+'。'+({齐整:'使用有资料支持的完整商务信头、联系方式与落款。',普通:'保留公司、收件人、日期与署名。',简约:'仅保留称呼与署名。'}[style.format]??''),
    style.tone && '文风：'+style.tone+'。'].filter(Boolean).join('\n');
}
