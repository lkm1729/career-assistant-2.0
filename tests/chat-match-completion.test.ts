import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AiStore } from '../electron/ai-store';
import { AiService, publicAiDiagnostic } from '../electron/ai-service';
import { WorkspaceStore } from '../electron/workspace-store';
import { MatchStore } from '../electron/matching';
import { emptyCapabilities, emptyParameters } from '../shared/models';
import type { MatchConfirmation } from '../shared/matching';

const validResult = {
  requirements: [
    {
      id: 'r1',
      requirement: 'Python',
      hard: true,
      status: 'met',
      jobEvidence: [{ sourceId: 'job', quote: 'Python' }],
      evidence: [{ sourceId: 'resume', quote: 'Python' }],
      note: 'Synthetic skill verified',
    },
  ],
  summary: 'Synthetic assessment',
  recommendation: 'apply',
  reasons: ['Python verified'],
  warnings: [],
};
const event = (content: string, finish_reason: string | null = null, delta = {}) =>
  'data: ' +
  JSON.stringify({ choices: [{ index: 0, delta: { content, ...delta }, finish_reason }] }) +
  '\n\n';
async function fixture(
  body: string,
  protocol: 'chat-completions' | 'responses' = 'chat-completions',
) {
  let requests = 0;
  const wireBodies: string[] = [];
  const server = createServer((_request, response) => {
    requests++;
    let raw = '';
    _request.on('data', (chunk) => (raw += chunk));
    _request.on('end', () => wireBodies.push(raw));
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('fixture');
  const path = join(mkdtempSync(join(tmpdir(), 'chat-match-compat-')), 'workspace.sqlite');
  const workspace = new WorkspaceStore(path);
  const store = new AiStore(path, { encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() });
  const matches = new MatchStore(new DatabaseSync(path));
  const service = new AiService(store, workspace, undefined, undefined, matches);
  const provider = store.registry.saveProvider({
    name: 'Fixture',
    protocol,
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
    prompt: 'Python role',
    document: 'Python projects',
  });
  return {
    service,
    wireBodies,
    matches,
    store,
    workspace,
    get requests() {
      return requests;
    },
    async close() {
      service.cancelAll();
      matches.close();
      store.close();
      workspace.close();
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    },
  };
}

test('2586-frame missing-stop shape is strict by default, but explicit one-run compatibility validates and saves once with a warning', async () => {
  const body =
    Array.from({ length: 2584 }, () => event('')).join('') +
    event(JSON.stringify(validResult)) +
    'data: [DONE]\n\n';
  const f = await fixture(body);
  try {
    const before = f.workspace.readWorkspace('match');
    await assert.rejects(f.service.match(f.service.prepareMatch()), (error) => {
      assert.equal(publicAiDiagnostic(error).code, 'AI_STREAM_INCOMPLETE');
      assert.match(
        publicAiDiagnostic(error).message,
        /reason=MISSING_STOP; done=yes; tail=none; choice=yes; text=yes; frames=2586/,
      );
      return true;
    });
    assert.deepEqual(f.matches.list(), []);
    assert.deepEqual(f.workspace.readWorkspace('match'), before);
    const confirmation = {
      ...f.service.prepareMatch(),
      allowChatDoneWithoutStop: true,
    } as MatchConfirmation;
    const result = await f.service.match(confirmation);
    assert.equal(result.requirements[0].status, 'met');
    assert.match(result.warnings.join(' '), /兼容完成.*完成原因/);
    assert.doesNotMatch(result.warnings.join(' '), /FAKE-KEY/);
    assert.equal(f.matches.list().length, 1);
    assert.match(f.matches.list()[0].warnings.join(' '), /兼容完成/);
    assert.equal(f.matches.list()[0].connection.protocol, 'chat-completions');
    assert.doesNotMatch(
      f.wireBodies.join(' '),
      /allowChatDoneWithoutStop|chatAllowDoneWithoutStop|onChatDoneWithoutStop/,
    );
    assert.equal(
      f.requests,
      2,
      'one request for each explicitly confirmed run, no automatic retry',
    );
    await assert.rejects(f.service.match(f.service.prepareMatch()), /缺少正常完成标记/);
    assert.equal(f.matches.list().length, 1, 'compatibility is not inherited by the next run');
  } finally {
    await f.close();
  }
});

for (const [name, body, code] of [
  [
    'JSON with dangling afterword',
    event(JSON.stringify(validResult) + '\nunfinished afterword') + 'data: [DONE]\n\n',
    'AI_MATCH_JSON',
  ],
  ['no DONE', event(JSON.stringify(validResult)), 'AI_STREAM_INCOMPLETE'],
  [
    'function call',
    event(JSON.stringify(validResult), null, {
      function_call: { name: 'PRIVATE-ID', arguments: '{}' },
    }) + 'data: [DONE]\n\n',
    'AI_UNSUPPORTED_COMPLETION',
  ],
  ['length', event(JSON.stringify(validResult), 'length') + 'data: [DONE]\n\n', 'AI_OUTPUT_LIMIT'],
  [
    'tool calls',
    event(JSON.stringify(validResult), null, {
      tool_calls: [{ id: 'PRIVATE-ID', function: { name: 'tool', arguments: '{}' } }],
    }) + 'data: [DONE]\n\n',
    'AI_UNSUPPORTED_COMPLETION',
  ],
  [
    'refusal',
    event(JSON.stringify(validResult), null, { refusal: 'PRIVATE-REFUSAL' }) + 'data: [DONE]\n\n',
    null,
  ],
  ['dangling frame', event(JSON.stringify(validResult)) + 'data: {', 'AI_STREAM_INCOMPLETE'],
  ['invalid JSON', event('{"requirements":[') + 'data: [DONE]\n\n', 'AI_MATCH_JSON'],
  [
    'fabricated quote',
    event(
      JSON.stringify({
        ...validResult,
        requirements: [
          { ...validResult.requirements[0], evidence: [{ sourceId: 'resume', quote: 'Java' }] },
        ],
      }),
    ) + 'data: [DONE]\n\n',
    'AI_MATCH_QUOTE',
  ],
  ['empty content', event('') + 'data: [DONE]\n\n', 'AI_EMPTY_OUTPUT'],
] as const) {
  test(
    'explicit missing-stop compatibility still rejects ' +
      name +
      ' without history changes or retry',
    async () => {
      const f = await fixture(body);
      try {
        const before = f.workspace.readWorkspace('match');
        await assert.rejects(
          f.service.match({
            ...f.service.prepareMatch(),
            allowChatDoneWithoutStop: true,
          } as MatchConfirmation),
          (error) => {
            if (code) assert.equal(publicAiDiagnostic(error).code, code);
            assert.doesNotMatch(
              JSON.stringify(publicAiDiagnostic(error)),
              /PRIVATE-ID|PRIVATE-REFUSAL|FAKE-KEY/,
            );
            return true;
          },
        );
        assert.deepEqual(f.matches.list(), []);
        assert.deepEqual(f.workspace.readWorkspace('match'), before);
        assert.equal(f.requests, 1);
      } finally {
        await f.close();
      }
    },
  );
}

for (const protocol of ['chat-completions', 'responses'] as const) {
  test(
    'invalid or non-Chat compatibility consent is rejected before network: ' + protocol,
    async () => {
      const f = await fixture(event(JSON.stringify(validResult)) + 'data: [DONE]\n\n', protocol);
      try {
        const request = f.service.prepareMatch();
        const bad = protocol === 'chat-completions' ? 'yes' : true;
        await assert.rejects(
          f.service.match({ ...request, allowChatDoneWithoutStop: bad } as MatchConfirmation),
          /兼容选项/,
        );
        assert.equal(f.requests, 0);
        assert.deepEqual(f.matches.list(), []);
      } finally {
        await f.close();
      }
    },
  );
}

test('explicit stop does not generate a compatibility warning even if one-run option is enabled', async () => {
  const f = await fixture(event(JSON.stringify(validResult), 'stop') + 'data: [DONE]\n\n');
  try {
    const result = await f.service.match({
      ...f.service.prepareMatch(),
      allowChatDoneWithoutStop: true,
    });
    assert.doesNotMatch(result.warnings.join(' '), /兼容完成/);
    assert.equal(f.requests, 1);
  } finally {
    await f.close();
  }
});

test('unframed final DONE remains supported only with one-run consent and full validated content', async () => {
  const f = await fixture(event(JSON.stringify(validResult)) + 'data: [DONE]');
  try {
    const result = await f.service.match({
      ...f.service.prepareMatch(),
      allowChatDoneWithoutStop: true,
    });
    assert.match(result.warnings.join(' '), /兼容完成/);
    assert.equal(f.requests, 1);
  } finally {
    await f.close();
  }
});

test('compatibility consent is visible outside connection details and saved warning is rendered in result summary', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { MatchConfirmation: MatchConfirm } = await import('../src/MatchPanel');
  const { MatchSummary } = await import('../src/MatchSummary');
  const f = await fixture(event(JSON.stringify(validResult)) + 'data: [DONE]\n\n');
  try {
    const confirmation = f.service.prepareMatch();
    const state = {
      confirmation,
      setConfirmation: () => {},
      run: async () => {},
    } as unknown as import('../src/useMatch').MatchState;
    const html = renderToStaticMarkup(createElement(MatchConfirm, { match: state }));
    assert.match(
      html,
      /<details class="confirmation-details advanced-match-options"><summary>高级选项<\/summary>/,
    );
    const enabledHtml = renderToStaticMarkup(
      createElement(MatchConfirm, {
        match: { ...state, confirmation: { ...confirmation, allowChatDoneWithoutStop: true } },
      }),
    );
    assert.match(enabledHtml, /checked=""/);
    const responsesHtml = renderToStaticMarkup(
      createElement(MatchConfirm, {
        match: {
          ...state,
          confirmation: {
            ...confirmation,
            connection: { ...confirmation.connection, protocol: 'responses' },
          },
        },
      }),
    );
    assert.doesNotMatch(responsesHtml, /advanced-match-options|仅本次兼容缺失 stop/);
    assert.match(html, /仅本次兼容缺失 stop 的 Chat 响应/);
    assert.match(html, /默认关闭/);
    assert.doesNotMatch(html, /checked=""/);
    const result = await f.service.match({ ...confirmation, allowChatDoneWithoutStop: true });
    const summary = renderToStaticMarkup(createElement(MatchSummary, { record: result }));
    assert.match(summary, /兼容完成/);
  } finally {
    await f.close();
  }
});
