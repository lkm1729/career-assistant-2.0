import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { makeWord } from '../electron/word-document';
import { htmlForPrint } from '../shared/print-document';
import { applyParagraphStarts } from '../electron/vacancy-helper';

test('bilingual section headings get source-preserving punctuation and blank lines', () => {
  const source = '职责\n支持分析。\nRequirements: Excel.\n福利\n年假12天。';
  const result = applyParagraphStarts(
    source,
    JSON.stringify({
      paragraphs: ['Requirements', '福利'],
      headings: ['职责', 'Requirements', '福利', 'invented'],
    }),
  );
  assert.equal(result, '职责：\n支持分析。\n\nRequirements:\nExcel.\n\n福利：\n年假12天。');
});

test('named heading, paragraph spacing and margins reach both full exports', () => {
  const blocks = [
    { kind: 'h2', text: 'Research' },
    { kind: 'p', text: 'Fictional experience' },
  ];
  const layout = {
    marginX: 22,
    marginY: 18,
    paragraphAfter: 8,
    headings: [
      { text: 'Research', size: 15, color: '#596074', align: 'right', italic: true, bold: false },
    ],
  };
  const html = htmlForPrint(blocks, 'traditional', layout);
  assert.match(html, /data-heading="0"/);
  assert.match(html, /font-size:15pt;text-align:right;font-weight:400;font-style:italic/);
  assert.match(html, /@page\{size:A4;margin:18mm 22mm/);
  const xml = strFromU8(unzipSync(makeWord(blocks, 'traditional', layout))['word/document.xml']);
  for (const s of [
    'w:color w:val="596074"',
    '<w:i/>',
    'w:val="right"',
    'w:sz w:val="30"',
    'w:left="1247"',
    'w:after="160"',
  ])
    assert.ok(xml.includes(s), s);
  assert.throws(() =>
    htmlForPrint(blocks, 'traditional', {
      ...layout,
      headings: [{ text: 'Research', color: 'url(a)' }],
    }),
  );
});
