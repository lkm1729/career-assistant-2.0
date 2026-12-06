import {test, expect} from '@playwright/test';
import {join} from 'node:path';
import {readFileSync, writeFileSync} from 'node:fs';
import {unzipSync,strFromU8} from 'fflate';
import {dataDir,launch} from './o7-web-fixture';
import {o4Stores} from './o4-fixture';
import {o3Legacy} from './o3-fixture';
import {pdfFixture} from './material-fixtures';
import {createServer} from 'node:http';
import {PDFDocument} from 'pdf-lib';

test('CV reference, AI proposal, layout history and matching PDF and Word exports',async({},info)=>{
  const dir=dataDir();
  const seed=o4Stores(join(dir,'workspace.sqlite'));
  const document='# Casey Example\n\n## Experience\n\n- CV_PRIVATE monthly analysis.';
  try {
    seed.ai.complete({page:'resume',runId:'design-advice-example',revision:'fixture',input:seed.workspace.readWorkspace('resume')},
      o3Legacy.connection,{document,suggestions:'Make Experience purple, 16 pt, and check pagination.',rationale:'Fictional example'});
  } finally {seed.close();}
  const payloads:string[]=[];
  const server=createServer(async(req,res)=>{
    let data='';for await(const chunk of req)data+=chunk;payloads.push(data);
    res.setHeader('content-type','application/json');
    const advice=data.includes('Make Experience purple');
    const measuring=advice && !data.includes('measuredLayout');
    const advised={preset:'technology',layout:{marginX:20,headings:[{text:'Experience',size:16,color:'#753399'}]},...(measuring?{tool:'measure_layout'}:{})};
    res.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(advice?advised:{preset:'executive',layout:{size:10.5,leading:1.25,align:'center',accent:'#593058',rule:'below'}})}}]}));
  });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const {app,page}=await launch(dir);
  try{
    await page.evaluate(async url=>{
      const api=window.career!;
      const p=await api.ai.registry.saveProvider({name:'Design fixture',baseUrl:url,protocol:'chat-completions',apiKey:'LOCAL'});
      if(!p.ok)throw Error('provider');
      const m=await api.ai.registry.saveModel({name:'Local designer',modelId:'fixture',providerId:p.catalog.providers[0].id,protocol:'inherit',forceStream:false,
        capabilities:{images:'supported',structuredOutput:'unknown',files:'unknown',tools:'supported'},parameterSupport:{temperature:false,reasoningEffort:true,maxCompletionTokens:false},parameters:{}});
      if(!m.ok)throw Error('model');
      await api.ai.registry.selectModel('resume',m.catalog.models[0].id,{},m.catalog.pages.resume.revision);
    },'http://127.0.0.1:'+(server.address() as {port:number}).port+'/v1');
    await page.reload();
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await button('简历设计').click();await button('Markdown 编辑').click();
    await page.getByLabel('正文草稿').fill('# Casey Example\n\n## Experience\n\n- CV_PRIVATE monthly analysis.');
    await button('简历美化/导出').click();
    const sendLayout = button('发送并生成排版方案');
    await expect(sendLayout).toBeVisible();
    await expect(sendLayout.locator('xpath=ancestor::details')).toHaveCount(0);
    await expect(sendLayout).toHaveCSS('color','rgb(255, 255, 255)');
    await expect(page.getByLabel('系统字体').locator('option').nth(1)).toBeAttached();
    await page.getByText('参考样本与 AI 排版',{exact:true}).click();
    await page.getByLabel('自定义排版要求').fill('Keep my draft.');
    await page.getByText('参考样本与 AI 排版',{exact:true}).click();
    await button('填入本版 AI 美化建议').click();
    await expect(page.getByLabel('自定义排版要求')).toHaveValue(/^Keep my draft\.[\s\S]*Make Experience purple/);
    await expect(page.getByLabel('自定义排版要求')).toBeFocused();
    expect(payloads).toHaveLength(0);
    await button('发送并生成排版方案').click();await button('应用到预览').click();
    await expect(page.locator('.word-layout img')).toBeVisible({timeout:45000});
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.load()).workspaces.resume.resumeLayout?.headings?.[0]?.color)).toMatch(/#753399/i);
    expect(payloads).toHaveLength(2); expect(payloads[1]).toContain('measuredLayout');
    expect(payloads.join('')).not.toContain('CV_PRIVATE'); payloads.length=0;
    await page.getByLabel('系统字体').selectOption({label:'Arial'});
    await page.getByLabel('正文字号').selectOption('12');
    const path=join(dir,'reference.pdf');writeFileSync(path,pdfFixture(1));
    await app.evaluate(({dialog},f)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[f]});},path);
    await button('选择参考简历首页').click();
    await expect(page.getByAltText('将发送的参考首页')).toBeVisible();
    await page.getByLabel('自定义排版要求').fill('Center the title.');
    expect(payloads).toHaveLength(0);
    await button('发送并生成排版方案').click();await button('应用到预览').click();
    expect(payloads).toHaveLength(1);expect(payloads[0]).toContain('image_url');expect(payloads[0]).not.toContain('CV_PRIVATE');
    await expect(page.locator('.word-layout img')).toBeVisible({timeout:45000});
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.load()).workspaces.resume.resumeLayout?.align)).toBe('center');
    await page.getByText('参考样本与 AI 排版',{exact:true}).click();
    await page.locator('.design-studio summary').filter({hasText:'排版版本'}).click();
    await button('保存当前排版').click();
    await page.getByLabel('简历排版风格').selectOption('minimal');
    await button('恢复排版').click();
    await expect(page.getByLabel('简历排版风格')).toHaveValue('executive');
    for (const [label,name] of [['保存 Word','CV.docx'],['保存 PDF','CV.pdf']]) {
      const dest=info.outputPath(name);
      await app.evaluate(({dialog},f)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:f});},dest);
      await button(label).click();
      await expect(page.getByRole('dialog')).toContainText(label==='保存 Word'?'已导出可编辑 Word 文档':'已导出 A4 PDF（1 页）');
      if(name.endsWith('docx')) {
        const xml=strFromU8(unzipSync(readFileSync(dest))['word/document.xml']);
        expect(xml).toContain('CV_PRIVATE');expect(xml).toContain('w:color w:val="593058"');expect(xml).toContain('w:sz w:val="21"');
      }else expect((await PDFDocument.load(readFileSync(dest))).getPageCount()).toBe(1);
    }
    await button('关闭对话框').click();
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.load()).workspaces.resume.resumeLayout?.size)).toBe(10.5);
  }finally{await app.close();server.closeAllConnections();server.close();}
});
