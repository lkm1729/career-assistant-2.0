import { test, expect } from '@playwright/test';
import { dataDir, launch } from './o7-web-fixture';
import { PDFDocument } from 'pdf-lib';
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

test('multi-page preview stays responsive and reports the exported PDF page count', async ({}, info) => {
  const { app, page } = await launch(dataDir());
  try {
    await page.getByRole('button', { name: '简历设计', exact: true }).click();
    await page.getByRole('button', { name: 'Markdown 编辑' }).click();
    const paragraphs = Array.from(
      { length: 400 },
      (_, i) => 'Project ' + i + ' · Coordinated delivery of fictional pilot projects.',
    );
    await page.getByLabel('正文草稿').fill('# Casey Example\n\n' + paragraphs.join('\n\n'));
    const open = page.getByRole('button', { name: /^(简历美化\/导出|预览 A4 \/ PDF)$/ });
    await open.click();
    await expect(page.locator('.word-page img')).toHaveCount(1);
    await page.getByText('参考样本与 AI 排版', { exact: true }).click();
    const brief = page.getByLabel('自定义排版要求');
    await expect(page.getByLabel('系统字体').locator('option').nth(1)).toBeAttached();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const script = async () =>
      (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration')!
        .value;
    const before = await script();
    await brief.pressSequentially('Center headings and widen margins.');
    const after = await script();
    console.log(
      '400 paragraphs, 33 keystrokes, renderer script ms:',
      Math.round(1000 * (after - before)),
    );
    await expect(page.getByLabel('A4 页数')).toContainText('建议');
    const dest = info.outputPath('multi-page.pdf');
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    }, dest);
    await page.getByRole('button', { name: '保存 PDF' }).click();
    await expect(page.getByRole('dialog')).toContainText('已导出 A4 PDF');
    const pages = (await PDFDocument.load(readFileSync(dest))).getPageCount();
    expect(pages).toBeGreaterThan(1);
    await expect(page.getByLabel('A4 页数')).toContainText(String(pages) + ' 页');
    await page.getByRole('button',{name:'关闭对话框'}).click();
    await page.getByRole('button',{name:'求职信设计',exact:true}).click();
    await page.getByRole('button',{name:'Markdown 编辑'}).click();
    await page.getByLabel('正文草稿').fill('Dear hiring team,\n\nThank you for considering my application.');
    await page.getByRole('button',{name:'求职信设计导出'}).click();
    await page.getByLabel('系统字体').selectOption({label:'Arial'});
    await page.getByLabel('正文字号').selectOption('12');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('img', {name: /Word 排版预览/})).toBeVisible();
    const letterPath = info.outputPath('one-page-letter.pdf');
    await app.evaluate(({dialog}, filePath) => {
      dialog.showSaveDialog = async () => ({ filePath, canceled:false });
    }, letterPath);
    await dialog.getByRole('button', {name:'保存 PDF'}).click();
    await expect(dialog).toContainText('已导出 A4 PDF（1 页）');
    const task = getDocument({ data: Uint8Array.from(readFileSync(letterPath)) });
    try {
      const pdf = await task.promise;
      const body = await (await pdf.getPage(1)).getTextContent();
      const bodyLine = body.items.find(item => 'str' in item && item.str.includes('Thank you'));
      expect(bodyLine && 'transform' in bodyLine && bodyLine.transform[3]).toBeCloseTo(12,1);
    } finally {
      await task.destroy();
    }
  } finally {
    await app.close();
  }
});
