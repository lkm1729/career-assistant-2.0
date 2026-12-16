import { externalLink, type LetterRun } from './letter-print';
import { splitPlaceholderRuns } from './placeholders';
export interface PrintBlock {
  firstLine?: boolean;
  omitTopRule?: boolean;
  marker?: string;
  runs?:LetterRun[];
  kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'hr';
  text: string;
}
export const printPresets = {traditional:'传统风格', technology:'创科风格', minimal:'极简风格', executive:'行政风格', scientific:'科学风格'} as const;
export type PrintPreset = keyof typeof printPresets;
export function isPrintPreset(value: unknown): value is PrintPreset {
  return typeof value === 'string' && Object.hasOwn(printPresets, value);
}
export const printStyle = `
.print-sheet { box-sizing:border-box; width:210mm; min-height:297mm; padding:15mm 17mm; background:white; color:#202539; font:11pt/1.36 "Calibri","Microsoft YaHei","Arial",sans-serif; overflow-wrap:anywhere; }
.print-sheet h1 { font-size:19pt; margin:0 0 3mm; }
.print-sheet h2 { font-size:13pt; border-bottom:1px solid #c5c7d0; padding-bottom:1mm; margin:3mm 0 1mm; }
.print-sheet h3 { font-size:11.5pt; margin:2mm 0 1mm; }
.print-sheet .letter-link { color:#164e80; text-decoration:underline; }
.print-sheet .letter-contact { color:#164e80; font-size:calc(1em - 1pt); }
.print-sheet .needs-confirmation { color:#704300; background-color:#fff0b3; font-weight:700; border-radius:2px; padding:0 2px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.print-sheet p { margin:0 0 1.6mm; line-height:inherit; white-space:pre-line; }
.print-sheet :is(h1,h2,h3) {line-height:inherit;letter-spacing:normal;font-weight:700;}
.print-sheet .print-li {margin-top:0;}
.print-sheet .letter-body { text-indent:2em; }
.print-sheet .print-li { padding-left:4mm; text-indent:-3mm; margin-bottom:1mm; }
.print-sheet[data-preset=technology] h1, .print-sheet[data-preset=technology] h2 { color:#244e70; }
.print-sheet[data-preset=technology] h2 { border:0; border-left:3px solid #5586a0; padding-left:2mm; }
.print-sheet[data-preset=minimal] { color:#282828; line-height:1.42; }
.print-sheet[data-preset=minimal] h2 { border:0; letter-spacing:.03em; margin-top:4mm; }
.print-sheet[data-preset=executive] h1, .print-sheet[data-preset=executive] h2 { font-family:Georgia,"SimSun",serif; color:#503d32; }
.print-sheet[data-preset=executive] h1 { border-bottom:2px solid #8a7461; padding-bottom:2mm; }
.print-sheet[data-preset=scientific] { font-family:Cambria,"SimSun",serif; color:#18252e; }
.print-sheet[data-preset=scientific] h2 { border-top:1px solid #687e8c; border-bottom:0; padding-top:1mm; }`;
export function layoutCss(preset: PrintPreset, layout: unknown = {}) {
  const v = resolveLayout(preset,layout);
  const sheet = '.print-sheet[data-preset="'+preset+'"]';
  const side = v.rule === 'none' ? undefined : ({below:'bottom',left:'left',above:'top'} as const)[v.rule];
  const border = side ? 'border-'+side+':'+sectionRule.widthPt+'pt solid '+v.accent+';padding-'+side+':'+sectionRule.gapPt+'pt;' : '';
  const overrides=v.headings.map((h,i) => sheet+' [data-heading="'+i+'"]{'+[
    h.color && 'color:'+h.color,h.size && 'font-size:'+h.size+'pt',h.align && 'text-align:'+h.align,
    h.bold!==undefined && 'font-weight:'+(h.bold?700:400),h.italic!==undefined && 'font-style:'+(h.italic?'italic':'normal'),
    h.after!==undefined && 'margin-bottom:'+h.after+'pt'].filter(Boolean).join(';')+'}').join('');
  return sheet+'{padding:'+v.marginY+'mm '+v.marginX+'mm;font-family:"'+v.body+'","'+v.eastAsia+'",sans-serif;font-size:'+v.size+'pt;line-height:'+v.leading+';}'+
    sheet+' :is(h1,h2,h3){font-family:"'+v.heading+'","'+v.eastAsia+'",sans-serif;color:'+v.accent+';}'+sheet+' h1{font-size:'+v.titleSize+'pt;text-align:'+v.align+';}'+sheet+' p{margin:0 0 '+v.paragraphAfter+'pt;}'+
    sheet+' h2{font-size:'+v.headingSize+'pt;border:0;padding:0;'+border+'}'+
    (side==='top' ? sheet+' h2[data-omit-top-rule]{border-top:0;padding-top:0;}' : '')+overrides;
}
export function readPrintBlocks(input: unknown): PrintBlock[] {
  if (!Array.isArray(input) || !input.length || input.length > 1500)
    throw new Error('Invalid document');
  const blocks = input as PrintBlock[];
  let length = 0;
  for (const {kind,text,runs,firstLine,omitTopRule,marker} of blocks) {
      if ((firstLine !== undefined && typeof firstLine !== 'boolean') ||
          (omitTopRule !== undefined && (kind !== 'h2' || typeof omitTopRule !== 'boolean')) ||
          (marker !== undefined && (typeof marker !== 'string' || !/^(?:•|\d{1,10}\.)$/.test(marker)))) throw Error('Invalid paragraph formatting');
      if (runs !== undefined && (!Array.isArray(runs) || runs.length>8000 ||
          runs.some(r=>!r || typeof r.text!=='string' || (r.href!==undefined && (typeof r.href!=='string' || !externalLink(r.href))) ||
          (r.bold!==undefined && typeof r.bold!=='boolean') || (r.italic!==undefined && typeof r.italic!=='boolean') || (r.contact!==undefined && typeof r.contact!=='boolean')) ||
          runs.map(r=>r.text).join('')!==text)) throw Error('Invalid styled paragraph');
      if (
        !['h1', 'h2', 'h3', 'p', 'li', 'hr'].includes(kind) ||
        typeof text !== 'string' ||
        (length += text.length) > 500000
      )
        throw new Error('Invalid document');
  }
  if (!length) throw new Error('Empty document');
  return blocks;
}
/** A heading with a template border already supplies a rule on that side. */
export function layoutBlocks(blocks: PrintBlock[], rule: NonNullable<ResumeLayout['rule']>) {
  return blocks.filter((block, index) =>
    block.kind !== 'hr' ||
    !((rule === 'above' && blocks[index + 1]?.kind === 'h2' && !blocks[index + 1].omitTopRule) ||
      (rule === 'below' && blocks[index - 1]?.kind === 'h2')),
  );
}
export function htmlForPrint(input: unknown, preset: unknown = 'traditional', layout: unknown = {}) {
  if (!isPrintPreset(preset)) throw new Error('Invalid print preset');
  const style = resolveLayout(preset, layout);
  const escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const content = layoutBlocks(readPrintBlocks(input), style.rule).map(({kind,text,runs,firstLine,omitTopRule,marker}) => {
      if (kind === 'hr') return '<hr>';
      const escaped = splitPlaceholderRuns(runs ?? [{ text }]).map(r=>{
        const value=escape(r.text);
        let inner=r.needsConfirmation ? '<span class="needs-confirmation" title="待你确认并填写">'+value+'</span>' : value;
        if(r.italic)inner='<em>'+inner+'</em>';
        if(r.bold)inner='<strong>'+inner+'</strong>';
        if(r.contact)inner='<span class="letter-contact">'+inner+'</span>';
        if(r.href)inner='<a class="letter-link" href="'+escape(r.href)+'">'+inner+'</a>';
        return inner;
      }).join('');
      return kind === 'li'
        ? '<p class="print-li">' + (marker ?? '•') + ' ' + escaped + '</p>'
        : '<' + kind + (firstLine?' class="letter-body"':'') + (omitTopRule?' data-omit-top-rule=""':'') +
          (kind.startsWith('h')?' data-heading="'+style.headings.findIndex(h=>h.text===text)+'"':'') + '>' + escaped + '</' + kind + '>';
    })
    .join('');
  return (
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>@page{size:A4;margin:0}body{margin:0}' +
    printStyle + layoutCss(preset, layout) + '@media print{@page{size:A4;margin:'+style.marginY+'mm '+style.marginX+'mm}.print-sheet[data-preset]{width:auto;min-height:0;padding:0}.print-sheet :is(h1,h2,h3){break-after:avoid}}' +
    '</style><main class="print-sheet" data-preset="' + preset + '">' +
    content +
    '</main>'
  );
}
import { resolveLayout, sectionRule, type ResumeLayout } from './resume-layout';
