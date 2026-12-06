import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyWorkspace } from '../shared/contracts';
import { handoffFacts, handoffJobs } from '../shared/application-handoff';
import { MaterialStore } from '../electron/material-store';

test('a legacy mixed draft yields only personal history for the next writing page', () => {
  const resume = {
    ...emptyWorkspace('resume'),
    applicationJob: 'Analyst vacancy',
    prompt: 'Analyst vacancy\n\n候选人提供的经历：\nGraduate analyst',
    document: '# Designed CV',
  };
  assert.equal(handoffFacts('resume', resume), 'Graduate analyst');
  assert.equal(handoffFacts('resume', { ...resume, prompt: 'Analyst vacancy' }), '');
  assert.equal(
    handoffFacts('match', { ...resume, document: 'Selected profile' }),
    'Selected profile',
  );
});

test('handoff to a writing page keeps the saved vacancy and reference selected, with no duplicate on repeat', () => {
  const store = new MaterialStore(':memory:');
  try {
    const ref = store.importText('match', 'job', {
      title: 'About the company',
      text: 'Company reference.',
      jobSource: { group: 'reference', tag: 'Company' },
    })[0];
    store.update('match', ref.id, ref.revision, true);
    store.importText('match', 'resume', { title: 'Private reference CV', text: 'Local design.' });
    const source = {
      ...emptyWorkspace('match'),
      prompt: 'Analyst vacancy',
      document: 'Personal facts',
    };
    const plan = handoffJobs('match', source, store.list('match'));
    const copy = () => store.copySources('match', ['resume'], plan.selected, plan.forms);
    copy();
    copy();
    const result = store.manifest('resume', false);
    assert.equal(result.items.length, 2);
    assert.deepEqual(result.items.map((i) => i.jobSource?.group).sort(), ['posting', 'reference']);
    assert.ok(result.items.every((i) => i.purpose === 'job' && i.selected));
    assert.equal(plan.targetForm?.body, 'Analyst vacancy');
    assert.doesNotMatch(JSON.stringify(plan), /Personal facts|Private reference CV/);
  } finally {
    store.close();
  }
});

test('a destination job conflict rolls back the whole material transfer, including company references', () => {
  const store = new MaterialStore(':memory:');
  try {
    store.importText('letter', 'job', {
      title: 'Previous target',
      text: 'Other vacancy',
      jobSource: { group: 'posting', tag: '' },
    });
    const ref = store.importText('resume', 'job', {
      title: 'Supplement',
      text: 'Source company text',
      jobSource: { group: 'reference', tag: '' },
    })[0];
    const before = store.list('letter');
    assert.throws(
      () =>
        store.copySources(
          'resume',
          ['letter'],
          [ref],
          [{ title: 'New job', text: 'Different', jobSource: { group: 'posting', tag: '' } }],
        ),
      /已有其他当前职缺/,
    );
    assert.deepEqual(store.list('letter'), before);
  } finally {
    store.close();
  }
});
