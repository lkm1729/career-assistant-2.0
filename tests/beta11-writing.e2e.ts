import { test, expect } from '@playwright/test';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { dataDir, launch } from './o7-web-fixture';

test('CV local fit preserves text and verifies clickable workbook and PDF contact links', async ({}, info) => {
  const { app, page } = await launch(dataDir());
  const paragraphs = Array.from(
    { length: 42 },
    (_, i) => 'Project ' + (i + 1) + ' · delivered a verified pilot report.',
  ).join('\n\n');
  const markdown =
    '# Alex Example\n\n**Example University** | **BA Design**\n\nAlex@example.org · https://alex.example.org/cv\n\n---\n\n## Profile\n\nExample profile.\n\n## Experience\n\n' +
    paragraphs;
  const contacts = ['mailto:Alex@example.org', 'https://alex.example.org/cv'];
  try {
    await app.evaluate(({ shell }) => {
      const links: string[] = [];
      Object.assign(globalThis, { fixtureContactLinks: links });
      shell.openExternal = async (href) => {
        links.push(href);
      };
    });
    await page.evaluate(async (doc) => {
      const api = window.career!;
      const snap = await api.load();
      await api.saveWorkspace('resume', {
        ...snap.workspaces.resume,
        document: doc,
        resumeLayout: { paragraphAfter: 12 },
        printPreset: 'traditional',
      });
      await api.savePreferences({
        ...snap.preferences,
        activeTab: 'resume',
        profileOpen: undefined,
      });
    }, markdown);
    await page.reload();
    const workbench = page.locator('.markdown-body');
    await expect(workbench.getByText('BA Design', { exact: true })).toHaveCSS(
      'font-weight',
      /[67]00/,
    );
    await workbench.getByRole('link', { name: 'Alex@example.org' }).click();
    await page.getByRole('button', { name: '简历美化/导出' }).click();
    const dialog = page.getByRole('dialog');
    const preview = dialog.locator('.word-layout');
    await expect(dialog.getByLabel('段后间距')).toHaveCount(0);
    await expect(dialog.getByRole('button',{name:'查看实际 PDF 分页'})).toHaveCount(0);
    await preview.getByRole('link', { name: 'https://alex.example.org/cv' }).click();
    expect(await app.evaluate(() => Reflect.get(globalThis, 'fixtureContactLinks'))).toEqual(
      contacts,
    );
    await expect(page.getByLabel('A4 页数')).toContainText('2 页');
    await dialog.getByRole('button', { name: '本机试排至一页' }).click();
    await dialog.getByRole('button', { name: '应用到预览' }).click();
    await expect(page.getByLabel('A4 页数')).toContainText('1 页');
    const image = preview.locator('img');
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(e=>e instanceof HTMLImageElement ? e.naturalWidth : 0)).toBeGreaterThan(1700);
    await dialog.getByText('查看正文与链接', {exact:true}).click();
    await expect(dialog.locator('.word-preview-text')).toContainText('Project 42');
    const source = await image.getAttribute('src');
    writeFileSync(info.outputPath('word-preview.png'),Buffer.from(source!.split(',')[1],'base64'));
    const dest = info.outputPath('compact-cv.pdf');
    await app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
    }, dest);
    await dialog.getByRole('button', { name: '保存 PDF' }).click();
    await expect(dialog).toContainText('已导出 A4 PDF（1 页）');
    const pdf = await PDFDocument.load(readFileSync(dest));
    const annots = pdf.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    const urls = annots
      .asArray()
      .map((ref) =>
        pdf.context
          .lookup(ref, PDFDict)
          .lookup(PDFName.of('A'), PDFDict)
          .lookup(PDFName.of('URI'), PDFString)
          .decodeText(),
      );
    expect(urls).toEqual(expect.arrayContaining(contacts));
    const wordFile = info.outputPath('compact-cv.docx');
    await app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
    }, wordFile);
    await dialog.getByRole('button', { name: '保存 Word' }).click();
    await expect(dialog).toContainText('已导出可编辑 Word 文档');
    const word = unzipSync(readFileSync(wordFile));
    const relationships = strFromU8(word['word/_rels/document.xml.rels']);
    for (const address of contacts) expect(relationships).toContain('Target="' + address + '"');
    const xml = strFromU8(word['word/document.xml']);
    expect(xml).toContain('Project 42');
    expect(xml.match(/w:sz="6" w:space="3"/g)).toHaveLength(2);
    expect(xml).not.toContain('<w:bottom w:val="single" w:sz="4"');
    expect(
      await page.evaluate(async () => (await window.career!.load()).workspaces.resume.document),
    ).toBe(markdown);
  } finally {
    await app.close();
  }
});
