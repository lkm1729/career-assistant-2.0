import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import Markdown from 'react-markdown';
import { renderToStaticMarkup } from 'react-dom/server';
import { strFromU8, unzipSync } from 'fflate';
import { htmlForPrint } from '../shared/print-document';
import { emailDocument } from '../shared/email-document';
import { splitPlaceholders } from '../shared/placeholders';
import { makeWord } from '../electron/word-document';
import { MarkedText } from '../src/MarkedText';
import bracketPlaceholderPlugin from '../src/placeholder-markdown';
import { PrintSheet } from '../src/PrintSheet';

test('formatted placeholders stay highlighted across emphasis and links in every export', () => {
  const blocks = [
    {
      kind: 'p' as const,
      text: 'Start [insert date] now.',
      runs: [
        { text: 'Start [', italic: true },
        { text: 'insert date', bold: true },
        { text: '] now.', href: 'https://example.test' },
      ],
    },
  ];
  const view = renderToStaticMarkup(
    createElement(PrintSheet, { blocks, preset: 'traditional', layoutJson: '{}', workbench: true }),
  );
  const markdown = renderToStaticMarkup(
    createElement(
      Markdown,
      { rehypePlugins: [bracketPlaceholderPlugin] },
      'Start [**insert date**] now.\n\n[unfinished\n\nseparate paragraph]',
    ),
  );
  const html = htmlForPrint(blocks);
  const email = emailDocument(blocks);
  const word = strFromU8(unzipSync(makeWord(blocks, 'traditional'))['word/document.xml']);
  for (const text of [view, markdown, html])
    assert.equal((text.match(/class="needs-confirmation"/g) ?? []).length, 3);
  assert.equal((email.html.match(/background-color:#fff0b3/g) ?? []).length, 3);
  assert.equal((word.match(/w:fill="FFF0B3"/g) ?? []).length, 3);
  assert.ok(view.includes('<strong><span class="needs-confirmation"'));
  assert.ok(word.includes('w:hyperlink'));
});

const sample =
  'In addition, I [confirm willingness to work at construction sites] and can start on [insert specific start date].';

test('placeholders split into visible markers without changing surrounding text', () => {
  assert.deepEqual(splitPlaceholders(sample), [
    { text: 'In addition, I ', needsConfirmation: false },
    { text: '[confirm willingness to work at construction sites]', needsConfirmation: true },
    { text: ' and can start on ', needsConfirmation: false },
    { text: '[insert specific start date]', needsConfirmation: true },
    { text: '.', needsConfirmation: false },
  ]);
  assert.deepEqual(splitPlaceholders('Bracket [ text ] remains a visible marker.'), [
    { text: 'Bracket ', needsConfirmation: false },
    { text: '[ text ]', needsConfirmation: true },
    { text: ' remains a visible marker.', needsConfirmation: false },
  ]);
});

test('workbench text, A4 HTML, email, and Word exports give placeholders a high-contrast amber mark', () => {
  const html = htmlForPrint([{ kind: 'p', text: sample }]);
  const word = strFromU8(
    unzipSync(makeWord([{ kind: 'p', text: sample }], 'traditional'))['word/document.xml'],
  );
  const email = emailDocument([{ kind: 'p', text: sample }]);
  const view = renderToStaticMarkup(createElement(MarkedText, { text: sample }));
  const markdown = renderToStaticMarkup(
    createElement(Markdown, { skipHtml: true, rehypePlugins: [bracketPlaceholderPlugin] }, sample),
  );
  const wordText = [...word.matchAll(/<w:t[^>]*>(.*?)<\/w:t>/g)].map((match) => match[1]).join('');

  assert.equal((view.match(/class="needs-confirmation"/g) ?? []).length, 2);
  assert.equal((markdown.match(/class="needs-confirmation"/g) ?? []).length, 2);
  assert.match(html, /<span class="needs-confirmation"[^>]*>\[confirm willingness/);
  assert.match(html, /#fff0b3|#FFF0B3/i);
  assert.equal((email.html.match(/background-color:#fff0b3/g) ?? []).length, 2);
  assert.ok(word.includes('FFF0B3'));
  assert.ok(word.includes('704300'));
  assert.equal(wordText, sample);
});

test('malformed and multi-line brackets are left unmarked while complete inline placeholders remain marked', () => {
  assert.deepEqual(
    splitPlaceholders('An empty [] marker and [unfinished marker.\nA [valid marker] stays.'),
    [
      { text: 'An empty [] marker and [unfinished marker.\nA ', needsConfirmation: false },
      { text: '[valid marker]', needsConfirmation: true },
      { text: ' stays.', needsConfirmation: false },
    ],
  );
});
