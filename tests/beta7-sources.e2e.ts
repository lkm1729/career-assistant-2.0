import { test, expect } from '@playwright/test';
import { dataDir, launch } from './o7-web-fixture';
import { pdfFixture } from './material-fixtures';
import { createServer } from 'node:http';

test('a ten-page PDF reaches the source reader as ten pages and the helper receives only reviewed sources', async () => {
  const payloads: string[] = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    payloads.push(body);
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: body.includes('You may instead delegate')
                ? '{"delegate":"read_sources"}'
                : 'Reviewed ten pages.',
            },
          },
        ],
      }),
    );
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { app, page } = await launch(dataDir());
  try {
    await page.evaluate(
      async ({ url, bytes }) => {
        const api = window.career!;
        const p = await api.ai.registry.saveProvider({
          name: 'Reader fixture',
          baseUrl: url,
          protocol: 'chat-completions',
          apiKey: 'FIXTURE',
        });
        if (!p.ok) throw Error('provider');
        const m = await api.ai.registry.saveModel({
          name: 'Review helper',
          modelId: 'fixture',
          providerId: p.catalog.providers[0].id,
          protocol: 'inherit',
          forceStream: false,
          capabilities: {
            images: 'supported',
            structuredOutput: 'unknown',
            files: 'unknown',
            tools: 'unknown',
          },
          parameterSupport: {
            temperature: false,
            reasoningEffort: false,
            maxCompletionTokens: false,
          },
          parameters: {},
        });
        if (!m.ok) throw Error('model');
        await api.ai.registry.selectModel(
          'match',
          m.catalog.models[0].id,
          {},
          m.catalog.pages.match.revision,
        );
        await api.savePreferences({
          ...(await api.load()).preferences,
          helperModelId: m.catalog.models[0].id,
        });
        const staged = await api.materials.stageFiles('match', [
          { name: 'ten-pages.pdf', bytes: Uint8Array.from(bytes) },
        ]);
        if (!staged.ok || !staged.draft) throw Error('stage');
        const f = await api.materials.importPickedFiles('match', staged.draft.id, [
          { id: staged.draft.files[0].id, purpose: 'resume' },
        ]);
        if (!f.ok) throw Error(f.diagnostic.message);
        await api.materials.select('match', f.items[0].id, f.items[0].revision, true);
      },
      {
        url: 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/v1',
        bytes: Array.from(pdfFixture(10)),
      },
    );
    await page.reload();
    await expect(page.getByRole('button', {name:'网页链接读取'})).toHaveCount(0);
    const card = page.locator('.cv-tile').filter({hasText:'ten-pages.pdf'});
    await expect(card.getByRole('img',{name:/简历并没有被读取/})).toBeVisible();
    await card.getByRole('button',{name:'预览'}).click();
    const preview = page.getByRole('dialog');
    await expect(preview.getByRole('img')).toBeVisible();
    await expect(preview).toContainText('1 / 10');
    await expect(preview).not.toContainText('CAREER RESUME PAGE 10');
    for (let current = 1; current < 10; current++) {
      await preview.getByRole('button', { name: '下一页' }).click();
    }
    await expect(preview).toContainText('CAREER RESUME PAGE 10');
    await expect(preview.getByRole('img')).toHaveCount(1);
    await preview.getByRole('button', { name: '关闭对话框' }).click();
    const inspect = (role:'helper'|'auto') => page.evaluate(async role=>{
      const api=window.career!;
      const catalog=await api.ai.registry.catalog();
      const p=catalog.providers[0],m=catalog.models[0];
      const helper=['provider-protocol-v1',p.revision,m.revision,''].join(':');
      const main=['provider-protocol-v1',p.revision,m.revision,catalog.pages.match.revision].join(':');
      const manifest=await api.materials.manifest('match',false);
      return api.materials.inspect('match',role,role==='auto'?main:helper,manifest.revision,false,'en',role==='auto'?helper:undefined);
    },role);
    expect(payloads).toHaveLength(0);
    expect((await inspect('helper')).text).toBe('Reviewed ten pages.');
    expect(payloads[0]).toContain('CAREER RESUME PAGE 9');
    expect(payloads[0]).toContain('CAREER RESUME PAGE 10');
    expect(payloads[0]).not.toContain('image_url');
    expect((await inspect('auto')).models).toHaveLength(2);
    expect(payloads).toHaveLength(3);
    await page.reload();
    await expect(card.getByRole('img',{name:'简历成功被读取'})).toBeVisible();
  } finally {
    await app.close();
    server.closeAllConnections();
    server.close();
  }
});
