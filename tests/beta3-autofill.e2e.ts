import { test, expect } from '@playwright/test';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {launch} from './o7-web-fixture';
import {pdfFixture} from './material-fixtures';

test('PDF and screenshot → helper preview → saved profile with bilingual navigation, confirmed clear and restart',async()=>{
const dir=mkdtempSync(join(tmpdir(),'career-beta3-flow-'));
const received:Record<string,any>[]=[];
const server=createServer((req,res)=>{let text='';req.on('data',c=>text+=c);req.on('end',()=>{
 const b=JSON.parse(text);received.push(b);
 const source=b.messages.at(-1).content;
 const rows=source.includes('Software engineer')?[{section:'工作经历',values:{职位:'Software engineer'}}]:[];
 setTimeout(()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(rows)}}]}));},650);
});});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
const baseUrl='http://127.0.0.1:'+(server.address() as {port:number}).port+'/v1';
let {app,page}=await launch(dir);
try{
 await page.evaluate(async baseUrl=>{
 const api=window.career!;
 const prov=await api.ai.registry.saveProvider({name:'Local fixture',protocol:'chat-completions',baseUrl,apiKey:'FAKE-LOCAL'});
 if(!prov.ok)throw Error('provider');
 const model=await api.ai.registry.saveModel({providerId:prov.catalog.providers[0].id,modelId:'test-helper',name:'Test helper',protocol:'inherit',forceStream:false,capabilities:{images:'unknown',files:'unknown',structuredOutput:'unknown',tools:'supported'},parameterSupport:{temperature:false,maxCompletionTokens:false,reasoningEffort:true},parameters:{reasoningEffort:'low'}});
 if(!model.ok)throw Error('model');
 await api.savePreferences({...((await api.load()).preferences),helperModelId:model.catalog.models[0].id});
 },baseUrl);
 await page.reload();
 await page.getByRole('button',{name:'个人履历',exact:true}).click();
 const file=join(dir,'fictional.pdf');writeFileSync(file,pdfFixture(1));
 const choose=async(path:string)=>app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},path);
 await choose(file);
 await page.getByRole('button',{name:'导入 PDF / 图片自动填充'}).click();
 await expect(page.getByRole('dialog')).toContainText('fictional.pdf');
 expect(received.length).toBe(0);
 await page.getByRole('button',{name:'确认发送给子模型'}).click();
 await expect(page.locator('dialog .import-progress .generation-label i')).toHaveCount(3);
 await page.keyboard.press('Escape');
 await expect(page.getByRole('dialog')).toContainText('Software engineer');
 await page.getByRole('button',{name:'确认填入履历'}).click();
 await expect(page.locator('.generation-toast')).toContainText('个人履历已自动填充');
 await expect(page.locator('.generation-toast svg')).toBeVisible();
 expect(received.length).toBe(1);expect(received[0].stream).toBe(false);expect(received[0].reasoning_effort).toBe('low');
 const img=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=140;const c=canvas.getContext('2d')!;c.fillStyle='white';c.fillRect(0,0,1000,140);c.font='48px Arial';c.fillStyle='black';c.fillText('Conference Programme 2025',24,88);return canvas.toDataURL('image/png').split(',')[1];});
 const imgFile=join(dir,'conference.png');writeFileSync(imgFile,Buffer.from(img,'base64'));await choose(imgFile);
 await page.getByRole('button',{name:'导入 PDF / 图片自动填充'}).click();
 await expect(page.locator('.import-progress .ai-thinking')).toContainText('正在识别文件');
 await expect(page.getByRole('dialog')).toContainText('conference.png',{timeout:90000});
 await page.getByRole('button',{name:'确认发送给子模型'}).click();await expect(page.locator('.generation-toast')).toContainText('未找到');
 await page.getByRole('button',{name:'空缺评估',exact:true}).click();
 await page.getByLabel('生成内容语言',{exact:true}).selectOption('en');
 await page.getByRole('button',{name:'中文 / English'}).click();
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.getByRole('heading',{name:'Vacancy assessment',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Personal profile',exact:true}).click();
 await page.getByRole('button',{name:'中文 / English'}).click();
 await page.getByRole('button',{name:'清空个人履历',exact:true}).click();
 await page.getByRole('dialog').getByText('取消',{exact:true}).click();
 await app.close();({app,page}=await launch(dir));
 const snapshot=await page.evaluate(async()=>({profile:await window.career!.profile.load(),ws:await window.career!.load()}));
 expect(snapshot.profile.details?.lists['工作经历'][0].values['职位']).toBe('Software engineer');
 expect(snapshot.ws.workspaces.match.outputLanguage).toBe('en');
}finally{await app.close();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
