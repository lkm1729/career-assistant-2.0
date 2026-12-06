import {test, expect} from '@playwright/test';
import {dataDir, launch, offlineWeb} from './o7-web-fixture';

const posting = `<nav>Private account settings</nav>
<div id="root"><div role="alert">This Job Post have been closed on 2026-01-15</div>
<article><h1>Event Operation Assistant</h1><p>Example Event Technology</p>
<p>JIS00000001</p><div>Posted On 2026-01-05</div><div>Closing On 2026-01-15</div>
<p>Part Time</p><p>Temporary</p><dl><dt>Salary</dt><dd>HKD ($) 600 - 800 per day</dd>
<dt>Vacancies</dt><dd>3</dd><dt>Location</dt><dd>Example District</dd></dl>
<section><h2>Job Description</h2><p>Help plan and operate events with the AI product team.</p>
<ul><li>Prepare events for the team.</li></ul></section>
<section><h2>Skills &amp; Requirements</h2><p>Experience preparing client events.</p></section></article>
<section><h2>About Example Event Technology</h2><p>Event logistics demonstration</p></section>
<section><h2>Application Methods</h2><p>Write to <a href="mailto:jobs@example.test">jobs@example.test</a></p>
<section class="applicant-profile"><h3>My application</h3><p>PRIVATE-PERSONAL-ADDRESS</p></section></section>
<section><h2>Nature of Business</h2><p>Information Technology / Telecom / Technology</p>
<h2>Job Categories</h2><p>Sales / Account Servicing / Business Development</p></section>
<h2>Related Job results</h2><p>Another unrelated job</p></div>`;

for (const group of ['posting','reference'] as const) {
  test('complete and persist a scoped JIJIS '+group+' with images, including after reopening', async()=>{
    const dir=dataDir();
    const {app,page}=await launch(dir);
    try {
      await offlineWeb(app);
      await app.evaluate(({app},html)=>{
        const dns=process.getBuiltinModule('node:dns/promises') as typeof import('node:dns/promises');
        dns.lookup=(async()=>[{address:'8.8.8.8',family:4}]) as unknown as typeof dns.lookup;
        app.on('session-created',s=>s.protocol.handle('https',()=>new Response(html,{headers:{'content-type':'text/html'}})));
      },posting);
      if(group==='reference')await page.getByRole('button',{name:/^职缺参考资料 ·/}).click();
      await page.getByLabel(group==='posting'?'职缺链接':'参考网页链接',{exact:true}).fill('https://www.jijis.org.hk/job-search/view/123456');
      await page.getByRole('button',{name:'打开内置浏览器'}).click();
      await expect.poll(()=>app.windows().length).toBe(2);
      await app.windows().find(w=>w!==page)!.locator('article').waitFor();
      await page.getByRole('button',{name:'继续读取',exact:true}).click();
      await expect(page.locator('.vacancy-status .ai-thinking')).toHaveCSS('animation-name',/loading-sweep/);
      const body=page.getByLabel(group==='posting'?'职缺原文':'参考资料正文',{exact:true});
      await expect(body).toHaveValue(/This Job Post[\s\S]*JIS00000001[\s\S]*Posted On[\s\S]*Closing On[\s\S]*Temporary[\s\S]*600 - 800[\s\S]*Example District[\s\S]*Job Description[\s\S]*Skills &[\s\S]*Event logistics demonstration[\s\S]*jobs@example.test[\s\S]*Business Development/,{timeout:15000});
      await expect(body).not.toHaveValue(/PRIVATE|Private account|unrelated job/);
      await page.getByRole('button',{name:group==='posting'?'保存职缺内容':'保存职缺参考资料',exact:true}).click();
      await expect.poll(()=>page.evaluate(async()=> (await window.career!.materials.list('match')).filter(i=>i.sourceKind==='web'&&i.pages.some(p=>p.image)).length)).toBe(1);
    } finally {await app.close();}
    const reopened=await launch(dir);
    try {
      const counts=await reopened.page.evaluate(async(group)=>{
        const api=window.career!.materials;
        const item=(await api.list('match')).find(i=>i.jobSource?.group===group)!;
        if(!item.selected)await api.select('match',item.id,item.revision,true);
        const withImages=await api.manifest('match',true), textOnly=await api.manifest('match',false);
        return {all:item.pages.filter(p=>p.image).length, sent:withImages.imageCount, textOnly:textOnly.imageCount};
      },group);
      expect(counts.all).toBeGreaterThan(0);
      expect(counts.sent).toBe(counts.all);
      expect(counts.textOnly).toBe(0);
      if(group==='posting'){
        const body=reopened.page.getByLabel('职缺原文',{exact:true});
        await body.fill((await body.inputValue())+'\nLocal edit after reopening.');
        await reopened.page.getByRole('button',{name:'保存职缺内容',exact:true}).click();
        await expect.poll(()=>reopened.page.evaluate(async()=>{
          const item=(await window.career!.materials.list('match'))[0];
          return item.pages[0].text.includes('Local edit after reopening.')?item.pages.filter(p=>p.image).length:0;
        })).toBe(counts.all);
      }
    }finally{await reopened.app.close();}
  });
}
