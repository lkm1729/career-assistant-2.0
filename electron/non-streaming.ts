import { AiError, httpAiError, type Protocol } from '../shared/ai';
import { wireParameters } from '../shared/models';
import { anthropicBody } from './anthropic';
import { responsesBody } from './responses';
import type { streamChat } from './chat-completions';
import { generationDispatcher } from './generation-transport';

type Options = Parameters<typeof streamChat>[0];
export async function nonStreaming(protocol:Exclude<Protocol,'gemini'>,o:Options) {
  const anthropic=protocol==='anthropic';
  const body=anthropic?anthropicBody(o):protocol==='responses'?responsesBody(o):{
    model:o.modelId,messages:o.messages,...wireParameters(o.parameters??{}),
    ...(o.chatResponseJsonSchema?{response_format:o.chatResponseJsonSchema}:{})
  };
  const signal=AbortSignal.any([o.signal,AbortSignal.timeout(o.timeoutMs??120000)]);
  const dispatcher=generationDispatcher(signal);
  try{
    const headers:Record<string,string>={'Content-Type':'application/json','Accept':'application/json'};
    if(anthropic){headers['x-api-key']=o.apiKey;headers['anthropic-version']='2023-06-01';}
    else headers.Authorization='Bearer '+o.apiKey;
    const response=await fetch(o.endpoint,{method:'POST',redirect:'manual',signal,headers,dispatcher,body:JSON.stringify({...body,stream:false})} as RequestInit);
    if(!response.ok)throw httpAiError(response.status);
    if(!response.body)throw new AiError('供应商返回空响应。');
    const reader=response.body.getReader(),chunks:Uint8Array[]=[];
    let bytes=0;
    for(;;){const {done,value}=await reader.read();if(done)break; bytes+=value.length;if(bytes>4000000){await reader.cancel();throw new AiError('响应过长。');} chunks.push(value);}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    type Part={type:string;text?:string};
    let result:unknown;
    if(anthropic && data.type==='message' && ['end_turn','stop_sequence'].includes(data.stop_reason))
      result=data.content.filter((p:Part)=>p.type==='text').map((p:Part)=>p.text).join('');
    else if(protocol==='responses' && data.status==='completed' && !data.error)
      result=data.output.filter((p:Part)=>p.type==='message').flatMap((p:{content:Part[]})=>p.content.filter(x=>x.type==='output_text').map(x=>x.text)).join('');
    else if(protocol==='chat-completions' && data.choices?.length===1 && data.choices[0].finish_reason==='stop')
      result=data.choices[0].message?.content;
    if(typeof result!=='string'||!result.trim()||result.length>700000)throw new AiError('模型未返回完整的文字结果。');
    o.onText(result);return result;
  }finally{await dispatcher.destroy();}
}
