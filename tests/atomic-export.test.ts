import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { atomicBinaryExport } from '../electron/atomic-export';

test('binary export replaces the selected file and removes its temporary sibling', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'career-assistant-export-'));
  const target = join(directory, 'profile.xlsx');

  try {
    await writeFile(target, 'previous workbook');
    await atomicBinaryExport(target, Buffer.from('new workbook'));

    assert.equal((await readFile(target)).toString('utf8'), 'new workbook');
    assert.deepEqual(await readdir(directory), ['profile.xlsx']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
