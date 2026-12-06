import { expect, test } from '@playwright/test';
import { dataDir, launch } from './o7-web-fixture';

test('legacy custom practice survives the upgrade without displaying the old intake panels', async () => {
  const { app, page } = await launch(dataDir());
  try {
    await page.evaluate(async () => {
      const api = window.career!;
      const draft = (await api.load()).workspaces.interview;
      await api.saveWorkspace('interview', {
        ...draft,
        interviewPrep: [
          {
            id: 'legacy',
            layer: 'company',
            page: 1,
            quote: 'Our mission',
            question: 'Which team works with commuters first?',
          },
        ],
        interviewQuestions: [
          { question: 'What is your approach?', followUps: ['How do you test?'] },
        ],
      });
    });
    await page.reload();
    await page
      .getByRole('navigation')
      .getByRole('button', { name: /面试工作台/ })
      .click();
    await expect(page.getByRole('region', { name: '公司情报与面试反问' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: '自定义面试问题' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '生成面试工作台', exact: true })).toBeVisible();
    const draft = await page.evaluate(
      async () => (await window.career!.load()).workspaces.interview,
    );
    expect(draft.interviewPrep?.[0].question).toBe('Which team works with commuters first?');
    expect(draft.interviewQuestions?.[0].followUps).toEqual(['How do you test?']);
  } finally {
    await app.close();
  }
});
