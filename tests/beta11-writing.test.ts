import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { markdownBlocks, letterBlocks, resumeBlocks } from '../src/letter-markdown';
import { htmlForPrint } from '../shared/print-document';
import { makeWord } from '../electron/word-document';
import { compactCvLayouts, cvLayout, resolveLayout, readLayout } from '../shared/resume-layout';
import { focusMessages, readFocusSuggestion } from '../shared/letter-focus';
import { letterOptions } from '../shared/letter-style';
import { externalLink } from '../shared/letter-print';
import {
  cvWritingDirections,
  emphasizeCvEntries,
  emphasizeTargetRole,
  withoutCvIntroRule,
} from '../shared/writing-format';

test('CV headings, inline degrees and contact addresses remain styled, linked and editable', () => {
  const markdown =
    '# Alex\n\n## Education\n\n**Example University** · **BSc Computing** | 2024\n\n## Experience\n\n**Operations Intern** | Central\n\nalex+work@example.org · alex.github.io/portfolio · [Portfolio](https://example.com/cv?a=1&b=2)';
  const blocks = markdownBlocks(markdown);
  const html = htmlForPrint(blocks, 'traditional', cvLayout());
  for (const title of ['Example University', 'BSc Computing', 'Operations Intern'])
    assert.ok(html.includes('<strong>' + title + '</strong>'));
  const urls = [
    'mailto:alex+work@example.org',
    'https://alex.github.io/portfolio',
    'https://example.com/cv?a=1&amp;b=2',
  ];
  const word = unzipSync(makeWord(blocks, 'traditional', cvLayout()));
  const xml = strFromU8(word['word/document.xml']);
  const rels = strFromU8(word['word/_rels/document.xml.rels']);
  assert.equal(xml.match(/<w:hyperlink/g)?.length, 3);
  for (const url of urls) {
    assert.ok(html.includes('href="' + url + '"'));
    assert.ok(rels.includes('Target="' + url + '"'));
  }
  assert.equal(
    blocks.some((b) => b.firstLine),
    false,
  );
  assert.match(xml, /<w:b\/><\/w:rPr><w:t xml:space="preserve">BSc Computing/);
  assert.match(xml, /w:line="276"/);
  assert.match(xml, /w:sz w:val="20"/);
  for (const url of [
    'file:///C:/test',
    'javascript:void(0)',
    'https://user:test@example.org',
    'mailto:test@example.org?body=x',
    'mailto:alex%0D@example.com',
  ])
    assert.equal(externalLink(url), undefined);
});

test('local CV fit preserves body settings and custom styles', () => {
  assert.equal(cvLayout().size, 10);
  assert.equal(cvLayout().leading, 1.15);
  assert.equal(resolveLayout('traditional').size, 11);
  const custom = { size: 11.5, leading: 1.35, accent: '#182030', marginX: 9 };
  for (const compact of compactCvLayouts(custom)) {
    assert.equal(compact.size, custom.size);
    assert.equal(compact.leading, custom.leading);
    assert.equal(compact.accent, custom.accent);
    assert.equal(compact.marginX, 9);
  }
  for (const term of ['A4', '10 pt', '1.15', '学校', '学位', '职位', 'CAR', 'ATS'])
    assert.ok(cvWritingDirections.includes(term));
});

test('CV omits only the contact-to-profile divider in displayed Markdown', () => {
  for (const heading of ['## Profile', '## **Professional Summary**', '## Introduction', '## 個人簡介']) {
    const caption = '# Alex\r\n\r\n## Contact Information\r\n\r\nalex@example.org\r\n\r\n';
    const body = heading + '\r\n\r\nAbout me.\r\n\r\n---\r\n\r\n## Work Experience\r\n\r\nVerified work.';
    const result = withoutCvIntroRule(caption + '  * * *\r\n\r\n' + body);
    assert.equal(result, caption + '\r\n' + body);
  }
  const later = '# Alex\n\n## Experience\n\nWork details.\n\n---\n\n## Profile\n\nProfile text.';
  assert.equal(withoutCvIntroRule(later), later);
  const underline = '# Alex\n\nProfile\n---\n\nSome text.';
  assert.equal(withoutCvIntroRule(underline), underline);
});

test('custom typography respects Word precision and repeated section borders collapse on the same side', () => {
  const layout = readLayout({ size: 13.5, leading: 1.27 });
  assert.equal(resolveLayout('traditional', layout).leading, 305 / 240);
  assert.throws(() => readLayout({ size: 25 }));
  assert.throws(() => readLayout({ leading: 0.6 }));
  const blocks = markdownBlocks('## Experience\n\n---\n\nExample work.\n\n---\n\nAdditional evidence.');
  const xml = strFromU8(unzipSync(makeWord(blocks, 'traditional', layout))['word/document.xml']);
  assert.equal(xml.match(/w:sz="6" w:space="3"/g)?.length, 1);
  assert.equal(xml.match(/w:sz="4"/g)?.length, 1);
  assert.match(xml, /w:line="305"/);
  assert.match(xml, /w:sz w:val="27"/);
});

test('scientific CV preset leaves the space above the first profile clear', () => {
  const blocks = resumeBlocks('# Alex\n\n- alex@example.org\n\n## Introduction\n\nProfile text.\n\n## Experience\n\nVerified work.');
  const xml = strFromU8(unzipSync(makeWord(blocks, 'scientific', cvLayout()))['word/document.xml']);
  assert.equal(xml.match(/<w:top w:val="single"/g)?.length, 1);
  assert.ok(xml.indexOf('Introduction') < xml.indexOf('<w:top w:val="single"'));
  const html = htmlForPrint(blocks, 'scientific');
  assert.match(html, /<h2 data-omit-top-rule="" data-heading="-1">Introduction<\/h2>/);
  assert.match(html, /<h2 data-heading="-1">Experience<\/h2>/);
});

test('CV generation fills missing emphasis in plain mixed-language entry lines', () => {
  const source =
    '## Education\n\nExample University | **BA Design** | 2024\n\nI studied at Example University.\n\n## 工作经历\n\n运营助理 · 香港\n\n- 协助实习生';
  const expected = source
    .replace('Example University |', '**Example University** |')
    .replace('运营助理 ·', '**运营助理** ·');
  assert.equal(emphasizeCvEntries(source), expected);
  assert.equal(emphasizeCvEntries(expected), expected);
});

test('letter suggestions receive all chosen settings and accept a roughly 150-character response', () => {
  const [system, user] = focusMessages([{ label: '岗位', text: '运营助理' }], 'zh', {
    length: letterOptions.length[1],
    tone: '学术',
    format: '普通',
  });
  assert.ok(system.content.includes('约150字'));
  for (const term of ['200–300', '学术', '普通', '运营助理'])
    assert.ok(user.content.includes(term));
  assert.equal(readFocusSuggestion('信'.repeat(150), 'zh').length, 150);
  assert.throws(() => readFocusSuggestion('信'.repeat(250), 'zh'));
});

test('generated letter role is bold only on the first exact body mention, preserving source and unrelated marks', () => {
  const body =
    'Subject: Analyst\n\nDear Hiring Team,\n\nI supported Analysts. I am applying for Analyst and value *teamwork*.\n\nSincerely,\n\nAnalyst';
  const styled = emphasizeTargetRole(body, 'Analyst');
  assert.equal(styled, body.replace('for Analyst', 'for **Analyst**'));
  assert.equal(emphasizeTargetRole(styled, 'Analyst'), styled);
  assert.equal(emphasizeTargetRole(body, 'Coordinator'), body);
  assert.equal(emphasizeTargetRole(body), body);
  assert.ok(htmlForPrint(letterBlocks(styled)).includes('for <strong>Analyst</strong>'));
  assert.ok(
    emphasizeTargetRole('尊敬的主管：\n\n我申请运营助理岗位。', '运营助理').includes(
      '申请**运营助理**岗位',
    ),
  );
});
