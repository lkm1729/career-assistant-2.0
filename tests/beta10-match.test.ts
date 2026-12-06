import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchMessages } from '../electron/match-request';
import { parseMatch } from '../shared/matching';

test('a second citation can point to a verbatim passage even with a long profile and a read CV', () => {
  const resume =
    'Synthetic coursework in statistics.\n'.repeat(16) + 'Led the January dashboard review.';
  const cv = {
    id: 'cv:p1',
    purpose: 'resume' as const,
    text: resume.replace('January', 'February'),
    name: 'Reference CV',
  };
  const input = { job: 'Dashboard review', resume, evidence: '', systemPrompt: '' };
  const messages = matchMessages({ input, sources: [cv] });
  const blocks = messages[1].content;
  assert.ok(Array.isArray(blocks) && blocks[1].type === 'text');
  const passages = JSON.parse(blocks[1].text).resume;
  assert.ok(Array.isArray(passages), 'long inputs offer selectable exact passages');
  const selected = passages.at(-1);
  const response = {
    requirements: [
      {
        id: '1',
        requirement: 'Dashboard review',
        hard: false,
        status: 'met',
        jobEvidence: [{ sourceId: 'job', quote: 'Dashboard review' }],
        evidence: [
          { sourceId: 'cv:p1', quote: 'the February dashboard review' },
          { sourceId: 'resume', quote: selected.ref },
        ],
        note: 'Checked',
      },
    ],
    summary: 'Verified',
    recommendation: 'apply',
    reasons: [],
    warnings: [],
  };
  const parse = () => parseMatch(JSON.stringify(response), input.job, resume, '', [cv]);
  assert.equal(parse().requirements[0].evidence[1].quote, selected.text);
  assert.ok(resume.includes(selected.text) && selected.text.includes('January'));
  response.requirements[0].evidence[1].sourceId = 'cv:p1';
  assert.throws(parse, /连续原文/);
  response.requirements[0].evidence[1].quote = 'Unsupported paraphrase';
  assert.throws(parse, /连续原文/);
});
