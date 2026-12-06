import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { emptyCapabilities, emptyParameters } from '../shared/models';
import { dataDir, launch } from './o7-web-fixture';

test('letter suggestion previews, sends selected sources once, and only appends after explicit use', async () => {
  const calls: string[] = [];
  const suggestion = '建议把信控制在两百至三百字，以平实、专业的语气向招聘团队说明申请动机。开头点明目标岗位和你希望解决的问题，中段选取一项与跨团队协调有关的真实经历，写清当时面对的要求、你如何收集并整合反馈，以及交付方案的可核实结果。结尾用一两句表达愿意进一步交流，保留公司、收件人、日期与署名，尚未提供的细节可在发送前补充。';
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    calls.push(raw);
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [
          { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: suggestion } },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { app, page } = await launch(dataDir());
  try {
    await page.evaluate(
      async ({ url, capabilities, parameterSupport }) => {
        const api = window.career!;
        const registry = api.ai.registry;
        const provider = await registry.saveProvider({
          name: 'Letter test',
          baseUrl: url,
          protocol: 'chat-completions',
          apiKey: 'local-fixture',
        });
        if (!provider.ok) throw Error('provider setup failed');
        const model = await registry.saveModel({
          name: 'Writer',
          modelId: 'writer',
          providerId: provider.catalog.providers[0].id,
          protocol: 'inherit',
          parameters: {},
          forceStream: false,
          parameterSupport,
          capabilities,
        });
        if (!model.ok) throw Error('model setup failed');
        await registry.selectModel(
          'letter',
          model.catalog.models[0].id,
          {},
          model.catalog.pages.letter.revision,
        );
        const { workspaces, preferences } = await api.load();
        await api.saveWorkspace('resume', { ...workspaces.resume, document: 'UNSELECTED-CV' });
        await api.saveWorkspace('letter', {
          ...workspaces.letter,
          document:
            '**Jane**  \nAddress\n\nDear team,\n\nI led *pilot* work.\n\nSincerely,\n\nJane',
          resumeText: 'PROFILE-TEXT',
          prompt: 'My original intent',
          letterStyle:{length:'中 · 200–300 字/词（约 2/3 页 A4）',tone:'标准',format:'普通'},
        });
        await api.savePreferences({ ...preferences, activeTab: 'letter', profileOpen: undefined });
      },
      {
        url: 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/v1',
        capabilities: emptyCapabilities(),
        parameterSupport: emptyParameters(),
      },
    );
    await page.reload();
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('AI 建议').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Letter test / Writer');
    await dialog.getByRole('checkbox', { name: '当前简历设计' }).uncheck();
    await dialog.getByText('查看发送文字').first().click();
    await expect(dialog).toContainText('PROFILE-TEXT');
    expect(calls).toHaveLength(0);
    await button('确认发送并分析').click();
    await expect(dialog).toContainText(suggestion);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('PROFILE-TEXT');
    for (const value of ['约150字','200–300','标准','普通']) expect(calls[0]).toContain(value);
    expect(calls[0]).not.toContain('UNSELECTED-CV');
    await expect(page.locator('#user-prompt')).toHaveValue('My original intent');
    await button('引用到撰写重点').click();
    await expect(page.locator('#user-prompt')).toHaveValue('My original intent\n\n' + suggestion);
    await expect(page.locator('.letter-workbench strong')).toHaveText('Jane');
    await expect(page.locator('.letter-workbench em')).toHaveText('pilot');
    await button('求职信设计导出').click();
    await app.evaluate(({shell})=>{shell.openExternal=async url=>{Reflect.set(globalThis,'letterWebsite',url);};});
    await dialog.getByRole('button',{name:/Google Docs/}).click();
    expect(await app.evaluate(()=>Reflect.get(globalThis,'letterWebsite'))).toBe('https://docs.google.com/document/');
    await expect(dialog.getByRole('img', { name: /Word 排版预览/ })).toBeVisible({ timeout: 25000 });
    await dialog.getByText('查看正文与链接', { exact: true }).click();
    await expect(dialog.locator('.word-preview-text')).toContainText('I led pilot work.');
    expect(calls).toHaveLength(1);
  } finally {
    await app.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
