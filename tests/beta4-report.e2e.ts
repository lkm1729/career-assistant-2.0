import {test, expect} from '@playwright/test';
import {join} from 'node:path';
import {dataDir, launch} from './o7-web-fixture';
import {o4Stores} from './o4-fixture';
import {o3Legacy} from './o3-fixture';
import {captureWindow} from './capture-window';

test('completed historical report keeps the glint, readable headings and the hard requirement check', async ({}, info)=>{
  const dir = dataDir();
  const stores = o4Stores(join(dir,'workspace.sqlite'));
  try { stores.matches.save({...o3Legacy,recommendation:'apply'}); } finally { stores.close(); }
  const {app,page} = await launch(dir);
  try {
    await page.emulateMedia({reducedMotion:'no-preference'});
    const verdict = page.locator('.match-decision');
    await expect(verdict).toHaveText('需要补充确认');
    const bar = page.locator('.match-score-track > span').first();
    await expect(bar).toHaveAttribute('data-visible','false');
    expect(await bar.evaluate(el=>el.getBoundingClientRect().width)).toBe(0);
    await bar.locator('..').scrollIntoViewIfNeeded();
    await expect(bar).toHaveAttribute('data-visible','true');
    await expect.poll(()=>bar.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(0);
    expect(await bar.evaluate(el=>getComputedStyle(el,'::after').animationIterationCount)).toBe('infinite');
    for (const section of ['.match-basis','.match-limits','.match-next']) {
      await expect(page.locator(section+' h3')).toHaveCSS('animation-iteration-count','infinite');
      await expect(page.locator(section+' li strong').first()).toHaveCSS('animation-iteration-count','infinite');
    }
    await page.locator('.match-guidance-card').evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    await captureWindow(app,info.outputPath('guidance.png'));
    await page.emulateMedia({reducedMotion:'reduce'});
    expect(await bar.evaluate(el=>getComputedStyle(el,'::after').animationName)).toBe('none');
    await expect(page.locator('.match-basis h3')).toHaveCSS('animation-name','none');
  } finally { await app.close(); }
});
