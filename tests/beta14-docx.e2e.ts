import {test,expect} from '@playwright/test';
import {docxFixture} from './material-fixtures';
import {launch,dataDir} from './o7-web-fixture';

test('uploaded DOCX previews mount just the selected page',async()=>{
  const {app,page}=await launch(dataDir());
  try {
    await page.evaluate(async bytes=>{
      const api=window.career!;
      const stage=await api.materials.stageFiles('resume',[{name:'sample.docx',bytes:Uint8Array.from(bytes)}]);
      if(!stage.ok || !stage.draft)throw Error('Unable to stage sample');
      const result=await api.materials.importPickedFiles('resume',stage.draft.id,[{id:stage.draft.files[0].id,purpose:'resume'}]);
      if(!result.ok)throw Error(result.diagnostic.message);
    },Array.from(docxFixture()));
    await page.reload();
    await page.getByRole('button',{name:'简历设计',exact:true}).click();
    const card=page.locator('.cv-tile').filter({hasText:'sample.docx'});
    for(const reopen of [false,true]) {
      await card.getByRole('button',{name:'预览'}).click();
      const dialog=page.getByRole('dialog');
      await expect(dialog.locator('img')).toHaveCount(1);
      await expect(dialog).toContainText('Career resume DOCX original');
      await expect(dialog).not.toContainText('Second page evidence');
      if(!reopen) {
        await dialog.getByRole('button',{name:'下一页'}).click();
        await expect(dialog.locator('img')).toHaveCount(1);
        await expect(dialog).toContainText('Second page evidence');
      }
      await dialog.getByRole('button',{name:'关闭对话框'}).click();
    }
  }finally{await app.close();}
});
