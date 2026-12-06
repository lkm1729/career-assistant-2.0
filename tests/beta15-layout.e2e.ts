import { test, expect, type ElectronApplication, type Locator } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import { strFromU8, unzipSync } from 'fflate';
import { dataDir, launch } from './o7-web-fixture';
import { countWordConversions, saveNativePdf } from './native-word-fixture';

async function save(app: ElectronApplication, dialog: Locator, label: string, filePath: string) {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ filePath, canceled: false });
  }, filePath);
  await dialog.getByRole('button', { name: label, exact: true }).click();
  await expect(dialog).toContainText(/已导出/, { timeout: 25000 });
  return readFileSync(filePath);
}

async function printedText(file: Buffer) {
  const task = getDocument({ data: Uint8Array.from(file) });
  try {
    const pdf = await task.promise;
    const content = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const words = await page.getTextContent();
      content.push(
        words.items.flatMap((item) =>
          'str' in item
            ? [
                {
                  text: item.str,
                  transform: item.transform,
                  font: words.styles[item.fontName].fontFamily,
                },
              ]
            : [],
        ),
      );
    }
    return content;
  } finally {
    await task.destroy();
  }
}

test('cover letter uses the saved Word pagination and reuses one conversion for preview, page turns and PDF', async ({}, info) => {
  const { page, app } = await launch(dataDir());
  try {
    const conversions = await countWordConversions(app);
    const text = [
      '**Alex Example**',
      'alex@example.org',
      'Dear Team,',
      'Alpha anchor  \nBeta anchor',
      'Gamma anchor with **strong evidence** and *exact wording*. [Portfolio](https://example.org/)',
      ...Array.from({ length: 30 }, (_, i) => 'Additional paragraph ' + (i + 1) + '.'),
      'Sincerely,',
      'Alex Example',
    ].join('\n\n');
    await page.evaluate(async (text) => {
      const api = window.career!;
      const state = await api.load();
      await api.saveWorkspace('letter', {
        ...state.workspaces.letter,
        document: text,
        resumeLayout: { font: 'Arial', size: 12, leading: 1.5, paragraphAfter: 12 },
      });
      await api.savePreferences({
        ...state.preferences,
        activeTab: 'letter',
        profileOpen: undefined,
      });
    }, text);
    await page.reload();
    await page.getByRole('button', { name: '求职信设计导出' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: '查看实际 PDF 分页' })).toHaveCount(0);
    const image = dialog.getByRole('img', { name: /Word 排版预览/ });
    await expect(image).toHaveAccessibleName(/1 \//, { timeout: 25000 });
    await expect(image).toHaveCount(1);
    const first = await image.getAttribute('src');
    writeFileSync(
      info.outputPath('letter-preview-page-1.png'),
      Buffer.from(first!.split(',')[1], 'base64'),
    );
    await dialog.getByRole('button', { name: '下一页' }).click();
    await expect(image).toHaveAccessibleName(/2 \//);
    await expect(image).not.toHaveAttribute('src', first!);
    await dialog.getByRole('button', { name: '上一页' }).click();
    await expect(image).toHaveAttribute('src', first!);
    const docx = info.outputPath('letter.docx');
    const native = info.outputPath('letter-Word-SaveAs.pdf');
    const word = await save(app, dialog, '保存 Word', docx);
    const pdf = await save(app, dialog, '保存 PDF', info.outputPath('letter.pdf'));
    expect(await conversions()).toBe(1);
    expect((await PDFDocument.load(pdf, { updateMetadata: false })).getProducer()).toContain(
      'Microsoft',
    );
    const xml = strFromU8(unzipSync(word)['word/document.xml']);
    expect(xml).toMatch(/<w:b\/><\/w:rPr><w:t xml:space="preserve">strong evidence/);
    expect(xml).toMatch(/<w:i\/><\/w:rPr><w:t xml:space="preserve">exact wording/);
    expect(xml).toContain('w:firstLineChars="200"');
    expect(xml).toContain('<w:hyperlink');
    await saveNativePdf(docx, native);
    const pages = await printedText(pdf);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.at(-1)?.some((item) => item.text.includes('Alex Example'))).toBe(true);
    const nativePages = await printedText(readFileSync(native));
    expect(pages).toEqual(nativePages);
    const [alpha, beta, gamma] = ['Alpha', 'Beta', 'Gamma'].map(
      (key) => pages[0].find((item) => item.text.startsWith(key))!.transform,
    );
    expect(alpha[4]).toBeGreaterThan(beta[4] + 12);
    expect(gamma[4]).toBeCloseTo(alpha[4], 1);
    expect(alpha[3]).toBeCloseTo(12, 1);
  } finally {
    await app.close();
  }
});

test('custom CV typography survives reopening and drives Word and PDF', async ({}, info) => {
  const { page, app } = await launch(dataDir());
  try {
    const document =
      '# Alex Example\n\nalex@example.org\n\n***\n\n## Profile\n\nAlpha detail.\n\nBeta detail.\n\n## Experience\n\nVerified test work.';
    await page.evaluate(async (document) => {
      const api = window.career!;
      const state = await api.load();
      await api.saveWorkspace('resume', { ...state.workspaces.resume, document });
      await api.savePreferences({
        ...state.preferences,
        activeTab: 'resume',
        profileOpen: undefined,
      });
    }, document);
    await page.reload();
    const open = page.getByRole('button', { name: '简历美化/导出' });
    await expect(page.locator('.markdown-body hr')).toHaveCount(0);
    await open.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('正文字号', { exact: true }).selectOption('custom');
    const size = dialog.getByRole('spinbutton', { name: /自定义正文字号/ });
    await size.fill('13.5');
    await size.press('Enter');
    await dialog.getByLabel('行距', { exact: true }).selectOption('custom');
    const leading = dialog.getByRole('spinbutton', { name: /自定义行距/ });
    await leading.fill('1.27');
    await leading.press('Enter');
    await size.fill('25');
    await size.press('Tab');
    await expect(dialog.getByText('未应用，请输入范围内且符合步长的数值。')).toBeVisible();
    await expect(size).toHaveValue('13.5');
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const draft = (await window.career!.load()).workspaces.resume;
          return [draft.resumeLayout?.size, draft.resumeLayout?.leading, draft.document];
        }),
      )
      .toEqual([13.5, 1.27, document]);
    await dialog.getByRole('button', { name: '关闭对话框' }).click();
    await page.reload();
    await open.click();
    await expect(size).toHaveValue('13.5');
    await expect(leading).toHaveValue('1.27');
    const image = dialog.getByRole('img', { name: /Word 排版预览/ });
    await expect(image).toBeVisible({ timeout: 25000 });
    const png = await image.getAttribute('src');
    writeFileSync(
      info.outputPath('cv-preview-page-1.png'),
      Buffer.from(png!.split(',')[1], 'base64'),
    );
    const docx = await save(app, dialog, '保存 Word', info.outputPath('custom-cv.docx'));
    const pdf = await save(app, dialog, '保存 PDF', info.outputPath('custom-cv.pdf'));
    const xml = strFromU8(unzipSync(docx)['word/document.xml']);
    expect(xml).toContain('w:line="305"');
    expect(xml).toContain('w:sz w:val="27"');
    expect(xml.match(/w:sz="6" w:space="3"/g)).toHaveLength(2);
    expect(xml).not.toMatch(/w:sz="4"/);
    const text = await printedText(pdf);
    expect(text[0].find((item) => item.text === 'Alpha detail.')?.transform[3]).toBeCloseTo(
      13.5,
      1,
    );
  } finally {
    await app.close();
  }
});

test('cover letter compatibility export requires an explicit choice when native pagination fails', async ({}, info) => {
  const { page, app } = await launch(dataDir());
  try {
    const destination = info.outputPath('compatibility.pdf');
    await app.evaluate(({ dialog }, filePath) => {
      const childProcess = process.getBuiltinModule(
        'node:child_process',
      ) as typeof import('node:child_process');
      const { promisify } = process.getBuiltinModule('node:util') as typeof import('node:util');
      const original = childProcess.execFile;
      // Limit the injected error to Word conversion, so the app still handles real print and storage.
      childProcess.execFile = Object.assign(original.bind(childProcess), {
        [promisify.custom]: (...args: unknown[]) => {
          const options = args[2] as import('node:child_process').ExecFileOptions | undefined;
          if (options?.env?.CAREER_LAYOUT_DIR)
            return Promise.reject(Error('Fixture Word unavailable'));
          return Reflect.apply(promisify(original), childProcess, args);
        },
      }) as typeof original;
      dialog.showSaveDialog = async () => ({ filePath, canceled: false });
      const answers = { choice: 1 };
      Reflect.set(globalThis, 'wordTestDialog', answers);
      dialog.showMessageBox = async () => ({ response: answers.choice, checkboxChecked: false });
    }, destination);
    await page
      .getByRole('navigation')
      .getByRole('button', { name: '求职信设计', exact: true })
      .click();
    await page.getByRole('button', { name: 'Markdown 编辑' }).click();
    await page
      .getByLabel('正文草稿')
      .fill('Dear Recruiting Team,\n\nI would welcome the opportunity to contribute.');
    await page.getByRole('button', { name: '求职信设计导出' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('status', { name: 'A4 页数' })).toContainText('兼容排版预览');
    const pdf = dialog.getByRole('button', { name: '保存 PDF', exact: true });
    await pdf.click();
    await expect(dialog).toContainText('已取消导出');
    expect(() => readFileSync(destination)).toThrow();
    await app.evaluate(() => {
      Reflect.get(globalThis, 'wordTestDialog').choice = 0;
    });
    await pdf.click();
    await expect(dialog).toContainText('已导出 A4 PDF（1 页）');
    expect(
      (await PDFDocument.load(readFileSync(destination), { updateMetadata: false })).getPageCount(),
    ).toBe(1);
  } finally {
    await app.close();
  }
});
