import { canvaRedirect } from '../shared/resume-layout';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { shell } from 'electron';
import { setTimeout as delay } from 'node:timers/promises';

const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
type CloudTarget = 'google' | 'canva';
const transient = new Map<CloudTarget, {id:string;secret:string}>();
export function configureCloud(target:CloudTarget, id:string, secret:string) {
  if (!['google','canva'].includes(target) || typeof id !== 'string' || typeof secret !== 'string' ||
      !id.trim() || id.length > 1024 || secret.length > 4096 || (target === 'canva' && !secret.trim()))
    throw Error('请核对 OAuth 客户端资料。');
  transient.set(target,{id:id.trim(),secret:secret.trim()});
}
function credentials(target:CloudTarget) {
  return transient.get(target) ?? {
    id:process.env[target === 'google' ? 'CAREER_GOOGLE_CLIENT_ID' : 'CAREER_CANVA_CLIENT_ID']?.trim() ?? '',
    secret:process.env[target === 'google' ? 'CAREER_GOOGLE_CLIENT_SECRET' : 'CAREER_CANVA_CLIENT_SECRET']?.trim() ?? '',
  };
}
const configuredId = () => credentials('google').id;
export function googleConfigured() { return Boolean(configuredId()); }

export function canvaConfigured() {return Boolean(credentials("canva").id && credentials("canva").secret);}
async function authorize(clientId: string, signal: AbortSignal, canva=false) {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const response = Promise.withResolvers<string>();
  const server = createServer((req,res)=>{
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if(req.method!=='GET' || url.pathname!=='/callback' || url.searchParams.get('state')!==state){
      res.writeHead(400).end(); return;
    }
    res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}).end('请返回 Career Assistant 查看导出结果。');
    const code=url.searchParams.get('code');
    if(code) response.resolve(code); else response.reject(Error('授权已取消。'));
  });
  const stop = ()=>response.reject(Error('授权已结束，请重新导出。'));
  signal.addEventListener('abort',stop,{once:true});
  // A cancellation may arrive while the browser is launching.
  void response.promise.catch(()=>{});
  try {
    await new Promise<void>((ok,fail)=>{server.once('error',fail);server.listen(canva ? Number(new URL(canvaRedirect).port) : 0,'127.0.0.1',ok);});
    signal.throwIfAborted();
    const address=server.address();
    if(!address || typeof address==='string') throw Error('无法建立登录回调。');
    const redirect='http://127.0.0.1:'+address.port+'/callback';
    const auth=new URL(canva?'https://www.canva.com/api/oauth/authorize':'https://accounts.google.com/o/oauth2/v2/auth');
    auth.search=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',
      scope:canva?'design:content:write':'https://www.googleapis.com/auth/drive.file',code_challenge:challenge,code_challenge_method:'S256',state}).toString();
    await shell.openExternal(auth.href);
    const code=await response.promise;
    const body=new URLSearchParams({client_id:clientId,code,redirect_uri:redirect,code_verifier:verifier,grant_type:'authorization_code'});
    const headers:Record<string,string>={};
    if(canva) {
      body.delete('client_id');
      headers.Authorization='Basic '+Buffer.from(clientId+':'+credentials("canva").secret).toString('base64');
    } else if(credentials('google').secret)body.set('client_secret',credentials('google').secret);
    const token=await fetch(canva?'https://api.canva.com/rest/v1/oauth/token':'https://oauth2.googleapis.com/token',{method:'POST',body,headers,signal,redirect:'error'});
    if(!token.ok)throw Error('账号授权未完成。');
    const result=await token.json();
    if(typeof result.access_token!=='string')throw Error('账号授权未完成。');
    return result.access_token as string;
  } finally { signal.removeEventListener('abort',stop);server.closeAllConnections();server.close(); }
}
export async function uploadCanvaDesign(pdf:Buffer,signal:AbortSignal){
  if(!canvaConfigured())throw Error('Canva OAuth 未配置。');
  const token=await authorize(credentials("canva").id,signal,true);
  const headers={Authorization:'Bearer '+token};
  const api='https://api.canva.com/rest/v1/imports';
  const started=await fetch(api,{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream',
    'Import-Metadata':JSON.stringify({title_base64:Buffer.from('定制简历').toString('base64'),mime_type:'application/pdf'})},
    body:new Uint8Array(pdf),redirect:'error',signal});
  if(!started.ok)throw Error('Canva 未接受导入。');
  let {job}=await started.json();
  const id=job?.id;
  if(typeof id!=='string'|| !/^[\w-]{1,50}$/.test(id))throw Error('无法核对 Canva 导入状态。');
  for(let i=0;i<30 && job.status==='in_progress';i++){
    await delay(2000,undefined,{signal});
    const check=await fetch(api+'/'+id,{headers,signal,redirect:'error'});
    if(!check.ok)return 'Canva 已接收文件，请在你的设计中查看导入状态。';
    job=(await check.json()).job;
  }
  if(job.status==='failed')throw Error('Canva 未能导入此文件。');
  if(job.status!=='success')return 'Canva 正在导入，请在你的设计中查看。';
  const designs = job.result?.designs;
  const raw = designs?.[0]?.urls?.edit_url;
  if (typeof raw !== 'string') return '已导入 Canva，请从「你的设计」打开。';
  const edit = new URL(raw);
  if (edit.origin !== 'https://www.canva.com' || edit.username || edit.password)
    return '已导入 Canva，请从「你的设计」打开。';
  try { await shell.openExternal(edit.href); }
  catch { return '已导入 Canva，请从「你的设计」打开。'; }
  return designs.length > 1 ? `Canva 已生成 ${designs.length} 个设计，已打开第一个。` : '已在 Canva 编辑器打开简历。';
}
export async function uploadGoogleDoc(bytes:Buffer, signal:AbortSignal) {
  const clientId=configuredId();
  if(!clientId)throw Error('Google OAuth 未配置。');
  const token=await authorize(clientId,signal);
  const boundary=randomUUID();
  const contents=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+
    JSON.stringify({name:'定制简历',mimeType:'application/vnd.google-apps.document'})+'\r\n--'+boundary+
    '\r\nContent-Type: '+mime+'\r\n\r\n'),bytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
  const response=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'multipart/related; boundary='+boundary},body:new Uint8Array(contents),signal,redirect:'error'});
  if(!response.ok)throw Error('Google Docs 导出未完成，请检查云端记录。');
  const {id}=await response.json();
  if(typeof id!=='string'|| !/^[\w-]+$/.test(id))throw Error('请到 Google Drive 查看导出结果。');
  try { await shell.openExternal('https://docs.google.com/document/d/'+id+'/edit'); } catch { /* The document was already created. */ }
  return '已创建 Google 文档。';
}
