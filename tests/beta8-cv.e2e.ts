import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { dataDir, launch } from './o7-web-fixture';
import { pdfFixture } from './material-fixtures';
import { captureWindow } from './capture-window';

test('CV preview and grey/green receipt follow the actual multimodal generation', async({}, info)=>{
  const payloads:string[]=[];
  let succeed=false;
  const server=createServer(async(req,res)=>{
    let body=''; for await(const part of req) body+=part;
    payloads.push(body); res.setHeader('content-type','application/json');
    const content=succeed?JSON.stringify({document:'# Example CV',suggestions:'Layout',rationale:'Evidence'}):'malformed';
    res.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content}}]}));
  });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const {app,page}=await launch(dataDir());
  try {
    await page.evaluate(async({url,bytes})=>{
      const api=window.career!;
      const p=await api.ai.registry.saveProvider({name:'Fixture',baseUrl:url,protocol:'chat-completions',apiKey:'LOCAL'});
      if (!p.ok) throw Error('provider');
      const m=await api.ai.registry.saveModel({name:'Reader',modelId:'fixture',providerId:p.catalog.providers[0].id,protocol:'inherit',forceStream:false,
        parameters:{},parameterSupport:{temperature:false,reasoningEffort:false,maxCompletionTokens:false},
        capabilities:{images:'supported',structuredOutput:'unknown',files:'unknown',tools:'unknown'}});
      if(!m.ok) throw Error('model');
      await api.ai.registry.selectModel('resume',m.catalog.models[0].id,{},m.catalog.pages.resume.revision);
      const stage=await api.materials.stageFiles('resume',[{name:'sample.pdf',bytes:Uint8Array.from(bytes)}]);
      if(!stage.ok || !stage.draft)throw Error('stage');
      const result=await api.materials.importPickedFiles('resume',stage.draft.id,[{id:stage.draft.files[0].id,purpose:'resume'}]);
      if(!result.ok)throw Error(result.diagnostic.message);
    },{url:'http://127.0.0.1:'+(server.address() as {port:number}).port+'/v1',bytes:Array.from(pdfFixture(2))});
    await page.reload();
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await button('简历设计').click();
    const card=page.locator('.cv-tile').filter({hasText:'sample.pdf'});
    await expect(card.getByRole('img',{name:/简历并没有被读取/})).toBeVisible();
    const preview = card.getByRole('button',{name:'预览'});
    const dialog = page.getByRole('dialog');
    await preview.click();
    const image = dialog.getByRole('img');
    await expect(image).toHaveCount(1);
    await expect(image).toHaveAttribute('decoding', 'async');
    await expect(dialog).toContainText('CAREER RESUME PAGE 1');
    await dialog.getByRole('button', {name:'下一页'}).click();
    await expect(image).toHaveCount(1);
    await expect(dialog).toContainText('CAREER RESUME PAGE 2');
    await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await button('关闭对话框').click();
    await preview.click();
    await expect(image).toHaveCount(1);
    await expect(dialog).toContainText('CAREER RESUME PAGE 1');
    await button('关闭对话框').click();
    const tag=card.getByRole('textbox',{name:'参考简历标签 · sample.pdf'});
    await tag.fill('Client-facing CV');
    await tag.press('Enter');
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.materials.list('resume'))[0]?.resumeTag)).toBe('Client-facing CV');
    await card.getByRole('checkbox',{name:'发送资料 sample.pdf'}).check();
    await page.locator('#user-prompt').fill('Use the selected CV.');
    const generate=async()=>{
      await button('生成简历').click();
      await page.getByRole('dialog').getByText('查看本次发送内容',{exact:true}).click();
      await expect(page.getByRole('dialog')).toContainText('Client-facing CV');
      await button('确认发送并生成').click();
    };
    await generate();
    await expect.poll(()=>payloads.length).toBe(1);
    await expect(button('生成简历')).toBeEnabled();
    await expect(card.getByRole('img',{name:/简历并没有被读取/})).toBeVisible();
    succeed=true; await generate();
    await expect(card.getByRole('img',{name:'简历成功被读取'})).toBeVisible();
    expect(payloads[1].match(/"type":"image_url"/g)).toHaveLength(2);
    expect(payloads[1]).toContain('CAREER RESUME PAGE 2');
    expect(payloads[1]).toContain('Client-facing CV');
    await page.reload();
    await expect(tag).toHaveValue('Client-facing CV');
    await expect(card.getByRole('img',{name:'简历成功被读取'})).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await card.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
    await app.evaluate(async ({BrowserWindow}) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      contents.invalidate();
      await contents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    });
    await captureWindow(app, info.outputPath('read-cv.png'));
  } finally {await app.close();server.closeAllConnections();server.close();}
});
