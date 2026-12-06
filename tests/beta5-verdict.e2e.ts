import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { dataDir, launch } from './o7-web-fixture';
import { o4Stores } from './o4-fixture';
import { o3Legacy } from './o3-fixture';

for (const [recommendation, label] of [
  ['apply', '建议申请'],
  ['consider', '考虑申请'],
  ['not-recommended', '不建议申请'],
  ['uncertain', '需要补充确认'],
] as const) {
  test(`completed report shows the breathing ${recommendation} sign`, async ({}, info) => {
    const dir = dataDir();
    const stores = o4Stores(join(dir, 'workspace.sqlite'));
    try {
      stores.matches.save({
        ...o3Legacy,
        recommendation,
        requirements: o3Legacy.requirements.filter(item => !item.hard || item.status === 'met'),
        hardGates: ['TypeScript'],
      });
    } finally {
      stores.close();
    }

    const { app, page } = await launch(dir);
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' });
      const sign = page.locator('.match-decision');
      await expect(sign).toHaveText(label);
      if(recommendation==='uncertain') await expect(sign).toHaveCSS('font-weight','300');
      await expect(sign).toHaveCSS('animation-name', 'neon-breath');
      await expect(sign).toHaveCSS('animation-duration', '5.6s');
      await expect(sign).toHaveCSS('animation-iteration-count', 'infinite');
      await expect(sign).toHaveCSS('border-top-style', 'solid');
      const style = await sign.evaluate(el => {
        const css = getComputedStyle(el);
        const frames = (el.getAnimations()[0].effect as KeyframeEffect).getKeyframes();
        return {
          matchingBorder: css.borderTopColor === css.color,
          opacity: frames.map(frame => Number(frame.opacity)),
        };
      });
      expect(style).toEqual({ matchingBorder: true, opacity: [1, 0.75, 1] });
      const bar = page.locator('.match-score-track > span').first();
      await expect(bar).toHaveCSS('animation-direction', /alternate/);
      await expect(page.locator('.match-basis h3')).toHaveCSS('animation-direction', 'normal');
      await sign.scrollIntoViewIfNeeded();
      await page.locator('.match-guidance-card').screenshot({ path: info.outputPath('verdict.png') });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(sign).toHaveCSS('animation-name', 'none');
      await expect(sign).toHaveCSS('opacity', '1');
    } finally {
      await app.close();
    }
  });
}
