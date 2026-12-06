import {test, expect} from '@playwright/test';
import {createServer, type ServerResponse} from 'node:http';
import {dataDir, launch} from './o7-web-fixture';

test('link import formats only the posting, and a failed reformat preserves edits. Only the result area can stop a match', async () => {
  const posting = 'Responsibilities include planning weekly training sessions. Requirements include clear written communication.';
  let formatting = 0, mainFormatting=0;
  const helperInputs:unknown[] = [];
  let pending:ServerResponse | undefined;
  const server = createServer(async (req,res)=>{
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    if (body.model === 'main' && !body.messages[0].content.includes('带行号')) { pending = res; return; }
    if(body.model==='main') mainFormatting++;
    helperInputs.push(body.messages[1].content);
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',
      content:JSON.stringify({blocks:[{line:1,kind:'paragraph',start:formatting++?'missing header':'Requirements include'}]})}}]}));
  });
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:' + (server.address() as {port:number}).port + '/v1';
  const {app,page} = await launch(dataDir());
  try {
    await page.evaluate(async baseUrl => {
      const api = window.career!;
      const r = await api.ai.registry.saveProvider({name:'Fixture',baseUrl,apiKey:'LOCAL',protocol:'chat-completions'});
      if (!r.ok) throw Error('provider');
      for (const id of ['main','helper']) {
        const m = await api.ai.registry.saveModel({name:id,modelId:id,providerId:r.catalog.providers[0].id,
          forceStream:false,protocol:'inherit',parameters:{},capabilities:{images:id==='helper'?'supported':'unknown',files:'unknown',structuredOutput:'unknown'},
          parameterSupport:{reasoningEffort:false,temperature:false,maxCompletionTokens:false}});
        if (!m.ok) throw Error('model');
        const row = m.catalog.models.find(row=>row.modelId===id)!;
        if(id==='main') await api.ai.registry.selectModel('match',row.id,{},m.catalog.pages.match.revision);
        else await api.savePreferences({...((await api.load()).preferences),helperModelId:row.id});
      }
    },url);
    await app.evaluate(({app}, posting)=>{
      const dns = process.getBuiltinModule('node:dns/promises') as typeof import('node:dns/promises');
      const https = process.getBuiltinModule('node:https') as typeof import('node:https');
      const { EventEmitter } = process.getBuiltinModule('node:events') as typeof import('node:events');
      const { Readable } = process.getBuiltinModule('node:stream') as typeof import('node:stream');
      const html = '<h1>Coordinator</h1><main><div data-automation="jobAdDetails">' + posting + '</div></main><form>PRIVATE LOGIN</form>';
      dns.lookup = (async(host:string)=>{if(host!=='jobs.example.com') throw Error('fixture DNS');return [{address:'8.8.8.8',family:4}];}) as unknown as typeof dns.lookup;
      https.request = ((options:{servername:string}, cb:(r:unknown)=>void)=>{
        const req = new EventEmitter() as InstanceType<typeof EventEmitter> & { end:()=>void };
        req.end=()=>{
          if(options.servername!=='jobs.example.com') throw Error('fixture host');
          const response=Readable.from([Buffer.from(html)]);
          cb(Object.assign(response,{statusCode:200,headers:{'content-type':'text/html'}}));
        };
        return req;
      }) as typeof https.request;
      app.on('session-created', s=>s.protocol.handle('https',()=>new Response(html,{headers:{'content-type':'text/html'}})));
    },posting);
    await page.reload();
    const field = page.getByRole('textbox',{name:'职缺原文',exact:true});
    await page.getByLabel('职缺链接',{exact:true}).fill('https://jobs.example.com/job/1');
    await expect(page.getByRole('button',{name:'子模型提取职缺'})).toHaveCount(0);
    await expect(page.getByLabel(/读取后用子模型排版/)).toHaveCount(0);
    expect(helperInputs).toHaveLength(0);
    await page.getByRole('button',{name:'读取职缺',exact:true}).click();
    await expect(field).toHaveValue(posting.replace('Requirements', '\n\nRequirements'));
    await page.getByLabel('分段截图核对').locator('summary').click();
    const firstCapture=await page.getByLabel('分段截图核对').locator('img').first().getAttribute('src');
    await field.fill('My edited posting');
    await page.getByRole('button',{name:'打开内置浏览器'}).click();
    await expect.poll(()=>app.windows().length).toBe(2);
    await expect(app.windows().find(w=>w!==page)!.locator('h1')).toHaveText('Coordinator');
    await app.windows().find(w=>w!==page)!.evaluate(()=>{document.body.style.background='green';});
    await page.getByRole('button',{name:'继续读取',exact:true}).click();
    await expect(page.getByRole('dialog').locator('pre')).toContainText(posting);
    await page.getByRole('button',{name:'保留当前草稿'}).click();
    await expect(field).toHaveValue('My edited posting');
    await page.getByRole('button',{name:'重新排版'}).click();
    await expect(page.locator('.vacancy-status')).toContainText('已保留原文');
    await expect(field).toHaveValue('My edited posting');
    expect(helperInputs[0]).toEqual([{type:'text',text:'1 '+posting},{type:'image_url',image_url:{url:firstCapture}}]);
    expect(helperInputs[2]).toEqual([{type:'text',text:'1 My edited posting'},{type:'image_url',image_url:{url:firstCapture}}]);
    await field.fill(posting);
    await page.getByRole('button',{name:'保存职缺内容',exact:true}).click();
    await expect.poll(()=>page.evaluate(async image=>(await window.career!.materials.list('match'))[0]?.pages[0]?.image===image,firstCapture)).toBe(true);
    const manage = page.getByRole('button',{name:'管理已存截图'});
    await manage.click();
    await page.getByRole('dialog').getByRole('checkbox').first().check();
    await page.getByRole('button',{name:/确认删除所选截图/}).click();
    await expect(manage).toHaveCount(0);
    await page.getByRole('button',{name:'保存职缺内容',exact:true}).click();
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.materials.list('match'))[0]?.pages[0]?.image??null)).toBeNull();
    await page.getByLabel('匹配使用的简历正文').fill('Private candidate CV.');
    await page.getByRole('button',{name:'评估匹配度',exact:true}).click();
    await expect(page.getByRole('dialog')).toContainText('按需调用子模型');
    await page.getByRole('button',{name:'确认发送并匹配'}).click();
    const stop = page.getByRole('button',{name:'停止本次匹配',exact:true});
    await expect.poll(()=>!!pending).toBe(true);
    await expect(stop).toHaveCount(1);
    await expect(page.locator('#ai-result-match').getByRole('button',{name:'停止本次匹配'})).toBeEnabled();
    await expect(page.locator('.input-footer .spin,.result-navigation .spin')).toHaveCount(0);
    await stop.click();
    await expect(stop).toHaveCount(0);
    expect((await page.evaluate(()=>window.career!.match.history())).length).toBe(0);
    await page.evaluate(async()=>{ const api=window.career!; await api.savePreferences({...((await api.load()).preferences),helperModelId:undefined}); });
    await page.reload();
    await page.getByRole('button',{name:'读取职缺',exact:true}).click();
    await expect.poll(()=>mainFormatting).toBe(1);
  } finally {
    pending?.destroy();
    await app.close();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(()=>resolve()));
  }
});
