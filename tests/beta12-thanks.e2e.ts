import {test,expect} from '@playwright/test';
import {dataDir,launch} from './o7-web-fixture';
test('thank-you contact details and writing choices retain values with the themed controls',async()=>{
  const {app,page}=await launch(dataDir());
  try{
    await page.evaluate(async()=>{
      const api=window.career!;
      await api.savePreferences({...((await api.load()).preferences),activeTab:'thanks',profileOpen:undefined});
    });
    await page.reload();
    const fields=page.locator('.thanks-fields');
    await expect(page.getByRole('button',{name:'引用个人履历'})).toHaveCount(0);
    await expect(page.getByRole('button',{name:/预览 A4|导出草稿/})).toHaveCount(0);
    await expect(page.getByText('排版与美化建议',{exact:true})).toHaveCount(0);
    await expect(fields.locator('.design-fields .themed-field')).toHaveCount(5);
    await fields.getByLabel('公司名称').fill('Example HK');
    await fields.getByLabel('HR／面试官姓名').fill('Ms Lee');
    await fields.getByLabel('篇幅').selectOption('详细');
    await fields.getByLabel('信件格式').selectOption('齐整');
    await fields.getByLabel('文风').selectOption('学术');
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.load()).workspaces.thanks.thankYou?.style)).toBe('学术');
    await page.reload();
    await expect(fields.getByLabel('公司名称')).toHaveValue('Example HK');
    await expect(fields.getByLabel('HR／面试官姓名')).toHaveValue('Ms Lee');
    await expect(fields.getByLabel('篇幅')).toHaveValue('详细');
    await expect(fields.getByLabel('信件格式')).toHaveValue('齐整');
    await expect(fields.getByLabel('文风')).toHaveValue('学术');
  } finally {await app.close();}
});
