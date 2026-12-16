import { strToU8, zipSync } from 'fflate';
import { isPrintPreset, layoutBlocks, readPrintBlocks } from '../shared/print-document';
import { resolveLayout, sectionRule } from '../shared/resume-layout';
import { splitPlaceholderRuns } from '../shared/placeholders';

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function xml(s: string) {
  return s.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
export function makeWord(blocks:unknown, preset:unknown, layout:unknown = {}) {
  if (!isPrintPreset(preset)) throw Error('Invalid preset');
  const style=resolveLayout(preset,layout);
  const hyperlinks:string[]=[];
  const paragraphs=layoutBlocks(readPrintBlocks(blocks), style.rule).map(({kind,text,runs:styled,firstLine,omitTopRule,marker})=>{
    if (kind==='hr') return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:color="666666"/></w:pBdr></w:pPr></w:p>';
    const heading=kind.startsWith('h');
    const custom=heading ? style.headings.find(h=>h.text===text) : undefined;
    const size=custom?.size ?? (kind==='h1'?style.titleSize:kind==='h2'?style.headingSize:kind==='h3'?11.5:style.size);
    const align=custom?.align ?? (kind==='h1'?style.align:undefined);
    const font=xml(heading?style.heading:style.body);
    const color=heading?(custom?.color??style.accent).slice(1):'202539';
    const side={above:'top',below:'bottom',left:'left',none:''}[style.rule];
    const border=kind==='h2' && side && !(side==='top' && omitTopRule)
      ? '<w:pBdr><w:'+side+' w:val="single" w:sz="'+(8*sectionRule.widthPt)+'" w:space="'+sectionRule.gapPt+'" w:color="'+color+'"/></w:pBdr>'
      : '';
    const props='<w:pPr>'+(heading?'<w:keepNext/>':'')+border+
      '<w:spacing w:before="'+(heading && kind!=='h1'?144:0)+'" w:after="'+Math.round(20*(custom?.after??(heading?(kind==='h1'?8.5:2.84):style.paragraphAfter)))+'" w:line="'+Math.round(style.leading*240)+'" w:lineRule="auto"/>'+
      (kind==='li'?'<w:ind w:left="227" w:hanging="170"/>':firstLine?'<w:ind w:firstLineChars="200" w:firstLine="'+Math.round(40*size)+'"/>':'')+(align?'<w:jc w:val="'+align+'"/>':'')+
      (heading?'<w:outlineLvl w:val="'+(Number(kind[1])-1)+'"/>':'')+'</w:pPr>';
    const baseRunProperties='<w:rPr><w:rFonts w:ascii="'+font+'" w:hAnsi="'+font+'" w:eastAsia="'+xml(style.eastAsia)+'"/>'+(heading && custom?.bold!==false?'<w:b/>':'')+(custom?.italic?'<w:i/>':'')+
      '<w:color w:val="'+color+'"/><w:sz w:val="'+Math.round(size*2)+'"/><w:szCs w:val="'+Math.round(size*2)+'"/></w:rPr>';
    const sourceRuns = styled ?? (text ? [{ text }] : []);
    if(sourceRuns.length) {
      let body=kind==='li'?'<w:r>'+baseRunProperties+'<w:t xml:space="preserve">'+(marker ?? '•')+' </w:t></w:r>':'';
      for (const sourceRun of splitPlaceholderRuns(sourceRuns)) {
          const runSize=Math.round(2*(size-(sourceRun.contact?1:0)));
          const runColor=sourceRun.needsConfirmation?'704300':sourceRun.contact||sourceRun.href?'164E80':color;
          const properties=baseRunProperties.replace(/<w:sz(Cs)? w:val="\d+"/g,(_match,cs)=>'<w:sz'+(cs??'')+' w:val="'+runSize+'"')
            .replace('<w:color w:val="'+color+'"','<w:color w:val="'+runColor+'"')
            .replace('</w:rPr>',(sourceRun.bold&&!heading?'<w:b/>':'')+(sourceRun.italic&&!custom?.italic?'<w:i/>':'')+(sourceRun.href?'<w:u w:val="single"/>':'')+'</w:rPr>');
          const markedProperties=sourceRun.needsConfirmation
            ? properties.replace('</w:rPr>','<w:shd w:val="clear" w:color="auto" w:fill="FFF0B3"/><w:b/></w:rPr>')
            : properties;
          let content='<w:r>'+markedProperties+sourceRun.text.split(/\r?\n/).map(line=>'<w:t xml:space="preserve">'+xml(line)+'</w:t>').join('<w:br/>')+'</w:r>';
          if(sourceRun.href) {
            const index=hyperlinks.push(sourceRun.href);
            content='<w:hyperlink r:id="link'+index+'">'+content+'</w:hyperlink>';
          }
          body+=content;
      }
      return '<w:p>'+props+body+'</w:p>';
    }
    const body=((kind==='li'?'• ':'')+text).split(/\r?\n/).map(line=>'<w:t xml:space="preserve">'+xml(line)+'</w:t>').join('<w:br/>');
    return '<w:p>'+props+'<w:r>'+baseRunProperties+body+'</w:r></w:p>';
  }).join('');
  const section='<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="'+Math.round(style.marginY*1440/25.4)+'" w:bottom="'+Math.round(style.marginY*1440/25.4)+'" w:left="'+Math.round(style.marginX*1440/25.4)+'" w:right="'+Math.round(style.marginX*1440/25.4)+'" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
  return Buffer.from(zipSync({
    '[Content_Types].xml':strToU8(prefix+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels':strToU8(prefix+'<Relationships xmlns="'+rels+'"><Relationship Id="r1" Type="'+office+'/officeDocument" Target="word/document.xml"/></Relationships>'),
    ...(hyperlinks.length ? {'word/_rels/document.xml.rels':strToU8(prefix+'<Relationships xmlns="'+rels+'">'+hyperlinks.map((href,i)=>'<Relationship Id="link'+(i+1)+'" Type="'+office+'/hyperlink" Target="'+xml(href)+'" TargetMode="External"/>').join('')+'</Relationships>')} : {}),
    'word/document.xml':strToU8(prefix+'<w:document xmlns:w="'+word+'" xmlns:r="'+office+'"><w:body>'+paragraphs+section+'</w:body></w:document>'),
  }));
}
