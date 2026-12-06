import { test, expect } from '@playwright/test';
import { dataDir, launch } from './o7-web-fixture';
import { measure, activate } from './o6-performance-fixture';

test('registry shows one group heading above separate model names and IDs', async () => {
  const { page, app } = await launch(dataDir());
  try {
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false));
    await page.evaluate(async () => {
      const registry = window.career!.ai.registry;
      const provider = await registry.saveProvider({ name: 'Fixture', baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'fake-local', protocol: 'chat-completions' });
      if (!provider.ok) throw Error('fixture provider');
      for (let i = 0; i < 25; i++) {
        const model = await registry.saveModel({providerId: provider.catalog.providers[0].id,
          modelId: i ? 'gemini-' + i : 'gemini-4-hydrogen', name: i ? 'Gemini ' + i : 'Gemini 4 Hydrogen',
          protocol:'inherit', capabilities:{images:'unknown', files:'unknown', structuredOutput:'unknown'},
          parameters:{},parameterSupport:{temperature:false,maxCompletionTokens:false,reasoningEffort:false}});
        if (!model.ok) throw Error('fixture model');
      }
    });
    await page.reload();
    const samples = [];
    for(let i=0;i<3;i++){
      samples.push(await measure(page, 'open settings', async () => {
        await activate(page.getByRole('button',{name:'软件设置',exact:true}));
        await page.locator('.model-card').first().waitFor();
      }));
      if(i<2) await activate(page.getByRole('button',{name:'完成',exact:true}));
    }
    const name = page.getByText('Gemini 4 Hydrogen', {exact:true}).last();
    const card = page.locator('.model-card').filter({has:name});
    console.log('Settings samples (ms, DOM nodes)', samples.map(s=>[Math.round(s.elapsed),s.nodes]));
    console.log('Model card text', await card.locator('.model-card-heading').innerText());
    await expect(page.getByRole('heading',{name:'Gemini',exact:true})).toHaveCount(1);
    await expect(card.locator('code')).toHaveText('gemini-4-hydrogen');
    const title = await card.locator('strong').first().boundingBox();
    const id = await card.locator('code').boundingBox();
    expect(id!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
  } finally { await app.close(); }
});
