import { test } from 'node:test';
import assert from 'node:assert/strict';
import { briefText, emptyBrief, readBrief, writingRequestInput } from '../shared/thank-you';
import { emptyWorkspace } from '../shared/contracts';

test('old thank-you drafts exclude appended profile text while preserving free-form input and custom prompts', () => {
  const draft = { ...emptyWorkspace('thanks'), evidenceText: 'private profile', prompt: 'Discuss the role\n\nprivate profile' };
  const requestText = (prompt: string) => writingRequestInput('thanks', { ...draft, prompt }).prompt;
  assert.equal(requestText(draft.prompt), 'Discuss the role');
  assert.equal(requestText('private profile'), '');
  assert.equal(requestText('Please discuss private profile management'), 'Please discuss private profile management');
  const thankYou = { ...emptyBrief(), topics: ['Timeline'] };
  const edited = writingRequestInput('thanks', { ...draft, thankYou, systemPrompt: 'My instructions' });
  assert.equal(edited.prompt, briefText(thankYou));
  assert.equal(edited.systemPrompt, 'My instructions');
  assert.equal(writingRequestInput('thanks', { ...draft, systemPrompt: draft.systemPrompt.replace('返回邮件正文和简明设计说明。', '返回正文、排版建议和简明设计说明。') }).systemPrompt, draft.systemPrompt);
  assert.equal(writingRequestInput('letter', draft).prompt, draft.prompt);
});

test('thank-you generation always receives the selected length, format, and style', () => {
  const brief = emptyBrief();
  const text = briefText(brief);

  assert.match(text, /篇幅：标准/);
  assert.match(text, /格式：简约/);
  assert.match(text, /文风：标准/);
  assert.deepEqual(readBrief(brief), brief);
});

test('thank-you generation receives company, recipient, and discussion points', () => {
  const brief = {
    ...emptyBrief(),
    company: 'Example Company',
    recipient: 'Hiring Manager',
    topics: ['AI roadmap', 'Team collaboration'],
    length: '详细',
    format: '齐整',
    style: '简约',
  };
  const text = briefText(brief);

  assert.match(text, /公司名称：Example Company/);
  assert.match(text, /收件人：Hiring Manager/);
  assert.match(text, /讨论要点 1：AI roadmap/);
  assert.match(text, /讨论要点 2：Team collaboration/);
  assert.match(text, /篇幅：详细/);
  assert.match(text, /格式：齐整/);
  assert.match(text, /文风：简约/);
});
