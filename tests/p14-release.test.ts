import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
test('P14 bundles unmodified Google Sans with provenance and does not relicense MiSans', () => {
  const meta = JSON.parse(readFileSync('vendor/fonts.json', 'utf8'));
  assert.equal(meta.googleSans.license, 'SIL OFL-1.1');
  assert.equal(meta.miSans.bundled, false);
  for (const font of meta.googleSans.files)
    assert.equal(
      createHash('sha256')
        .update(readFileSync('public/fonts/' + font.file))
        .digest('hex'),
      font.sha256,
    );
  assert.match(readFileSync('vendor/licenses/GoogleSans-OFL.txt', 'utf8'), /SIL OPEN FONT LICENSE/);
  const css = readFileSync('src/styles.css', 'utf8');
  assert.match(css, /@font-face/);
  assert.doesNotMatch(css, /@import[^;]*https?:|url\(['"]?https?:/);
});
test('release inventory includes checked notices for packaged dependencies and OCR data', () => {
  const report = JSON.parse(readFileSync('build/third-party/INVENTORY.json', 'utf8'));
  assert.ok(report.entries.length > 100);
  assert.deepEqual(report.reviewRequired, []);
  for (const item of report.entries) {
    assert.ok(item.notices.length, item.name);
    for (const name of item.notices) assert.ok(existsSync('build/third-party/' + name));
  }
  assert.ok(existsSync('build/third-party/FONT-NOTICE.txt'));
  assert.ok(existsSync('build/third-party/pdfjs-standard_fonts-LICENSE_LIBERATION'));
  assert.ok(existsSync('build/third-party/tessdata-4.0.0-COPYING.txt'));
  assert.ok(existsSync('build/third-party/ocr-data.json'));
});
test('2.0 ZIP preserves license notices and has a distinct app identity', () => {
  const { build } = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(build.appId, 'com.careerassistant.v2.desktop');
  assert.ok(build.extraResources.some((r: { to: string }) => r.to === 'licenses'));
  assert.ok(build.extraFiles.some(({ from, to }: { from: string; to: string }) =>
    from === 'LICENSE' && to === 'LICENSE.txt'));
});
