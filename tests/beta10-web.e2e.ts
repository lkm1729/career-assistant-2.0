import { test, expect } from '@playwright/test';
import { dataDir, launch, offlineWeb } from './o7-web-fixture';
import { initialProfile } from '../shared/candidate-profile';

test('a direct read waits for the first paint and scroll-triggered reveals on a cold portfolio', async () => {
  const { app, page } = await launch(dataDir());
  try {
    await offlineWeb(app);
    await app.evaluate(({ app }) => {
      app.on('session-created', (s) =>
        s.protocol.handle(
          'https',
          () =>
            new Response(
              `
        <style>body{margin:0}section{height:100vh;background:white}section.ready{background:#247b38}</style>
        <main><section>Projects</section><section>Resume</section><section>Languages</section></main>
        <script>const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
          if(e.intersectionRatio>.55)setTimeout(()=>e.target.classList.add('ready'),700);
        }),{threshold:.55});document.querySelectorAll('section').forEach(e=>observer.observe(e));</script>`,
              { headers: { 'content-type': 'text/html' } },
            ),
        ),
      );
    });
    const site = 'https://portfolio.example.com/';
    const saved = await page.evaluate(
      async ({ site, profile }) => {
        await window.career!.profile.save({
          ...profile,
          details: {
            allowUse: true,
            basic: {},
            lists: { 个人网站: [{ id: 's', values: { 网址: site } }] },
          },
        });
        return window.career!.profile.readSite(site, true, 'public');
      },
      { site, profile: initialProfile },
    );
    const pixels = await app.evaluate(
      ({ nativeImage }, urls) =>
        urls.map((url) => {
          const image = nativeImage.createFromDataURL(url);
          const { width, height } = image.getSize();
          return Array.from(
            image
              .crop({ x: Math.floor(width / 2), y: Math.floor(height / 2), width: 1, height: 1 })
              .toBitmap(),
          ).slice(0, 3);
        }),
      [saved.image!, ...(saved.extraImages ?? [])],
    );
    expect(pixels.length).toBeGreaterThan(2);
    for (const [, green, red] of pixels) expect(green - red).toBeGreaterThan(40);
    expect(saved.coverage).toBe('complete');
  } finally {
    await app.close();
  }
});

test('direct JIJIS import waits for delayed requirements, keeps account text out of the draft and checks image-only lines locally', async () => {
  const { app, page } = await launch(dataDir());
  try {
    await offlineWeb(app);
    await app.evaluate(({ app }) => {
      const dns = process.getBuiltinModule(
        'node:dns/promises',
      ) as typeof import('node:dns/promises');
      dns.lookup = (async () => [
        { address: '8.8.8.8', family: 4 },
      ]) as unknown as typeof dns.lookup;
      const https = process.getBuiltinModule('node:https') as typeof import('node:https');
      const { Readable } = process.getBuiltinModule('node:stream') as typeof import('node:stream');
      const { EventEmitter } = process.getBuiltinModule(
        'node:events',
      ) as typeof import('node:events');
      https.request = ((_options: unknown, cb: (r: unknown) => void) => {
        const req = Object.assign(new EventEmitter(), {
          end: () =>
            cb(
              Object.assign(Readable.from([Buffer.from('<main id="root"></main>')]), {
                statusCode: 200,
                headers: { 'content-type': 'text/html' },
              }),
            ),
        });
        return req;
      }) as typeof https.request;
      app.on('session-created', (s) =>
        s.protocol.handle(
          'https',
          () =>
            new Response(
              `
        <style>body{font:24px Arial;background:white}#posting{min-height:108vh}canvas{background:white}</style>
        <nav>Private account settings</nav><div id="details"><h1>Research Officer</h1><h2>About Fictional University</h2>
        <section id="posting"><h2>Job Description</h2><p>Coordinate weekly field research and prepare quarterly reports.</p></section>
        <section id="skills"></section></div><h1>Related Job results</h1>
        <script>setTimeout(()=>{
          document.querySelector('#skills').innerHTML='<h2>Skills &amp; Requirements</h2><p>Survey design experience required.</p><canvas width="800" height="100"></canvas>';
          const ctx=document.querySelector('canvas').getContext('2d');ctx.font='42px Arial';ctx.fillText('Visual review marker',20,65);
        },2100);</script>`,
              { headers: { 'content-type': 'text/html' } },
            ),
        ),
      );
    });
    await page
      .getByLabel('职缺链接', { exact: true })
      .fill('https://www.jijis.org.hk/job-search/view/123456');
    await page.getByRole('button', { name: '读取职缺', exact: true }).click();
    const body = page.getByLabel('职缺原文', { exact: true });
    await expect(body).toHaveValue(/quarterly reports[\s\S]*Survey design/, { timeout: 30000 });
    await expect(body).not.toHaveValue(/Private account|Related Job|Visual review marker/);
    const review = page.getByLabel('分段截图核对');
    await review.locator('summary').click();
    await expect.poll(() => review.locator('img').count()).toBeGreaterThan(1);
    await expect(review).toContainText('Visual review marker', { timeout: 60000 });
    await expect(body).not.toHaveValue(/Visual review marker/);
  } finally {
    await app.close();
  }
});

test('job reference preserves static text and reports partial coverage for a slow visible transition', async () => {
  const { app, page } = await launch(dataDir());
  try {
    await offlineWeb(app);
    await app.evaluate(({ app }) =>
      app.on('session-created', (s) =>
        s.protocol.handle(
          'https',
          () =>
            new Response(
              '<style>@keyframes deferred{to{opacity:.8}} main{animation:deferred 60s linear}</style><main><h1>Company</h1><p>Recently rendered reference paragraph.</p></main>',
              { headers: { 'content-type': 'text/html' } },
            ),
        ),
      ),
    );
    await page.getByRole('button', { name: /^职缺参考资料 ·/ }).click();
    await page.getByLabel('参考网页链接').fill('https://portfolio.example.com/company');
    await page.getByRole('button', { name: '读取参考网页', exact: true }).click();
    await expect(page.getByLabel('参考资料正文')).toHaveValue(
      /Fictional TypeScript[\s\S]*Recently rendered reference/,
    );
    await expect(page.getByLabel('分段截图核对')).toContainText('仅覆盖部分页面');
  } finally {
    await app.close();
  }
});
