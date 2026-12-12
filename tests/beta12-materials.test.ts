import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MaterialStore, assertSendBudget } from '../electron/material-store';
import { publicAiDiagnostic } from '../electron/ai-service';
import { imageByteSize } from '../shared/materials';

test('posting and company together can send 64 screenshots and 200,000 characters; removing selected screens keeps the body and copied record',()=>{
  const store = new MaterialStore(':memory:');
  const image=(n:number)=>'data:image/jpeg;base64,'+Buffer.from(String(n)).toString('base64');
  const screenshot=(n:number)=>Array.from({length:n},(_,i)=>image(i));
  const posting={title:'Role',sourceUrl:'https://example.com/role',text:'R'.repeat(100000),jobSource:{group:'posting' as const,tag:'Job'}};
  const company={...posting,title:'Company',text:'C'.repeat(100000),jobSource:{group:'reference' as const,tag:'Company'}};
  try {
    const [job]=store.importText('match','job',posting,{coverage:'complete',images:screenshot(33)});
    const ref=store.importText('match','job',company,{coverage:'complete',images:screenshot(32)}).at(-1)!;
    store.update('match',ref.id,ref.revision,true);
    assert.throws(()=>store.manifest('match',true),err=>publicAiDiagnostic(err).code==='AI_MATERIAL_BUDGET');
    store.copySources('match',['letter'],[{id:job.id,revision:job.revision}]);
    const [trimmed]=store.removeScreens('match',job.id,job.revision,[1]);
    assert.equal(trimmed.pages[0].image,image(1));
    assert.equal(trimmed.pages[0].text,posting.text);
    const manifest=store.manifest('match',true);
    assert.deepEqual([manifest.imageCount,manifest.textCount],[64,200000]);
    assert.throws(()=>store.removeScreens('match',job.id,job.revision,[2]), /变化/);
    store.removeScreens('match',trimmed.id,trimmed.revision,trimmed.pages.map(p=>p.number));
    const [resaved]=store.importText('match','job',posting);
    assert.equal(resaved.pages.length,1);
    assert.equal(resaved.pages[0].image,undefined);
    assert.equal(store.manifest('match',true).imageCount,32);
    assert.equal(store.list('letter')[0].pages.length,33);
  } finally {store.close();}
});

test('base64 padding and decoded image byte boundaries are counted exactly',()=>{
  for(const bytes of [0,1,2,3,4,4096]) assert.equal(imageByteSize('data:image/png;base64,'+Buffer.alloc(bytes).toString('base64')),bytes);
  const max=50*1024*1024;
  assert.doesNotThrow(()=>assertSendBudget(32,max,200000));
  assert.doesNotThrow(()=>assertSendBudget(64,max,200000,32));
  assert.throws(()=>assertSendBudget(64,max,200000,31),/超过本次预算/);
  assert.throws(()=>assertSendBudget(65,max,200000,65),/超过本次预算/);
  assert.throws(()=>assertSendBudget(64,max+1,200000,64),/超过本次预算/);
  for(const [images,bytes,chars] of [[33,max,200000],[32,max+1,200000],[32,max,200001]])
    assert.throws(()=>assertSendBudget(images,bytes,chars),/超过本次预算/);
});
