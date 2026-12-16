import { externalLink } from './letter-print';
import type { PrintBlock } from './print-document';
import { splitPlaceholderRuns } from './placeholders';

const escape = (s:string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

// Mail clients paste HTML fragments without the application's stylesheet.
export function emailDocument(blocks:PrintBlock[]) {
  const base='font-family:Arial,"Microsoft YaHei",sans-serif;color:#202539;';
  const html=blocks.map(block=>{
    if(block.kind==='hr') return '<hr>';
    const heading=block.kind.startsWith('h');
    const tag=heading ? block.kind : 'p';
    const marker=block.kind==='li' ? escape(block.marker??'•')+' ' : '';
    const size=block.kind==='h1' ? 16 : heading ? 13 : 11;
    const indent=block.firstLine ? 'text-indent:2em;' : block.kind==='li' ? 'padding-left:16pt;text-indent:-12pt;' : '';
    const content=splitPlaceholderRuns(block.runs??[{text:block.text}]).map(run=>{
      const text=escape(run.text).replace(/\n/g,'<br>');
      let value=run.needsConfirmation
        ? '<span style="background-color:#fff0b3;color:#704300;font-weight:700;padding:0 2px">'+text+'</span>'
        : text;
      if(run.italic) value='<em>'+value+'</em>';
      if(run.bold) value='<strong>'+value+'</strong>';
      const link=run.href && externalLink(run.href);
      if(link) value='<a href="'+escape(link)+'" style="color:#164e80;text-decoration:underline">'+value+'</a>';
      return value;
    }).join('');
    return '<'+tag+' style="'+escape(base)+'font-size:'+size+'pt;line-height:1.5;margin:0 0 8pt;'+indent+'">'+marker+content+'</'+tag+'>';
  }).join('');
  const text=blocks.map(b=>b.kind==='li' ? (b.marker??'•')+' '+b.text : b.text).join('\n\n');
  return {text,html:'<div>'+html+'</div>'};
}
