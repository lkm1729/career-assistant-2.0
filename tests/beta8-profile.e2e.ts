import { test, expect } from '@playwright/test';
import { dataDir, launch } from './o7-web-fixture';
import { initialProfile } from '../shared/candidate-profile';

test('profile login returns to the requested LinkedIn profile and persists a reusable snapshot', async () => {
  const {app,page}=await launch(dataDir());
  try {
    await app.evaluate(({app})=>{
      const dns = process.getBuiltinModule('node:dns/promises') as typeof import('node:dns/promises');
      dns.lookup = (async()=>[{address:'8.8.8.8',family:4}]) as unknown as typeof dns.lookup;
      app.on('session-created',s=>s.protocol.handle('https',req=>new Response(
        new URL(req.url).pathname.startsWith('/in/')
          ? '<style>body{margin:0}section{height:100vh;background:#113355}footer{height:100vh;background:#cc3311}</style><main><h1>Example profile</h1><article>Portfolio project with quarterly reporting.</article><section>Experience and education</section><section>Projects and courses</section><footer>Languages</footer></main>'
          : '<form><input type="password"></form><main>Private feed fixture</main>',
        {headers:{'content-type':'text/html'}})));
    });
    await page.evaluate(async profile=>window.career!.profile.save({...profile,details:{
      basic:{}, allowUse:true, lists:{个人网站:[{id:'site',values:{网站名称:'LinkedIn',网址:'http://www.linkedin.com/in/example-candidate）'}}]}
    }}),initialProfile);
    await page.reload();
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await page.getByRole('navigation').getByRole('button',{name:/个人履历/}).click();
    await button('网页链接读取').click();
    await expect(page.getByLabel('履历网站',{exact:true})).toHaveValue('https://www.linkedin.com/in/example-candidate');
    await button('在内置浏览器登录').click();
    await app.evaluate(async({BrowserWindow})=>{
      const browser=BrowserWindow.getAllWindows().find(w=>!!w.getParentWindow())!;
      await browser.loadURL('https://www.linkedin.com/feed/foryou/');
    });
    await button('读取已登录的履历网页').click();
    await expect(page.getByRole('dialog')).toContainText('返回原履历网页，再读取');
    expect(await page.evaluate(async()=>(await window.career!.profile.load()).websites)).toBeUndefined();
    await button('返回原履历网页').click();
    await expect.poll(()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>!!w.getParentWindow())?.webContents.getURL())).toMatch(/\/in\/example-candidate/);
    await page.getByLabel('整页分段截图').check();
    await button('读取已登录的履历网页').click();
    await expect(page.getByRole('dialog')).toContainText('网页已保存到个人履历');
    const saved=await page.evaluate(async()=>(await window.career!.profile.load()).websites?.[0]);
    expect(saved?.text).toContain('quarterly reporting');
    expect(saved?.image).toMatch(/^data:image\/jpeg/);
    expect(saved?.extraImages?.length).toBeGreaterThan(1);
    expect(saved?.coverage).toBe('complete');
    expect(saved?.text).toContain('Languages');
    const last=saved!.extraImages!.at(-1)!;
    const pixel=await app.evaluate(({nativeImage},url)=>{
      const image=nativeImage.createFromDataURL(url);
      const {width,height}=image.getSize();
      return [...image.crop({x:Math.floor(width/2),y:Math.floor(height/2),width:1,height:1}).toBitmap()];
    },last);
    expect(pixel[2]).toBeGreaterThan(150);
    expect(pixel[0]).toBeLessThan(80);
    expect(saved?.text).not.toContain('Private feed');
    await page.reload();
    await button('简历设计').click();
    await expect(button('网页链接读取')).toHaveCount(0);
    await button('引用个人履历').click();
    await page.getByRole('dialog').getByRole('checkbox',{name:/网站 · LinkedIn/}).check();
    await button('追加到本页').click();
    await expect(page.locator('#user-prompt')).toHaveValue(/quarterly reporting/);
    await page.getByRole('navigation').getByRole('button',{name:/个人履历/}).click();
    await button('网页链接读取').click();
    const list=page.locator('.site-library');
    await list.locator('summary').click();
    await expect(list.locator('img')).toHaveCount(saved!.extraImages!.length+1);
    await list.getByLabel('全选',{exact:true}).check();
    await list.getByRole('button',{name:/删除所选网页/}).click();
    await list.getByRole('button',{name:'取消',exact:true}).click();
    await expect(list.locator('article')).toHaveCount(1);
    await list.getByRole('button',{name:/删除所选网页/}).click();
    await list.getByRole('button',{name:/确认删除/}).click();
    await expect(list).toHaveCount(0);
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.profile.load()).websites?.length)).toBe(0);
    await expect(page.getByLabel('履历网站',{exact:true})).toHaveValue('https://www.linkedin.com/in/example-candidate');
  } finally {await app.close();}
});

test('text-only public captures include later sections, one and all snapshots can be removed',async()=>{
  const {app,page}=await launch(dataDir());
  try {
    await app.evaluate(({app})=>{
      const dns=process.getBuiltinModule('node:dns/promises') as typeof import('node:dns/promises');
      dns.lookup=(async()=>[{address:'8.8.8.8',family:4}]) as unknown as typeof dns.lookup;
      app.on('session-created',s=>s.protocol.handle('https',()=>new Response(
        '<main><h1>Public portfolio</h1><article style="height:140vh">Projects</article><p>Bottom languages</p></main>',
        {headers:{'content-type':'text/html'}})));
    });
    const urls=['https://portfolio.example.com/one','https://portfolio.example.com/two','https://portfolio.example.com/three'];
    await page.evaluate(async({urls,profile})=>{
      await window.career!.profile.save({...profile,details:{allowUse:true,basic:{},lists:{个人网站:urls.map((url,i)=>({id:String(i),values:{网址:url}}))}},
        websites:urls.slice(1).map(url=>({url,title:url,text:'Sample portfolio',capturedAt:new Date().toISOString()}))});
    },{urls,profile:initialProfile});
    await page.reload();
    await page.getByRole('navigation').getByRole('button',{name:/个人履历/}).click();
    await page.getByRole('button',{name:'网页链接读取',exact:true}).click();
    await page.getByRole('button',{name:'读取履历网站',exact:true}).click();
    await expect(page.getByRole('dialog')).toContainText('网页已保存到个人履历');
    const snapshots=()=>page.evaluate(async()=>(await window.career!.profile.load()).websites);
    const saved=(await snapshots())!.find(s=>s.url===urls[0]);
    expect(saved).toMatchObject({coverage:'complete',text:expect.stringContaining('Bottom languages')});
    expect(saved?.image).toBeUndefined();
    const list=page.locator('.site-library');
    await list.getByLabel('选择网页 '+urls[1],{exact:true}).check();
    await list.getByRole('button',{name:/删除所选网页/}).click();
    await list.getByRole('button',{name:/确认删除/}).click();
    await expect(list.locator('article')).toHaveCount(2);
    await expect.poll(async()=>(await snapshots())!.map(s=>s.url).sort()).toEqual([urls[0],urls[2]].sort());
    await list.getByLabel('全选',{exact:true}).check();
    await list.getByRole('button',{name:/删除所选网页/}).click();
    await list.getByRole('button',{name:/确认删除/}).click();
    await expect.poll(async()=>(await snapshots())!.length).toBe(0);
    await expect(page.getByLabel('履历网站',{exact:true}).locator('option')).toHaveCount(3);
  } finally {await app.close();}
});
