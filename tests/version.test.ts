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
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(pkg.build.buildNumber, /^\d+$/);
  assert.equal(appVersion, `${pkg.version}.${pkg.build.buildNumber}`);
  assert.equal(pkg.version, lock.version);
  assert.equal(pkg.version, lock.packages[''].version);
  assert.equal(pkg.build.directories.output, `release/v${appVersion}`);
  assert.equal(pkg.build.artifactName, `Career-Assistant-2-V${appVersion}-win-x64.\${ext}`);
  for (const file of readdirSync('src', { recursive: true })
    .map(String)
    .filter((f) => /\.(tsx?|html)$/.test(f))) {
    const s = readFileSync(join('src', file), 'utf8');
    assert.ok(!/\b0\.\d+\.\d+\b/.test(s), `Hard-coded UI release in ${file}`);
  }
  for (const file of ['src/App.tsx', 'src/controls.tsx'])
    assert.match(readFileSync(file, 'utf8'), /appVersion/);
});

test('Windows release uses the dedicated ZIP target and app identity', () => {
  assert.equal(pkg.build.appId, 'com.careerassistant.v2.desktop');
  assert.deepEqual(
    pkg.build.win.target.map((t) => t.target),
    ['zip'],
  );
  assert.ok(pkg.scripts.package.includes('--publish never'));
});
