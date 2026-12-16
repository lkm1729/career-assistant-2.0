import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { initialProfile } from '../shared/candidate-profile';
import { dataDir, launch } from './o7-web-fixture';

const image =
  'data:image/jpeg;base64,' +
  readFileSync(new URL('./fixtures/profile-export.jpg', import.meta.url)).toString('base64');

test('profile page exports CSV and XLSX through the native save dialog', async () => {
  const directory = dataDir();
  const { app, page } = await launch(directory);

  try {
    await page.evaluate(
      async (profile) => window.career!.profile.save(profile),
      {
        ...initialProfile,
        identity: 'Legacy profile export text',
        details: {
          allowUse: true,
          basic: { 中文姓名: 'Export fixture' },
          lists: {
            个人项目: [{ id: 'project', values: { 项目名称: 'Profile project', 项目图片: image } }],
          },
        },
        websites: [
          {
            url: 'https://example.test/profile',
            title: 'Profile website',
            text: 'Website snapshot content',
            capturedAt: '2026-12-16T00:00:00.000Z',
            image,
          },
        ],
      },
    );
    await page.reload();
    await page.getByRole('navigation').getByRole('button', { name: '个人履历', exact: true }).click();
    await expect(page.getByRole('button', { name: '导出完整履历 CSV', exact: true })).toBeVisible();

    const csvPath = join(directory, 'profile.csv');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async (_window, options) => {
        Reflect.set(globalThis, 'profileExportDialogOptions', options);
        return { canceled: false, filePath };
      }) as typeof dialog.showSaveDialog;
    }, csvPath);
    await page.getByRole('button', { name: '导出完整履历 CSV', exact: true }).click();
    await expect(page.locator('.profile-page [role="status"]')).toContainText('已导出个人履历 CSV。');

    const csv = readFileSync(csvPath, 'utf8');
    assert.ok(csv.startsWith('\ufeff'));
    assert.ok(csv.includes('Export fixture'));
    assert.ok(csv.includes('Legacy profile export text'));
    assert.ok(csv.includes('请导出 XLSX 查看内嵌图片'));

    const options = await app.evaluate(() =>
      Reflect.get(globalThis, 'profileExportDialogOptions') as Electron.SaveDialogOptions,
    );
    expect(options.defaultPath).toBe('个人履历.csv');
    expect(options.filters?.[0].extensions).toEqual(['csv']);

    const xlsxPath = join(directory, 'profile.xlsx');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async (_window, options) => {
        Reflect.set(globalThis, 'profileExportDialogOptions', options);
        return { canceled: false, filePath };
      }) as typeof dialog.showSaveDialog;
    }, xlsxPath);
    await page.getByRole('button', { name: '导出完整履历 Excel', exact: true }).click();
    await expect(page.locator('.profile-page [role="status"]')).toContainText('已导出个人履历 XLSX。');

    const workbook = unzipSync(readFileSync(xlsxPath));
    const workbookXml = strFromU8(workbook['xl/workbook.xml']);
    const worksheet = strFromU8(workbook['xl/worksheets/sheet1.xml']);
    assert.ok(workbookXml.includes('旧版履历'));
    assert.ok(workbookXml.includes('图片与网页截图'));
    assert.match(worksheet, /<sheetView\b[^>]*workbookViewId="0"/);
    assert.equal(Object.keys(workbook).filter((path) => path.startsWith('xl/media/')).length, 2);
    const xlsxOptions = await app.evaluate(() =>
      Reflect.get(globalThis, 'profileExportDialogOptions') as Electron.SaveDialogOptions,
    );
    expect(xlsxOptions.defaultPath).toBe('个人履历.xlsx');
    expect(xlsxOptions.filters?.[0].extensions).toEqual(['xlsx']);
  } finally {
    await app.close();
  }
});
