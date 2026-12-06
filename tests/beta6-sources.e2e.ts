import { test, expect } from '@playwright/test';
import { dataDir, launch, offlineWeb } from './o7-web-fixture';
test('reference URL and structured postings are copied with tags and independent generation selection', async () => {
  const { app, page } = await launch(dataDir());
  try {
    await offlineWeb(app);
    await app.evaluate(({app}) => {
      app.on('session-created', s => s.protocol.handle('https', () => new Response(
        '<main><h1>Company overview</h1><p>Example products and clients</p></main>',
        {headers:{'content-type':'text/html'}})));
    });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('简历设计').click();
    await button('粘贴或编辑正文').click();
    await page.getByLabel('职位名称', { exact: true }).fill('Analyst');
    await page.getByLabel('公司名称', { exact: true }).fill('Example');
    await page.getByLabel('职位性质', { exact: true }).selectOption('兼职');
    await page.getByLabel('资料标签', { exact: true }).fill('Autumn');
    await page.getByLabel('职缺原文', { exact: true }).fill('Review the fictional intake reports.');
    await button('保存职缺内容').click();
    await button('复制到其他工作台').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('求职信设计', { exact: true }).check();
    await dialog.getByLabel('面试工作台', { exact: true }).check();
    await dialog.getByRole('button', { name: '确认复制' }).click();
    await expect(dialog).toHaveCount(0);
    await button('求职信设计').click();
    await expect(button('载入填写表格')).toHaveCount(0);
    await expect(page.getByLabel('职位名称', {exact:true})).toHaveValue('Analyst');
    await expect(page.getByLabel('职缺原文', {exact:true})).toHaveValue('Review the fictional intake reports.');
    await expect(page.getByLabel('本次生成引用')).toBeChecked();
    await page.locator('.source-item summary').first().click();
    await expect(page.locator('.source-item pre')).toContainText('Review the fictional intake reports.');
    await page.getByRole('button', { name: /^职缺参考资料 ·/ }).click();
    await page.getByLabel('参考网页链接').fill('https://portfolio.example.com/background');
    await button('读取参考网页').click();
    await expect(page.getByLabel('参考资料正文')).toHaveValue(/Fictional TypeScript/);
    await page.getByLabel('资料标签', { exact: true }).fill('Business');
    await button('保存职缺参考资料').click();
    await page.getByLabel('本次生成引用').check();
    const manifest = await page.evaluate(() => window.career!.materials.manifest('letter', false));
    expect(manifest.items.map((i) => i.jobSource?.tag)).toEqual(['Autumn', 'Business']);
    expect(manifest.items[1].name).toContain('职缺参考资料');
    expect(
      (await page.evaluate(() => window.career!.materials.manifest('interview', false))).items,
    ).toHaveLength(1);
    await button('保存网页首屏截图').click();
    const card = page.locator('.source-item').filter({hasText:'Company overview'});
    await expect(card).toBeVisible();
    await expect(card.locator('img')).toHaveCount(0);
    await card.locator('summary').first().click();
    await expect(card.getByRole('img')).toBeVisible();
    await expect(card.locator('pre')).toContainText('Example products and clients');
    await expect(card.getByLabel('资料标签')).toHaveValue('Business');
    await card.getByRole('button',{name:'移除'}).click();
    await page.getByRole('dialog').getByRole('button',{name:'确认移除'}).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('.source-item')).toHaveCount(1);
    await page.getByRole('button',{name:/^职缺内容 ·/}).click();
    await button('删除当前职缺').click();
    await page.getByRole('dialog').getByRole('button',{name:'确认移除'}).click();
    await expect(button('删除当前职缺')).toHaveCount(0);
    const remaining = await page.evaluate(async()=>Promise.all(['letter','interview'].map(p=>window.career!.materials.list(p as 'letter'|'interview'))));
    expect(remaining[0].some(i=>i.jobSource?.group==='reference')).toBe(true);
    expect(remaining[1].some(i=>i.jobSource?.group==='posting')).toBe(true);
  } finally {
    await app.close();
  }
});
