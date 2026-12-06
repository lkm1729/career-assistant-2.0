import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { MaterialStore, materialContent } from '../electron/material-store';
import { materialLimits, type ParsedMaterial } from '../shared/materials';
import { styleLetter } from '../shared/letter-print';
import { htmlForPrint, type PrintBlock } from '../shared/print-document';
import { makeWord } from '../electron/word-document';

for (const condition of ['old-truncated', 'image-only-page', 'complete'] as const) {
  test('selected source page coverage ' + condition, async () => {
    const store = new MaterialStore(':memory:');
    try {
      const fixture: ParsedMaterial = {
        totalPages: 10,
        warnings: [],
        pages: Array.from({ length: condition === 'old-truncated' ? 8 : 10 }, (_, i) => ({
          number: i + 1,
          text: condition === 'image-only-page' && i === 5 ? '' : 'Marker ' + (i + 1),
          source: 'pdf',
          warnings: [],
          ...(condition === 'image-only-page' && i === 5
            ? { image: 'data:image/jpeg;base64,QQ==' }
            : {}),
        })),
      };
      const [item] = await store.importAssignedPaths(
        'letter',
        [{ name: 'example.pdf', bytes: Uint8Array.of(1), purpose: 'resume' }],
        async () => fixture,
        new AbortController().signal,
      );
      store.update('letter', item.id, item.revision, true);
      if (condition === 'old-truncated')
        assert.throws(() => store.manifest('letter', true), /8\/10/);
      else if (condition === 'image-only-page') {
        assert.throws(() => store.manifest('letter', false), /第 6 页/);
        assert.equal(store.manifest('letter', true).imageCount, 1);
      } else {
        assert.ok(materialLimits.pages > materialLimits.images);
        assert.match(JSON.stringify(materialContent(store.manifest('letter', false))), /Marker 10/);
      }
    } finally {
      store.close();
    }
  });
}
test('cover letter body, job title, addresses, greeting and links survive Word and PDF layout', () => {
  const text = [
    'Example Research',
    'Dear Casey,',
    'I am applying for Analyst.',
    'Sincerely,',
    'Casey',
    'casey@example.org',
    'Portfolio',
  ];
  const blocks = styleLetter(
    text.map((value, i) => ({
      kind: 'p',
      text: value,
      ...(i === 6 ? { runs: [{ text: 'Portfolio', href: 'https://example.org/casey' }] }
        : i === 5 ? {runs:[{text:value,href:'mailto:'+value}]} : {}),
    })),
  );
  assert.ok(!blocks[0].runs?.some(r=>r.bold));
  assert.ok(!blocks[1].firstLine);
  assert.ok(blocks[2].firstLine);
  assert.ok(!blocks[5].firstLine);
  const html = htmlForPrint(blocks, 'traditional');
  assert.match(html, /<a class="letter-link" href="mailto:casey@example.org">/);
  const zip = unzipSync(makeWord(blocks, 'traditional'));
  assert.match(strFromU8(zip['word/document.xml']), /<w:hyperlink r:id="link1"/);
  assert.match(strFromU8(zip['word/_rels/document.xml.rels']), /https:\/\/example.org\/casey/);
  const invalid: PrintBlock[] = [
    { kind: 'p', text: 'Unsafe', runs: [{ text: 'Unsafe', href: 'file:///example' }] },
  ];
  assert.throws(() => htmlForPrint(invalid));
});
