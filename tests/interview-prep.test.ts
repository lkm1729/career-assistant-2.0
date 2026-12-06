import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepSources, suggestExcerpts, resolveExcerpt, readPrepQuestions} from '../shared/interview-prep';
import type {Material} from '../shared/materials';

function sample(id: string, text: string, patch: Partial<Material> = {}): Material {
  return {
    id, revision:'r1', workspace:'interview', purpose:'job', name:id, bytes:0, sha256:'test',
    createdAt:'', status:'ready', selected:true, warnings:[], totalPages:1,
    pages:[{number:2, text, source:'pdf', warnings:[]}], ...patch,
  };
}
test('interview evidence comes from current selected job sources and stays verbatim', () => {
  const items = [
    sample('annual','Our mission is to help commuters. Our strategy prioritises accessibility.',{sourceUrl:'https://example.com/report'}),
    sample('role', 'Python is required for this role. SQL is preferred.',{jobSource:{group:'posting',tag:''}}),
    sample('cv','Our mission is a private phrase.',{purpose:'resume'}),
    sample('off','Our strategy is unchecked.',{selected:false}),
    sample('other','Our mission is on another page.',{workspace:'letter'}),
    sample('failed','Our mission is in a failed parse.',{status:'failed'}),
  ];
  const sources=prepSources('',items);
  assert.deepEqual(sources.map(s=>s.id),['annual','role']);
  const picks=suggestExcerpts(sources);
  assert.equal(picks.find(p=>p.layer==='company')?.quote,'Our mission is to help commuters.');
  assert.equal(picks.find(p=>p.layer==='strategy')?.quote,'Our strategy prioritises accessibility.');
  assert.deepEqual(picks.filter(p=>p.layer==='role').map(p=>p.quote),['Python is required for this role.','SQL is preferred.']);
  for (const pick of picks) {
    const source=resolveExcerpt(pick,sources)!;
    assert.equal(source.page,2);
    assert.ok(source.text.includes(pick.quote));
    assert.equal(resolveExcerpt(pick,[]),undefined);
    const revised=sources.map(s=>({...s,text:'Different text'}));
    assert.equal(resolveExcerpt(pick,revised),undefined);
  }
});
test('manual job text has its own source and shortlist limits are validated',()=>{
  const sources=prepSources('我们的核心业务是研发电池。',[]);
  const pick=suggestExcerpts(sources)[0];
  assert.equal(pick.quote,'我们的核心业务是研发电池。');
  const saved={...pick,question:'团队如何听取客户反馈？'};
  assert.deepEqual(readPrepQuestions([saved]),[saved]);
  assert.throws(()=>readPrepQuestions(Array(5).fill(saved)));
  assert.throws(()=>readPrepQuestions([{...saved,quote:''}]));
});
