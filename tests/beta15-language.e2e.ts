import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { InterviewStore } from '../electron/interview-store';
import { parseBoard } from '../shared/interview-board';
import { o4Stores, seedO4 } from './o4-fixture';
import { boardFixture, singleLanguageBoard } from './interview-board-fixture';
import { dataDir, launch } from './o7-web-fixture';

test('saved Chinese, English, bilingual and legacy results are visible through the language filters', async () => {
  const dir = dataDir();
  const database = join(dir, 'workspace.sqlite');
  seedO4(database);
  const tables = o4Stores(database);
  const interviews = new InterviewStore(database);
  try {
    const [legacy] = tables.matches.list();
    for (const [outputLanguage, summary] of [
      ['zh', '中文评估正文'],
      ['en', 'English assessment summary'],
    ] as const) {
      tables.matches.save({
        ...legacy,
        summary,
        id: randomUUID(),
        input: { ...legacy.input, outputLanguage },
      });
    }
    for (const page of ['resume', 'letter', 'thanks'] as const) {
      for (const outputLanguage of ['zh', 'en'] as const) {
        const draft = { ...tables.workspace.readWorkspace(page), outputLanguage };
        tables.workspace.saveWorkspace(page, draft);
        tables.ai.complete(
          { page, runId: randomUUID(), revision: 'fixture', input: draft, outputLanguage },
          legacy.connection,
          {
            document: outputLanguage === 'zh' ? '中文历史正文' : 'English saved document',
            suggestions: 'Fixture',
            rationale: 'Fixture',
          },
        );
      }
    }
    for (const language of ['zh', 'en', 'bilingual'] as const) {
      const single = language === 'bilingual' ? undefined : language;
      interviews.save({
        id: randomUUID(),
        createdAt: legacy.createdAt,
        input: legacy.input,
        connection: legacy.connection,
        // Include a pre-Beta 15 English board whose language is recorded only in the generated fields.
        ...(language === 'zh' ? { outputLanguage: 'zh' } : {}),
        board: parseBoard(
          JSON.stringify(single ? singleLanguageBoard(single) : boardFixture()),
          new Map(),
          randomUUID,
          single,
        ),
        materials: null,
        pairs: [],
      });
    }
    tables.workspace.savePreferences({
      ...tables.workspace.load().preferences,
      profileOpen: undefined,
    });
  } finally {
    interviews.close();
    tables.close();
  }
  const { app, page } = await launch(dir);
  const tab = (name: string) =>
    page.getByRole('navigation').getByRole('button', { name, exact: true });
  try {
    await tab('空缺评估').click();
    const match = page.locator('.evaluation-panel .score-history');
    await match.locator('summary').click();
    const matchFilter = match.getByLabel('历史版本语言');
    await matchFilter.selectOption('en');
    const matchRows = match.locator('.history-select-row');
    await expect(matchRows).toHaveCount(1);
    await expect(matchRows.first()).toContainText('English');
    await matchRows.getByRole('checkbox').check();
    await matchFilter.selectOption('zh');
    await expect(matchRows).toHaveCount(1);
    await expect(matchRows.getByRole('checkbox')).not.toBeChecked();
    await matchRows.getByRole('button').click();
    await expect(page.locator('.evaluation-panel')).toContainText('中文评估正文');
    await matchFilter.selectOption('unknown');
    await expect(matchRows).toHaveCount(1);
    await expect(matchRows).toContainText('未记录语言');

    await tab('面试工作台').click();
    const interview = page.locator('.evaluation-panel .interview-history');
    await interview.locator('summary').click();
    const interviewFilter = interview.getByLabel('历史版本语言');
    const interviewRows = interview.locator('.history-select-row');
    await interviewFilter.selectOption('en');
    await expect(interviewRows).toHaveCount(1);
    await interviewRows.getByRole('button').click();
    const intel = page.getByRole('region', { name: '三层公司情报网' });
    await expect(intel).toContainText('The team needs engineering skills.');
    await interviewFilter.selectOption('bilingual');
    await expect(interviewRows).toHaveCount(1);
    await interviewRows.getByRole('button').click();
    const languages = page.getByRole('group', { name: '结果显示语言' });
    await languages.getByRole('button', { name: '中文' }).click();
    await expect(intel).toContainText('团队需要工程技能。');
    await languages.getByRole('button', { name: 'English' }).click();
    await expect(intel).toContainText('The team needs engineering skills.');
    await expect(page.getByLabel('生成内容语言')).toHaveValue('zh');

    for (const [title, chineseCount] of [['简历设计', 2], ['求职信设计', 2], ['感谢信设计', 1]] as const) {
      await tab(title).click();
      await page.getByRole('button', { name: '查看记录', exact: true }).last().click();
      const history = page.getByRole('dialog');
      const versions = history.locator('.version-row');
      await history.getByLabel('历史版本语言').selectOption('en');
      await expect(versions).toHaveCount(1);
      await versions.getByRole('button').click();
      await expect(history.locator('.version-detail')).toContainText('English saved document');
      await history.getByLabel('历史版本语言').selectOption('zh');
      await expect(versions).toHaveCount(chineseCount);
      await versions.first().getByRole('button').click();
      await expect(history.locator('.version-detail')).toContainText('中文历史正文');
      await history.getByRole('button', { name: '返回工作区' }).click();
    }
  } finally {
    await app.close();
  }
});
