import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { appVersion } from '../shared/version';
import pkg from '../package.json';
import lock from '../package-lock.json';
test('release metadata and every current UI label use one package version', () => {
  assert.equal(appVersion, pkg.build.buildVersion);
  assert.match(appVersion, /^\d+\.\d+\.\d+(?:\.\d+)?$/);
  assert.match(pkg.version, /^2\.0\.0-beta\.\d+$/);
  assert.equal(pkg.version, lock.version);
  assert.equal(pkg.version, lock.packages[''].version);
  assert.equal(pkg.build.directories.output, `release/beta${pkg.version.split('.').at(-1)}`);
  for (const file of readdirSync('src', { recursive: true })
    .map(String)
    .filter((f) => /\.(tsx?|html)$/.test(f))) {
    const s = readFileSync(join('src', file), 'utf8');
    assert.ok(!/\b0\.\d+\.\d+\b/.test(s), `Hard-coded UI release in ${file}`);
  }
  for (const file of ['src/App.tsx', 'src/controls.tsx'])
    assert.match(readFileSync(file, 'utf8'), /appVersion/);
});

test('Windows Beta uses the dedicated ZIP target and app identity', () => {
  assert.equal(pkg.build.appId, 'com.careerassistant.v2.desktop');
  assert.deepEqual(
    pkg.build.win.target.map((t) => t.target),
    ['zip'],
  );
  assert.ok(pkg.scripts.package.includes('--publish never'));
});
