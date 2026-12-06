import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync} from 'node:fs';
import {materialContent, MaterialStore} from '../electron/material-store';
import {profileChoices,profileSiteUrl,readProfile,initialProfile} from '../shared/candidate-profile';

const posting = (title:string) => ({title,text:title+' responsibilities',jobSource:{group:'posting' as const,tag:'current'}});
test('a later text-only generation keeps the visual reader and cannot mark an indirect read as an original read',async()=>{
  const store=new MaterialStore(':memory:');
  try {
    const [item]=await store.importAssignedPaths('resume',[{name:'scan.png',purpose:'resume',bytes:Uint8Array.of(1)}],
      async()=>({pages:[{number:1,source:'image',text:'',image:'data:image/png;base64,AQID',warnings:[]}],warnings:[],totalPages:1}),new AbortController().signal);
    store.saveResumeReading(item,'Visual reader','Project shown on page 1.',1);
    const [read]=store.list('resume');
    store.update('resume',item.id,read.revision,true);
    const text=store.manifest('resume',false);
    assert.equal(text.imageCount,0);
    assert.ok(materialContent(text).some(p=>p.type==='text' && p.text.includes('Project shown on page 1.')));
    store.markModelRead(text,'Text generator');
    assert.deepEqual(store.list('resume')[0].modelRead,read.modelRead);
    assert.throws(()=>store.manifest('resume',false,item.id),/没有可发送文字或图像/);
  } finally {store.close();}
});
test('repeated saves keep one current posting; invalid replacement and copy conflicts preserve data', async()=>{
  const store=new MaterialStore(':memory:');
  try {
    const [first]=store.importText('resume','job',posting('A'));
    const [updated]=store.importText('resume','job',posting('B'));
    assert.equal(first.id,updated.id);
    assert.notEqual(first.revision,updated.revision);
    assert.equal(store.manifest('resume',false).items[0].sourceTitle,'B');
    await assert.rejects(store.importAssignedPaths('resume',[{name:'bad.pdf',bytes:Uint8Array.of(1),purpose:'job',jobSource:posting('').jobSource}],async()=>{throw Error('invalid')},new AbortController().signal));
    assert.equal(store.list('resume')[0].revision,updated.revision);
    store.importText('letter','job',posting('Other'));
    assert.throws(()=>store.copySources('resume',['interview','letter'],[updated]),/已有其他/);
    assert.equal(store.list('interview').length,0);
    assert.equal(store.manifest('letter',false).items[0].sourceTitle,'Other');
    store.copySources('resume',['match'],[updated]);
    store.copySources('resume',['match'],[updated]);
    assert.equal(store.list('match').length,1);
    assert.equal(store.manifest('match',false).items[0].sourceTitle,'B');
  } finally {store.close();}
});

test('older postings survive upgrade as reference cards with the chosen current posting intact',()=>{
  const path=join(mkdtempSync(join(tmpdir(),'ca-postings-')),'db.sqlite');
  const before=new MaterialStore(path);
  const [a]=before.importText('letter','job',posting('A'));
  before.close();
  const raw=new DatabaseSync(path);
  raw.prepare('INSERT INTO materials(id,workspace,payload) VALUES(?,?,?)').run('older','letter',JSON.stringify({...a,id:'older',selected:false,sourceTitle:'Other'}));
  raw.close();
  const after=new MaterialStore(path);
  try {
    assert.equal(after.list('letter').length,2);
    assert.equal(after.list('letter').find(i=>i.id==='older')?.jobSource?.group,'reference');
    assert.deepEqual(after.manifest('letter',false).items.map(i=>i.id),[a.id]);
  } finally {after.close();}
});

test('LinkedIn aliases normalize, and references are only offered for permitted current site URLs',()=>{
  const url='https://www.linkedin.com/in/example-candidate';
  for(const input of [url,url+'/',url.replace('https:','http:'),url.slice(8)]) assert.equal(profileSiteUrl(input),url);
  assert.equal(profileSiteUrl('http://www.linkedin.com/in/example-candidate）'), url);
  assert.equal(profileSiteUrl('https://www.linkedin.com/feed/foryou/'),'');
  assert.equal(profileSiteUrl('https://user:pass@www.linkedin.com/in/test'),'');
  const snapshot={url,title:'Website',text:'Fictional portfolio accomplishment.',capturedAt:new Date().toISOString()};
  const profile=readProfile({...initialProfile,websites:[snapshot],details:{allowUse:true,basic:{},lists:{个人网站:[{id:'p',values:{网址:url}}]}}});
  assert.ok(profileChoices(profile).some(c=>c.text.includes(snapshot.text)));
  profile.details!.allowUse=false;
  assert.ok(!profileChoices(profile).some(c=>c.text.includes(snapshot.text)));
  profile.details!.allowUse=true;
  profile.details!.lists={};
  assert.ok(!profileChoices(profile).some(c=>c.text.includes(snapshot.text)));
  assert.equal(readProfile(initialProfile).websites,undefined);
});
