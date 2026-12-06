import assert from 'node:assert/strict';
import {test} from 'node:test';
import {addCvTarget,cvWritingDirections} from '../shared/writing-format';
import {letterBlocks} from '../src/letter-markdown';
import {emailDocument} from '../shared/email-document';

test('target role is localised, idempotent and comes only from a supplied job title',()=>{
  const md='# Alex\n\n## Experience\n\nBuilt a simulator.';
  const zh=addCvTarget(md,'工程师','zh');
  assert.ok(zh.includes('目标职位：工程师'));
  const en=addCvTarget(md,'Research Engineer','en');
  assert.ok(en.includes('Target Position: Research Engineer'));
  assert.equal(addCvTarget(en,'Research Engineer','en'),en);
  const summary='# Alex\n\n## Summary\n\nSeeking the Research Engineer role to build simulators.\n\n## Experience';
  assert.equal(addCvTarget(summary,'Research Engineer','en'),summary);
  assert.equal(addCvTarget(md,undefined,'zh'),md);
  assert.equal(addCvTarget(md,'multi\nline','en'),md);
  for(const term of ['CAR','关键字','精通','熟练','基础','没有证据'])assert.ok(cvWritingDirections.includes(term));
});

test('formatted email fragments preserve emphasis and links and escape untrusted Markdown',()=>{
  const mail=emailDocument(letterBlocks('Dear HR,\n\n**Thanks** for *feedback*. [Project](https://example.com/) & [skip](javascript:alert(1))\n\n<script>void(0)</script>\n\nSincerely,\n\nCasey'));
  for(const s of ['<strong>Thanks</strong>','<em>feedback</em>','text-indent:2em','https://example.com/','&amp;'])assert.ok(mail.html.includes(s));
  assert.doesNotMatch(mail.html,/<script|href="javascript:|<img/i);
  assert.match(mail.text,/Thanks for feedback/);
});
