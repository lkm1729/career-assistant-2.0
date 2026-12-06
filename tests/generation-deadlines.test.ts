import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AiStore } from '../electron/ai-store';
import { AiService, publicAiDiagnostic } from '../electron/ai-service';
import { WorkspaceStore } from '../electron/workspace-store';
import { MaterialStore } from '../electron/material-store';
import { ScoreStore } from '../electron/scoring';
import { MatchStore } from '../electron/matching';
import { InterviewStore } from '../electron/interview-store';
import { emptyCapabilities, emptyParameters } from '../shared/models';
import { responsesFixture } from './responses-fixture';
import { nativeFixture } from './native-fixture';

for (const protocol of (['chat-completions', 'responses', 'gemini', 'anthropic'] as const).filter((p): boolean => p !== 'gemini')) {
  for (const page of ['resume', 'letter', 'score', 'match', 'interview'] as const) {
    test(`${page}/${protocol}: shared generation deadline, no partial save or retry`, async (t) => {
      const mock =
        protocol === 'anthropic'
          ? await nativeFixture(() => 'partial')
          : await responsesFixture(() => 'partial');
      mock.setMode('slow');
      const path = join(
        mkdtempSync(join(tmpdir(), 'all-generation-deadlines-')),
        'workspace.sqlite',
      );
      const workspace = new WorkspaceStore(path);
      const store = new AiStore(path, {
        encrypt: (s) => Buffer.from(s),
        decrypt: (b) => b.toString(),
      });
      const materials = new MaterialStore(path);
      const scores = new ScoreStore(path);
      const matches = new MatchStore(new DatabaseSync(path));
      const interviews = new InterviewStore(path);
      const service = new AiService(store, workspace, materials, scores, matches, interviews);
      const deadlines: number[] = [];
      const realTimeout = AbortSignal.timeout.bind(AbortSignal);
      t.mock.method(AbortSignal, 'timeout', (ms: number) => {
        deadlines.push(ms);
        return realTimeout(350);
      });
      try {
        const provider = store.registry.saveProvider({
          name: 'Local mock',
          protocol,
          baseUrl:
            typeof mock.baseUrl === 'string'
              ? mock.baseUrl
              : mock.baseUrl(protocol as 'anthropic'),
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
        store.registry.select(page, model.id, {}, store.registry.catalog().pages[page].revision);
        workspace.saveWorkspace(page, {
          ...workspace.readWorkspace(page),
          prompt: 'Target Python role',
          document: 'Python projects',
          resumeText: 'Candidate background',
        });
        const before = workspace.readWorkspace(page);
        const run = () =>
          page === 'score'
            ? service.score(service.prepareScore(false))
            : page === 'match'
              ? service.match(service.prepareMatch())
              : page === 'interview'
                ? service.interview(service.prepareInterview(false))
                : service.generate(
                    {
                      page,
                      runId: 'all-page-deadline-test',
                      revision: store.registry.credentials(page).connection.revision,
                      input: before,
                      operation: 'generate',
                    },
                    () => {},
                  );
        await assert.rejects(run(), (error) => {
          assert.equal(publicAiDiagnostic(error).code, 'AI_TIMEOUT');
          return true;
        });
        assert.deepEqual(deadlines, [protocol === 'anthropic' ? 1_800_000 : 600_000]);
        assert.equal(mock.requests.length, 1, 'no automatic retry');
        assert.deepEqual(workspace.readWorkspace(page), before);
        assert.deepEqual(scores.list(), []);
        assert.deepEqual(matches.list(), []);
        assert.deepEqual(interviews.list(), []);
        assert.equal(store.listVersions('resume').length, 0);
        assert.equal(store.listVersions('letter').length, 0);
        assert.equal(service.busy, false);
      } finally {
        service.cancelAll();
        t.mock.restoreAll();
        interviews.close();
        matches.close();
        scores.close();
        materials.close();
        store.close();
        workspace.close();
        await mock.close();
      }
    });
  }
}
