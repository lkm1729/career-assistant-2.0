import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { dataDir, launch } from './o7-web-fixture';

test('CV PNG export uses all actual A4 pages and preserves an existing destination', async ({}, info) => {
  const {app,page} = await launch(dataDir());
  const button = (name:string) => page.getByRole('button',{name,exact:true});
  try {
    await button('简历设计').click();
    await button('Markdown 编辑').click();
    for (const count of [2,100]) {
      const single = count === 2;
      const path = info.outputPath(single ? 'CV.png' : 'CV-pages.zip');
      const paragraphs = Array.from({length:count}, (_, index) => 'Project ' + index + ': compiled regional forecasts.');
      await page.getByLabel('正文草稿').fill('# Casey Example\n\n' + paragraphs.join('\n\n'));
      await button('简历美化/导出').click();
      await app.evaluate(({dialog},dest) => {dialog.showSaveDialog = async () => ({canceled:false,filePath:dest});},path);
      await button('保存 PNG').click();
      await expect(page.getByRole('dialog')).toContainText('已导出 PNG');
      const bytes = readFileSync(path);
      const images = single ? [bytes] : Object.values(unzipSync(bytes)).map(p=>Buffer.from(p));
      expect(single ? images.length === 1 : images.length > 1).toBe(true);
      await expect(page.getByLabel('A4 页数')).toContainText(images.length + ' 页');
      for (const image of images) {
        expect(image.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
        expect(image.readUInt32BE(16)).toBeGreaterThan(1100);
        expect(image.readUInt32BE(20)).toBeGreaterThan(1600);
      }
      await button('保存 PNG').click();
      await expect(page.getByRole('dialog')).toContainText('该文件名已存在');
      expect(readFileSync(path).equals(bytes)).toBe(true);
      await button('关闭对话框').click();
    }
  } finally {await app.close();}
});
