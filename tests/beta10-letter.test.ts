import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { letterBlocks } from '../src/letter-markdown';
import { htmlForPrint } from '../shared/print-document';
import { makeWord } from '../electron/word-document';
import { letterOptions, letterDirections, readLetterStyle } from '../shared/letter-style';
import { letterFocusSources, focusMessages } from '../shared/letter-focus';
import { emptyWorkspace } from '../shared/contracts';
import { initialProfile } from '../shared/candidate-profile';
import type { MatchRecord } from '../shared/matching';
import type { Material } from '../shared/materials';

test('cover letter keeps the Markdown runs, paragraph indents and list numbering through export', () => {
  const blocks = letterBlocks(
    '**Casey**  \nHong Kong\n\n**Company** Ltd\n\nDear Hiring Team,\n\nI led *two* projects as **Analyst**.\n\n3. First\n4. Second\n\nSincerely,\n\nCasey\n\n[Portfolio](https://example.org/)',
  );
  const html = htmlForPrint(blocks);
  assert.match(html, /<strong>Casey<\/strong>\nHong Kong/);
  assert.match(html, /<strong>Company<\/strong> Ltd/);
  assert.match(
    html,
    /<p class="letter-body">I led <em>two<\/em> projects as <strong>Analyst<\/strong>\.<\/p>/,
  );
  assert.match(html, /3\. First/);
  assert.match(html, /<p>Dear Hiring Team,<\/p>/);
  assert.match(html, /<p>Sincerely,<\/p>/);
  assert.match(html, /<a class="letter-link" href="https:\/\/example.org\/"><span class="letter-contact">Portfolio/);
  const word = strFromU8(unzipSync(makeWord(blocks, 'traditional'))['word/document.xml']);
  assert.equal(word.match(/w:firstLineChars="200"/g)?.length, 1);
  assert.match(word, /<w:i\/>/);
  assert.match(word, /<w:br\/>/);
  assert.match(word, /3\. /);
});

test('only signature contacts get the smaller blue style, preserving Markdown emphasis and Word links',()=>{
  const blocks=letterBlocks('Dear Team,\n\nMy application.\n\nBest regards,\n\n**Alex**  \n地址：九龙  \n电话：1234 5678  \n2026年12月4日  \nme@example.com');
  const runs=blocks.at(-1)!.runs!;
  assert.ok(runs.find(r=>r.text==='Alex')?.bold);
  assert.ok(!runs.find(r=>r.text==='Alex')?.contact);
  for(const token of ['地址','电话','2026','me@']) assert.ok(runs.find(r=>r.text.includes(token))?.contact);
  const xml=strFromU8(unzipSync(makeWord(blocks,'traditional',{size:11}))['word/document.xml']);
  assert.match(xml, /<w:color w:val="164E80"\/><w:sz w:val="20"/);
});

test('letter focus only offers candidate data with permission, selected job sources, current CV and actual report observations', () => {
  const draft = {
    ...emptyWorkspace('letter'),
    prompt: 'private intent',
    document: 'letter draft',
    resumeText: 'candidate excerpt',
  };
  const profile = {
    ...initialProfile,
    experience: 'authorised project',
    details: { allowUse: true, basic: {}, lists: {} },
  };
  const report: MatchRecord = {
    id: 'test',
    createdAt: '',
    summary: 'match summary',
    recommendation: 'consider',
    coverage: 100,
    hardGates: [],
    connection: {
      baseUrl: '',
      endpoint: '',
      hasKey: false,
      modelId: '',
      modelName: '',
      protocol: 'responses',
      providerName: '',
      revision: '',
    },
    requirements: [
      {
        id: 'req-1',
        hard: false,
        jobEvidence: [],
        evidence: [],
        status: 'met',
        requirement: 'job skill',
        note: 'skill demonstrated',
      },
    ],
    reasons: ['match reason'],
    warnings: [],
    input: { job: '', resume: '', evidence: '', systemPrompt: 'never share raw report input' },
  };
  const materials = [true, false].map((selected) => ({
    name: 'job',
    purpose: 'job',
    selected,
    pages: [{ text: selected ? 'reviewed job' : 'excluded job' }],
  })) as Material[];
  const sections = letterFocusSources(draft, 'current CV', profile, report, materials);
  const payload = focusMessages(sections, 'zh')[1].content;
  for (const value of [
    'candidate excerpt',
    'authorised project',
    'current CV',
    'reviewed job',
    'match summary',
    'skill demonstrated',
  ])
    assert.ok(payload.includes(value));
  for (const value of [
    'letter draft',
    'private intent',
    'never share raw report input',
    'excluded job',
  ])
    assert.ok(!payload.includes(value));
  profile.details.allowUse = false;
  assert.ok(
    !JSON.stringify(letterFocusSources(draft, '', profile, null, [])).includes(
      'authorised project',
    ),
  );
  assert.doesNotThrow(() => focusMessages([{label:'a',text:'x'.repeat(168000)}], 'zh'));
  assert.throws(() => focusMessages([{ label: 'a', text: 'x'.repeat(168001) }], 'zh'));
});

test('earlier length choices are upgraded to the new range without losing the draft', () => {
  for (const [i, legacy] of ['短 · 50–80', '中 · 150–200', '长 · 300–400'].entries()) {
    const style = readLetterStyle({ length: legacy });
    assert.equal(style.length, letterOptions.length[i]);
    assert.ok(letterDirections(style).includes(['80–100', '200–300', '400–500'][i]));
  }
});
