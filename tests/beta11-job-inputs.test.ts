import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorkspaceStore } from '../electron/workspace-store';
import { MaterialStore, materialContent } from '../electron/material-store';

test('resume labels follow the selected CV and reject stale edits', async () => {
  const store = new MaterialStore(':memory:');
  try {
    const [item] = await store.importAssignedPaths('match', [{name:'cv.txt',purpose:'resume',bytes:Uint8Array.of(1)}],
      async () => ({pages:[{number:1,source:'text',text:'Fictional CV',warnings:[]}],warnings:[],totalPages:1}),new AbortController().signal);
    const [tagged] = store.labelResume('match',item.id,item.revision,'  Data analysis  ');
    assert.equal(tagged.resumeTag,'Data analysis');
    assert.notEqual(tagged.revision,item.revision);
    assert.throws(() => store.labelResume('match',item.id,item.revision,'old edit'));
    assert.throws(() => store.labelResume('match',item.id,tagged.revision,'x'.repeat(121)));
    assert.equal(store.manifest('match',false).items.length,0);
    store.update('match',item.id,tagged.revision,true);
    assert.match(JSON.stringify(materialContent(store.manifest('match',false))),/Data analysis/);
    const [selected] = store.list('match');
    const [untagged] = store.labelResume('match',item.id,selected.revision,' ');
    assert.equal(untagged.resumeTag,undefined);
  } finally {store.close();}
});

test('retired job inputs survive upgrade once, including a different saved posting', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'ca11-jobs-')), 'db');
  const workspaces = new WorkspaceStore(path);
  const materials = new MaterialStore(path);
  try {
    for (const page of ['match','interview'] as const)
      workspaces.saveWorkspace(page,{...workspaces.readWorkspace(page),prompt:'My confirmed job text'});
    materials.importText('interview','job',{title:'Other current job',text:'Another role',jobSource:{group:'posting',tag:''}});
    materials.migrateJobInputs();
    materials.migrateJobInputs();
    assert.equal(workspaces.readWorkspace('match').prompt,'');
    assert.equal(workspaces.readWorkspace('interview').prompt,'');
    const [match] = materials.list('match');
    assert.equal(match.pages[0].text,'My confirmed job text');
    assert.equal(match.jobSource?.group,'posting');
    assert.ok(match.selected);
    assert.equal(materials.list('match').length,1);
    const interview=materials.list('interview');
    assert.deepEqual(interview.map(i=>[i.pages[0].text,i.jobSource?.group,i.selected]),[
      ['Another role','posting',true],['My confirmed job text','reference',false],
    ]);
  } finally {
    materials.close();
    workspaces.close();
  }
});
