import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { dataDir, launch } from './o7-web-fixture';

test('English settings and independent thank-you output language survive a generation and revision', async () => {
  const requests: { messages: { content: string }[] }[] = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    requests.push(JSON.parse(raw));
    const document = requests.length === 1 ? 'Dear Alex,\n\nThank you for **the discussion** about *design*. See [our project](https://example.org/).\n\nSincerely,\n\nAlex' : 'Alex，感谢您今天的交流。';
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({choices: [{index: 0, finish_reason: 'stop', message: {
      role: 'assistant', content: JSON.stringify({document, rationale: 'Discussion'}),
    }}]}));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + (server.address() as {port: number}).port + '/v1';
  const { app, page } = await launch(dataDir());
  try {
    const button = (name: string) => page.getByRole('button', {name, exact: true});
    await button('中文 / English').click();
    await button('Settings').click();
    await button('Add provider').click();
    await expect(page.getByLabel('Provider protocol').locator('option')).toHaveCount(3);
    await page.getByLabel('Provider name', {exact: true}).fill('Local fixture');
    await page.getByLabel('Base URL', {exact: true}).fill(url);
    await page.getByLabel('API Key', {exact: true}).fill('fictional-key');
    await button('Save provider').click();
    await button('Add model').click();
    await page.getByLabel('Model ID', {exact: true}).fill('fixture');
    await page.getByLabel('Model display name', {exact: true}).fill('Local writer');
    await button('Tool calling').click();
    await expect(button('Tool calling')).toHaveAttribute('aria-pressed','true');
    await page.getByLabel('Force streaming').uncheck();
    await page.getByLabel('Group name').fill('Test group');
    await button('Save model').click();
    await expect(button('Edit model Local writer')).toBeVisible();
    await button('Done').click();
    await button('Thank-you letter').click();
    const model = page.getByLabel('Model for this page', {exact:true});
    await expect(model.locator('optgroup')).toHaveAttribute('label','Local fixture / Test group');
    await model.selectOption({label:'Local writer / Local fixture'});
    await page.getByLabel('Company', {exact:true}).fill('Fixture Company');
    await page.getByLabel('Interviewer or HR contact').fill('Alex');
    await page.getByLabel('Discussion point 1', {exact:true}).fill('Summer placement');
    await page.getByLabel('Output language', {exact:true}).selectOption('en');
    // Simulate reopening a Beta 12 draft with the former appended profile text.
    await expect.poll(()=>page.evaluate(async()=>(await window.career!.load()).workspaces.thanks.outputLanguage)).toBe('en');
    await page.evaluate(async()=>{
      const api = window.career!;
      const draft = (await api.load()).workspaces.thanks;
      await api.saveWorkspace('thanks', {...draft, evidenceText:'OLD_PROFILE_SENTINEL', prompt:draft.prompt+'\n\nOLD_PROFILE_SENTINEL'});
    });
    await page.reload();
    await button('中文 / English').click();
    await button('生成感谢信').click();
    await expect(page.getByRole('dialog')).toContainText('English');
    expect(requests).toHaveLength(0);
    await button('确认发送并生成').click();
    await expect(page.locator('.markdown-body:visible')).toContainText('Dear Alex');
    // Exercise the real IPC serialization with an isolated clipboard sink.
    await app.evaluate(({clipboard})=>{
      clipboard.write=async items=>{
        const html=await items[0].getType('text/html') as Blob;
        const plain=await items[0].getType('text/plain') as Blob;
        Reflect.set(globalThis,'mailCopy',{html:await html.text(),plain:await plain.text()});
      };
    });
    await button('复制正文').click();
    await expect.poll(()=>app.evaluate(()=>Reflect.get(globalThis,'mailCopy')?.plain)).toContain('the discussion');
    const copied=await app.evaluate(()=>Reflect.get(globalThis,'mailCopy'));
    expect(copied.plain).not.toContain('**');
    for(const marker of ['<strong>the discussion</strong>','<em>design</em>','href="https://example.org/"','line-height:1.5','text-indent:2em']) expect(copied.html).toContain(marker);
    expect((await page.evaluate(()=>window.career!.ai.getHistory('thanks'))).versions[0].suggestions).toBe('');
    expect(requests[0].messages[0].content).toContain('Write all generated prose in English');
    expect(requests[0].messages[1].content).toContain('Summer placement');
    expect(JSON.stringify(requests[0])).not.toContain('OLD_PROFILE_SENTINEL');
    await page.getByLabel('生成内容语言', {exact:true}).selectOption('zh');
    await button('中文 / English').click();
    await page.locator('#refinement').fill('Shorten the note.');
    await button('Revise document').click();
    await expect(page.getByRole('dialog')).toContainText('Output language · 中文');
    await button('Send and revise').click();
    await expect(page.locator('.markdown-body:visible')).toContainText('感谢您');
    expect(requests).toHaveLength(2);
    expect(requests[1].messages[0].content).toContain('以中文撰写');
    expect(requests[1].messages[1].content).toContain('Shorten the note.');
    expect(JSON.stringify(requests[1])).not.toContain('OLD_PROFILE_SENTINEL');
    const history = await page.evaluate(() => window.career!.ai.getHistory('thanks'));
    expect(history.versions.map(v => v.outputLanguage).sort()).toEqual(['en','zh']);
    await page.getByRole('region',{name:'感谢信设计成果管理'}).getByRole('button',{name:'View history'}).click();
    const versions=page.locator('.version-history');
    await versions.getByLabel('Version language').selectOption('en');
    await expect(versions.locator('.version-row')).toHaveCount(1);
    await versions.locator('.version-row button').click();
    await expect(versions.locator('.version-detail')).toContainText('Dear Alex');
    await versions.getByLabel('Version language').selectOption('zh');
    await expect(versions.locator('.version-detail')).toHaveCount(0);
    await versions.locator('.version-row button').click();
    await expect(versions.locator('.version-detail')).toContainText('感谢您');
    await page.getByRole('dialog').getByRole('button',{name:'Close dialog'}).click();
    await button('Clear Thank-you letter').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('Fixture Company');
    await button('Clear Thank-you letter').click();
    await button('Confirm clear page').click();
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('');
    await expect(page.locator('.markdown-body:visible')).not.toContainText('感谢您');
    expect((await page.evaluate(() => window.career!.ai.getHistory('thanks'))).versions).toHaveLength(2);
  } finally {
    await app.close();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
