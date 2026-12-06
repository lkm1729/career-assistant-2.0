import type { PrintBlock } from './print-document';

export type LetterRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  contact?: boolean;
  href?: string;
};

export function externalLink(value: string) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\x00-\x1f\x7f<>"\\]/.test(value)) return undefined;
  if (/^mailto:[\w.+%-]+@[\w-]+(?:\.[\w-]+)+$/i.test(value) && !/%[0-9a-f]{2}/i.test(value)) return value;
  if (!/^https?:\/\//i.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password)
      return url.href;
  } catch {
    /* Leave ordinary text as text. */
  }
  return undefined;
}

// Contact styling is restricted to recognizable lines after the signoff.
function signatureRuns(runs: LetterRun[]) {
  const lines: LetterRun[][] = [[]];
  for (const run of runs) {
    run.text.split('\n').forEach((text,index)=>{
      if(index) lines.push([]);
      if(text) lines.at(-1)!.push({...run,text});
    });
  }
  const contactLine = /^(?:(?:地址|日期|电话|電話|电邮|電郵|邮箱|郵箱|address|date|phone|tel|mobile|email)\s*[:：]|(?:\+?\d[ ().-]*){7,}\s*$|\d{4}[-年/.]\d{1,2}[-月/.]\d{1,2}|(?:\d{1,2}\s+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b.*\d{4}|\d+\s+[\w .'-]+\s(?:Street|Road|Avenue|Lane|Drive|St\.|Rd\.)\b)/i;
  return lines.flatMap((line,index)=>{
    const isContact = contactLine.test(line.map(run=>run.text).join('').trim());
    return [...(index ? [{text:'\n'}] : []), ...line.map(run=>isContact || run.href ? {...run,contact:true} : run)];
  });
}

// Emphasis always comes from Markdown.
export function styleLetter(blocks: PrintBlock[]): PrintBlock[] {
  const greeting =
    /^(?:Dear\b|To whom it may concern|尊敬的|敬爱的|敬愛的|尊敬之|致招聘|致人力|.{1,30}(?:先生|女士|团队|團隊)[：:，,])/i;
  const closing =
    /^(?:Yours (?:sincerely|faithfully|truly)|Sincerely|(?:Best|Kind|Warm) regards|Best wishes|Regards|此致|敬礼|敬禮|谨启|謹啟)[,.，。！!\s]*$/i;
  // Divide a paragraph only at a salutation or signoff so that the common
  // "Dear ..., hard-break, first paragraph" layout keeps its body indentation.
  const parts = blocks.flatMap((b) => {
    if (b.kind !== 'p' || !b.text.includes('\n')) return [b];
    const rows = b.text.split('\n');
    if (!rows.some((line) => greeting.test(line.trim()) || closing.test(line.trim()))) return [b];
    const lines: LetterRun[][] = [[]];
    for (const run of b.runs ?? [{ text: b.text }]) {
      run.text.split('\n').forEach((text, i) => {
        if (i) lines.push([]);
        if (text) lines.at(-1)!.push({ ...run, text });
      });
    }
    return lines
      .filter((runs) => runs.length)
      .map((runs) => ({ ...b, text: runs.map((r) => r.text).join(''), runs }));
  });
  const start = parts.findIndex((b) => greeting.test(b.text.trim()));
  const end = parts.findIndex((b, i) => i > start && closing.test(b.text.trim()));
  return parts.map((b, i) => ({
    ...b,
    ...(b.kind === 'p' && end >= 0 && i > end && b.runs ? {runs:signatureRuns(b.runs)} : {}),
    ...(b.kind === 'p' && i > start && (end < 0 || i < end) ? { firstLine: true } : {}),
  }));
}
