import type {ReactNode} from 'react';

/** Source text stays literal. Only the local layout tool's line markers have meaning. */
export function WebSourceText({text}: {text:string}) {
  const blocks:ReactNode[]=[];
  let bullets:string[]=[];
  function flush() {
    if(!bullets.length)return;
    blocks.push(<ul key={blocks.length}>{bullets.map((s,i)=><li key={i}>{s}</li>)}</ul>);
    bullets=[];
  }
  for(const line of text.split('\n')) {
    const bullet=/^\s*[-*+•]\s+(.*)$/.exec(line);
    if(bullet){bullets.push(bullet[1]);continue;}
    flush();
    const heading=/^(#{1,3})\s+(.*)$/.exec(line);
    if(heading){
      const Tag=heading[1].length===1?'h3':heading[1].length===2?'h4':'h5';
      blocks.push(<Tag key={blocks.length}>{heading[2]}</Tag>);
    }else if(line.trim())blocks.push(<div key={blocks.length}>{line}</div>);
    else blocks.push(<br key={blocks.length}/>);
  }
  flush();
  return <div className="source-transcript">{blocks}</div>;
}
