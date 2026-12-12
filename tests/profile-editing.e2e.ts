import { expect, test, type ElectronApplication } from '@playwright/test';
import { initialProfile } from '../shared/candidate-profile';
import { dataDir, launch } from './o7-web-fixture';

async function observeProfileWrites(app: ElectronApplication) {
  await app.evaluate(() => {
    const { StatementSync } = process.getBuiltinModule(
      'node:sqlite',
    ) as typeof import('node:sqlite');
    const original = StatementSync.prototype.run;
    const writes: number[] = [];
    Reflect.set(globalThis, 'testProfileWrites', writes);
    StatementSync.prototype.run = new Proxy(original, {
      apply(target, statement: { sourceSQL: string }, args) {
        if (statement.sourceSQL.startsWith('INSERT INTO candidate_profile'))
          writes.push(performance.now());
        return Reflect.apply(target, statement, args);
      },
    });
  });
}

test('typing into a large profile avoids rewriting the full profile on each keystroke', async () => {
  const { app, page } = await launch(dataDir());
  try {
    const profile = {
      ...initialProfile,
      details: {
        allowUse: true,
        basic: { 中文姓名: '示例用户' },
        lists: {
          个人能力: [{ id: 'skill', values: { 能力: 'TypeScript' } }],
          工作经历: Array.from({ length: 20 }, (_, i) => ({
            id: 'role-' + i,
            values: { 职位: '示例职位 ' + i, 工作内容: '示例工作内容。'.repeat(1800) },
          })),
        },
      },
    };
    await page.evaluate((value) => window.career!.profile.save(value), profile);
    await page.reload();
    await page
      .getByRole('navigation')
      .getByRole('button', { name: /个人履历/ })
      .click();
    await page.getByRole('button', { name: '技能与语言', exact: true }).click();
    const field = page.getByLabel('能力', { exact: true });
    await expect(field).toHaveValue('TypeScript');
    await observeProfileWrites(app);
    await field.press('End');
    await field.pressSequentially(' and documentation', { delay: 35 });
    const count = () =>
      app.evaluate(() => (Reflect.get(globalThis, 'testProfileWrites') as number[]).length);
    expect(await count()).toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: '保存个人履历', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: '个人履历已保存' })).toBeVisible();
    const saved = await page.evaluate(() => window.career!.profile.load());
    expect(saved.details?.lists.个人能力[0].values.能力).toBe('TypeScript and documentation');
    expect(saved.details?.lists.工作经历).toEqual(profile.details.lists.工作经历);

    await field.press('End');
    await field.pressSequentially(' plus reviews');
    await page
      .getByRole('navigation')
      .getByRole('button', { name: '简历设计', exact: true })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await window.career!.profile.load()).details?.lists.个人能力[0].values.能力,
        ),
      )
      .toBe('TypeScript and documentation plus reviews');
  } finally {
    await app.close();
  }
});
