import type {PageFields} from './vacancy-extract';

// Serialized into the isolated browser world. Job metadata, company and application
// panels can be siblings of the article containing the description.
export function jijisDetail(markForScreenshot = false): PageFields {
  const privateUI = 'script,style,noscript,template,nav,[role=navigation],footer,aside[aria-label*=account i],form,input,button,textarea,select,iframe,[contenteditable=true],[hidden],[aria-hidden=true],[role=dialog],[role=menu],[class*="applicant-profile" i],[class*="account-menu" i],[id*="user-profile" i]';
  const visible = (el:Element) => !el.closest(privateUI) && el.checkVisibility({visibilityProperty:true,opacityProperty:true});
  const value = (el:Element) => el.textContent?.trim().replace(/\s+/g,' ') ?? '';
  const heads = [...document.querySelectorAll('h1,h2,h3,h4,[role=heading]')].filter(visible);
  const description = heads.filter(el=>/^Job Description$/i.test(value(el)));
  const empty = {title:'',company:'',body:'',scripts:[],pendingSections:true};
  if(description.length!==1) return {...empty,ambiguous:description.length>1};
  let card:Element|null=description[0].parentElement;
  while(card && !card.querySelector('h1')) card=card.parentElement;
  const titles=heads.filter(el=>el.matches('h1')&&card?.contains(el)&&!/related job|similar job/i.test(value(el)));
  if(!card || titles.length!==1) return {...empty,ambiguous:titles.length>1};
  const title=titles[0];
  const related=heads.find(el=>!!(title.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING) &&
    /^(?:related|similar|other) job/i.test(value(el)));
  const sections=/^(?:Job Description|Skills\s*&\s*Requirements|About\s+.+|Application Methods?|How to Apply|Nature of Business|Job Categories|Note:)$/i;
  const publicHeads=heads.filter(el=>sections.test(value(el)) && (!related || (el.compareDocumentPosition(related)&Node.DOCUMENT_POSITION_FOLLOWING)));
  const companyHead=publicHeads.find(el=>/^About\s+/i.test(value(el)));
  const roots=new Set<Element>([card]);
  // Only extend the card to containers belonging to known public panels.
  for(const heading of publicHeads){
    let panel:Element|null=heading;
    while(panel?.parentElement && panel.parentElement!==document.body && value(panel)===value(heading)) panel=panel.parentElement;
    if(panel)roots.add(panel);
  }
  const blockSelector='p,li,div,section,article,main,h1,h2,h3,h4,h5,h6,dt,dd,td,th,figcaption,blockquote,[role=heading]';
  const account=/^(?:my (?:account|profile|applications?)|private applicant|applicant details|account settings|signed in as|logout|log out|sign out)\b/i;
  const blocked=new Set<Element>();
  for(const heading of heads.filter(el=>account.test(value(el)))){
    const panel=heading.closest('section,aside,[role=region]');
    if(panel && !panel.contains(title) && !publicHeads.some(h=>panel.contains(h)))blocked.add(panel);
  }
  let started=false, last:Element|null=null, inApplication=false;
  let count=0;
  const lines:string[]=[];
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,{
    acceptNode(node) {
      if(node instanceof Element){
        if(node.matches(privateUI)||blocked.has(node))return NodeFilter.FILTER_REJECT;
        if(node.matches('br,canvas,img'))return NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let node:Node|null;
  while((node=walker.nextNode())){
    const el=node instanceof Element?node:node.parentElement;
    if(!el || !visible(el))continue;
    if(related && (el===related || related.contains(el) || (related.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)))break;
    const line=node.nodeType===Node.TEXT_NODE?(node.textContent??'').replace(/\s+/g,' ').trim():'';
    if(account.test(line))continue;
    if(title.contains(el))started=true;
    const closed=/^(?:this job post\b.*\bclosed|closed (?:on|job post))/i.test(line);
    if(!closed && (!started || ![...roots].some(root=>root.contains(el))))continue;
    const h=el.closest('h1,h2,h3,h4,[role=heading]');
    if(h && publicHeads.includes(h))inApplication=/^(?:application methods?|how to apply)$/i.test(value(h));
    if(inApplication && el.closest('a') && /(?:account|profile|login|student|application-history)/i.test(el.closest('a')!.getAttribute('href')??''))continue;
    if(node instanceof Element){
      if(node.matches('br'))last=null;
      else if(markForScreenshot)node.setAttribute('data-ca-job-ink','');
      continue;
    }
    if(!line)continue;
    if(markForScreenshot)el.setAttribute('data-ca-job-ink','');
    const block=el.closest(blockSelector)??el;
    if(block===last && lines.length)lines[lines.length-1]+=' '+line;
    else lines.push((block.matches('li')?'• ':'')+line);
    last=block;
    count+=line.length+2;
    if(count>200000) return {...empty,body:' '.repeat(200001)};
  }
  const body=lines.join('\n');
  return {title:value(title).slice(0,240),company:companyHead?value(companyHead).replace(/^About\s+/i,'').slice(0,240):'',
    body,scripts:[],pendingSections:!/(?:^|\n)Skills\s*&\s*Requirements\s*\n\S/i.test(body)};
}
