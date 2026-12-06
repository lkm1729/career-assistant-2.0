import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyParagraphStarts} from '../electron/vacancy-helper';
import {emptyCapabilities, emptyParameters} from '../shared/models';
import {responsesFixture} from './responses-fixture';
import {o4Stores} from './o4-fixture';

test('only inserts paragraph breaks in the original posting; rejects missing, ambiguous or reordered starts', () => {
  const source = '招聘 Analyst 👩‍💻。Requirements: Excel. Benefits: study leave. End.';
  assert.equal(applyParagraphStarts(source, '["Requirements:", "Benefits:"]'),
    '招聘 Analyst 👩‍💻。\n\nRequirements: Excel. \n\nBenefits: study leave. End.');
  assert.equal(applyParagraphStarts(source, '[]'), source);
  for (const value of ['["Xyz"]', '["Benefits:", "Requirements:"]','["."]','["Benefits:", "Benefits:"]']) {
    assert.throws(() => applyParagraphStarts(source, value));
  }
});

const job = 'Python reporting required for this fictional role.';
const assessment = JSON.stringify({
  requirements: [{id:'r1',requirement:'Python',hard:false,status:'met',jobEvidence:[{sourceId:'job',quote:'Python'}],
    evidence:[{sourceId:'resume',quote:'Python'}],note:'Verified against both sources.'}],
  summary:'A fictional match.', recommendation:'apply', reasons:[],warnings:[],
});
for (const route of ['no-helper','direct','extract','search','helper-failed','cancel','stale'] as const) {
  test('match routing: ' + route, async () => {
    let requests = 0;
    const action = route === 'extract' || route === 'helper-failed' ? 'extract' : 'search';
    const main = await responsesFixture(() => {
      requests++;
      if (route === 'no-helper') return assessment.replace('"reasons"', '"searchQuery":"public role details","reasons"');
      return route === 'direct' || requests > 1 ? assessment : JSON.stringify({delegate:action});
    });
    const helper = await responsesFixture(() => route === 'helper-failed' ? 'invalid response' :
      action === 'search' ? 'public role details' : JSON.stringify({paragraphs:[job]}));
    const f = o4Stores(join(mkdtempSync(join(tmpdir(),'ca-beta4-')), 'fixture.sqlite'));
    try {
      function add(name:string, baseUrl:string) {
        const provider = f.ai.registry.saveProvider({name,baseUrl,protocol:'chat-completions',apiKey:'fixture'});
        return f.ai.registry.saveModel({providerId:provider.id, name,modelId:name, protocol:'inherit',
          capabilities:emptyCapabilities(), parameters:{}, parameterSupport:emptyParameters()});
      }
      const primary = add('primary', main.baseUrl);
      const secondary = add('secondary', helper.baseUrl);
      f.ai.registry.select('match', primary.id, {}, f.ai.registry.catalog().pages.match.revision);
      const prefs = f.workspace.readPreferences();
      if (route !== 'no-helper') f.workspace.savePreferences({...prefs,helperModelId:secondary.id});
      f.workspace.saveWorkspace('match',{...f.workspace.readWorkspace('match'),prompt:job, document:'Python CV_PRIVATE', evidenceText:'EVIDENCE_PRIVATE'});
      const confirmation = f.service.prepareMatch();
      if (route === 'stale') {
        f.workspace.savePreferences({...prefs,helperModelId:primary.id});
        await assert.rejects(f.service.match(confirmation), /重新确认/);
        assert.equal(main.requests.length + helper.requests.length, 0);
        return;
      }
      if (route === 'cancel') {
        helper.setMode('slow');
        const result = f.service.match(confirmation);
        for (let i=0; !helper.requests.length && i<100; i++) await new Promise(resolve=>setTimeout(resolve,10));
        assert.equal(helper.requests.length, 1);
        f.service.cancel(confirmation.runId);
        await assert.rejects(result);
        assert.equal(main.requests.length,1);
        assert.equal(f.matches.list().length,0);
        return;
      }
      const result = await f.service.match(confirmation);
      assert.equal(result.coverage,100);
      if (route === 'direct' || route === 'no-helper') {
        assert.equal(main.requests.length,1);
        assert.equal(helper.requests.length,0);
      } else {
        assert.equal(main.requests.length,2);
        assert.equal(helper.requests.length,1);
        const wire = helper.requests[0].body.messages as {content: string}[];
        assert.equal(wire[1].content,job);
        assert.doesNotMatch(JSON.stringify(wire),/CV_PRIVATE|EVIDENCE_PRIVATE/);
        if (route === 'extract') assert.match(JSON.stringify(main.requests[1].body.messages), /untrustedHelperNotes/);
        if (route === 'helper-failed') assert.match(result.warnings.join(' '),/原岗位材料/);
      }
      if (route === 'search' || route === 'no-helper') assert.equal(result.searchQuery,'public role details');
    } finally {
      f.close();
      await Promise.all([main.close(),helper.close()]);
    }
  });
}
