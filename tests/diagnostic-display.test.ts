import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AiStore } from '../electron/ai-store';
import { AiService, publicAiDiagnostic } from '../electron/ai-service';
import { WorkspaceStore } from '../electron/workspace-store';
import { MatchStore } from '../electron/matching';
import { emptyCapabilities, emptyParameters } from '../shared/models';
import { createServer } from 'node:http';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiagnosticPanel } from '../src/DiagnosticPanel';

test('match stream structure survives public IPC serialization and separate diagnostic rendering', async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.end(
      'data: {"choices":[{"index":0,"delta":{"content":"PRIVATE-BODY"},"finish_reason":null}]}\n\ndata: [DONE]\n\n',
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('fixture');
  const path = join(mkdtempSync(join(tmpdir(), 'match-diagnostic-')), 'workspace.sqlite');
  const workspace = new WorkspaceStore(path);
  const store = new AiStore(path, { encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() });
  const matches = new MatchStore(new DatabaseSync(path));
  const service = new AiService(store, workspace, undefined, undefined, matches);
  try {
    const provider = store.registry.saveProvider({
      name: 'Fixture',
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:' + address.port,
      apiKey: 'FAKE-KEY',
    });
    const model = store.registry.saveModel({
      providerId: provider.id,
      name: 'Fixture',
      modelId: 'fixture',
      protocol: 'inherit',
      capabilities: emptyCapabilities(),
      parameterSupport: emptyParameters(),
      parameters: {},
    });
    store.registry.select('match', model.id, {}, store.registry.catalog().pages.match.revision);
    workspace.saveWorkspace('match', {
      ...workspace.readWorkspace('match'),
      prompt: 'Synthetic Python role',
      document: 'Synthetic Python projects',
    });
    const before = workspace.readWorkspace('match');
    await assert.rejects(service.match(service.prepareMatch()), (error) => {
      const reply = JSON.parse(
        JSON.stringify({ ok: false, diagnostic: publicAiDiagnostic(error) }),
      );
      assert.equal(reply.diagnostic.code, 'AI_STREAM_INCOMPLETE');
      assert.match(
        reply.diagnostic.message,
        /reason=MISSING_STOP; done=yes; tail=none; choice=yes; text=yes; frames=2/,
      );
      const html = renderToStaticMarkup(
        createElement(DiagnosticPanel, { diagnostic: reply.diagnostic }),
      );
      assert.match(html, /class="ai-structure-diagnostic"/);
      assert.match(html, /结构诊断/);
      assert.match(html, /Chat-2/);
      assert.doesNotMatch(html, /PRIVATE-BODY|FAKE-KEY/);
      return true;
    });
    assert.deepEqual(matches.list(), []);
    assert.deepEqual(workspace.readWorkspace('match'), before);
  } finally {
    service.cancelAll();
    matches.close();
    store.close();
    workspace.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('incomplete diagnostics without structure identify the current diagnostic renderer', () => {
  const html = renderToStaticMarkup(
    createElement(DiagnosticPanel, {
      diagnostic: {
        code: 'AI_STREAM_INCOMPLETE',
        message: '旧的完成状态提示',
        possibleCauses: [],
        solutions: [],
      },
    }),
  );
  assert.match(html, /未收到结构诊断信息/);
  assert.match(html, /Chat-2/);
});
