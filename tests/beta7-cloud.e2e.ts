import {test,expect} from '@playwright/test';
import {dataDir,launch} from './o7-web-fixture';
test('export buttons open the official websites for manual upload',async()=>{
  const {app,page}=await launch(dataDir());
  try {
    await app.evaluate(({shell})=>{
      const opened:string[]=[];
      Object.assign(globalThis,{opened});
      shell.openExternal=async url=>{opened.push(url);};
      globalThis.fetch=async()=>{throw Error('Unexpected cloud upload');};
    });
    await page.getByRole('button',{name:'简历设计',exact:true}).click();
    await page.getByRole('button',{name:'Markdown 编辑'}).click();
    await page.getByLabel('正文草稿').fill('# Casey Example');
    await page.getByRole('button',{name:'简历美化/导出'}).click();
    await page.getByRole('button',{name:/Google Docs/}).click();
    await page.getByRole('button',{name:/Canva/}).click();
    expect(await app.evaluate(()=>Reflect.get(globalThis,'opened'))).toEqual(['https://docs.google.com/document/','https://www.canva.com/']);
    await expect(page.getByText('Client ID',{exact:true})).toHaveCount(0);
  } finally {await app.close();}
});
