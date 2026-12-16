import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { InterviewStore } from '../electron/interview-store';
import type { InterviewRecord } from '../shared/interview';
import { dataDir, launch } from './o7-web-fixture';

const sample =
  'In addition, I [confirm willingness to work at construction sites] and am available to start on [insert specific start date].';

test('all four workbenches highlight pending details and native exports retain the marks', async ({}, info) => {
  const directory = dataDir();
  const { app, page } = await launch(directory);
  try {
    for (const id of ['resume', 'letter', 'thanks'] as const) {
      await page.evaluate(
        async ({ id, sample }) => {
          const api = window.career!;
          const state = await api.load();
          await api.saveWorkspace(id, { ...state.workspaces[id], document: sample });
          await api.savePreferences({
            ...state.preferences,
            activeTab: id,
            profileOpen: undefined,
          });
        },
        { id, sample },
      );
      await page.reload();
      const labels = { resume: '简历设计', letter: '求职信设计', thanks: '感谢信设计' };
      await page.getByRole('navigation').getByRole('button', { name: labels[id] }).click();
      await page.getByRole('button', { name: '阅读预览', exact: true }).click();
      await expect(page.locator('.markdown-body')).toContainText('construction sites');
      const marked = page.locator(
        id === 'resume'
          ? '.markdown-body .needs-confirmation'
          : id === 'letter'
            ? '.print-sheet .needs-confirmation'
            : '.email-preview span[style*="background-color"]',
      );
      await expect(marked).toHaveCount(2);
      await expect(marked.first()).toBeVisible();
      await expect(marked.first()).toHaveCSS('color', 'rgb(112, 67, 0)');
      await expect(marked.first()).toHaveCSS('background-color', 'rgb(255, 240, 179)');
      if (id !== 'resume') {
        await page.getByRole('button', { name: 'Raw Text', exact: true }).click();
        await expect(page.locator('.raw-document .needs-confirmation')).toHaveCount(2);
      }
    }

    const record: InterviewRecord = {
      id: 'placeholder-fixture',
      createdAt: new Date().toISOString(),
      outputLanguage: 'en',
      connection: {
        providerName: 'Local fixture',
        baseUrl: 'http://127.0.0.1',
        endpoint: '',
        modelId: 'fixture',
        modelName: 'Fixture',
        protocol: 'chat-completions',
        hasKey: false,
        revision: 'fixture',
      },
      input: { job: '', resume: '', evidence: '', systemPrompt: '' },
      materials: {},
      pairs: [{ question: 'Can you confirm [work eligibility]?', answer: sample }],
    };
    const store = new InterviewStore(join(directory, 'workspace.sqlite'));
    try {
      store.save(record);
    } finally {
      store.close();
    }
    await page.evaluate(async () => {
      const api = window.career!;
      await api.savePreferences({
        ...(await api.load()).preferences,
        activeTab: 'interview',
        profileOpen: undefined,
      });
    });
    await page.reload();
    await expect(page.locator('.interview-pairs .needs-confirmation')).toHaveCount(3);

    const text = { en: sample, zh: '' };
    const boardStore = new InterviewStore(join(directory, 'workspace.sqlite'));
    try {
      boardStore.save({
        ...record,
        id: 'board-placeholder-fixture',
        board: {
          intel: { company: [text], role: [text], strategy: [text] },
          topics: [
            {
              id: 'q',
              text,
              answer: text,
              kind: 'STAR',
              followUps: [{ id: 'f', text, answer: text }],
            },
          ],
          closing: [{ id: 'c', text }],
        },
      });
    } finally {
      boardStore.close();
    }
    await page.reload();
    await page.locator('.board-topic > summary').click();
    await expect(page.locator('.practice-board .needs-confirmation')).toHaveCount(16);
    await expect(
      page.locator('.board-topic .interview-answer .needs-confirmation').first(),
    ).toBeVisible();

    for (const extension of ['docx', 'pdf'] as const) {
      const filePath = info.outputPath('placeholder-letter.' + extension);
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, filePath);
      const result = await page.evaluate(
        async ({ sample, extension }) => {
          const blocks = [{ kind: 'p' as const, text: sample }];
          const api = window.career!;
          return extension === 'docx'
            ? api.design.word('letter', blocks, 'traditional', {})
            : api.exportA4('letter', blocks, 'traditional', {});
        },
        { sample, extension },
      );
      expect(result).toContain('已导出');
      const bytes = readFileSync(filePath);
      if (extension === 'docx') {
        const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
        expect((xml.match(/w:fill="FFF0B3"/g) ?? []).length).toBe(2);
      } else {
        expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
        const document = await getDocument({ data: Uint8Array.from(bytes) }).promise;
        try {
          const page = await document.getPage(1);
          const content = await page.getTextContent();
          const text = content.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ');
          expect(text).toContain('[confirm willingness to work at construction sites]');
          expect(text).toContain('[insert specific start date]');
          const operators = await page.getOperatorList();
          const fills = operators.fnArray.flatMap((operation, index) =>
            operation === OPS.setFillRGBColor ? [operators.argsArray[index][0]] : [],
          );
          expect(fills).toContain('#fff0b3');
        } finally {
          await document.cleanup();
        }
      }
    }
  } finally {
    await app.close();
  }
});
