import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyWebLayout} from '../electron/vacancy-helper';
import {MaterialStore,materialContent} from '../electron/material-store';
import {layoutScreens} from '../shared/vacancy-layout';

test('model layout preserves source words, supports nested headings and bullets, and rejects ambiguous anchors',()=>{
  const body='Job title\nCompany profile\nWhat we do\nPrepare reports. Deliver talks.\nPay: $600–800.';
  const output=applyWebLayout(body,JSON.stringify({blocks:[
    {line:1,kind:'title'},{line:2,kind:'heading'},{line:3,kind:'subheading'},
    {line:4,kind:'bullet'},{line:4,kind:'bullet',start:'Deliver talks.'},
  ]}));
  assert.equal(output,'# Job title\n\n## Company profile\n\n### What we do\n- Prepare reports. \n- Deliver talks.\nPay: $600–800.');
  for(const block of [{line:20,kind:'title'},{line:4,kind:'bullet',start:'.'},{line:4,kind:'unknown'},{line:1,kind:'title',start:'Invented words'}])
    assert.throws(()=>applyWebLayout(body,JSON.stringify({blocks:[block]})));
});

test('long website snapshots retain every local screen while sending a first-to-last selection or the full text only',()=>{
  const db=new MaterialStore(':memory:');
  try{
    const images=Array.from({length:64},(_,n)=>'data:image/jpeg;base64,'+Buffer.from(String(n)).toString('base64'));
    const pasted={title:'Posting',sourceUrl:'https://example.com/jobs/123',text:'All sections of this job posting.',
      jobSource:{group:'reference' as const,tag:''}};
    db.importText('match','job',pasted,{coverage:'complete',images});
    const [saved]=db.list('match');
    assert.equal(saved.pages.length,64);
    const sampled=layoutScreens(images);
    assert.equal(sampled[0],0);
    assert.equal(sampled.at(-1),63);
    db.update('match',saved.id,saved.revision,true);
    const withImages=db.manifest('match',true);
    assert.equal(withImages.imageCount,64);
    assert.deepEqual(withImages.items[0].pages.map(p=>p.image),sampled.map(n=>images[n]));
    const overLimit = [...images, images[0]];
    assert.equal(layoutScreens(overLimit).length, 64);
    assert.equal(layoutScreens(overLimit).at(-1), 64);
    assert.throws(() => db.importText('match','job',pasted,{coverage:'complete',images:overLimit}));
    const textOnly=db.manifest('match',false);
    assert.equal(textOnly.imageCount,0);
    assert.equal(textOnly.textCount,pasted.text.length);
    assert.equal(materialContent(textOnly).some(part=>part.type==='image_url'),false);
    db.update('match',saved.id,withImages.items[0].revision,false);
    assert.equal(db.manifest('match',true).imageCount,0);
  }finally{db.close();}
});
