import { basicFields,blankDetails,educationLists,recordLists,workingFields, type Entry, type Field } from './profile-layout';
import { readProfile,type CandidateProfile } from './candidate-profile';

export const importGroups:Record<string,Field[]>={'基本资料':basicFields,...recordLists,...educationLists,'工作条件':workingFields};
export const importScope=(scope:string)=>scope==='整份简历'?Object.keys(importGroups):Object.hasOwn(importGroups,scope)?[scope]:[];
export interface SuggestedRow {section:string; values:Record<string,string>; school?:string}
export function parseSuggestions(raw:string,source:string,scope:string):SuggestedRow[]{
  const rows:unknown=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g,''));
  if(!Array.isArray(rows)||rows.length>150)throw Error('子模型返回的履历格式无效，请重试。');
  const allowed=importScope(scope),normal=(v:string)=>v.replace(/\s+/g,'').toLowerCase(),evidence=normal(source);
  return rows.flatMap(r=>{
    if(!r||!allowed.includes(r.section)||!r.values||typeof r.values!=='object')return [];
    const values:Record<string,string>={};
    for(const f of importGroups[r.section]){
      const v=r.values[f.name];
      if(f.type!=='path'&&f.type!=='image'&&typeof v==='string'&&v.trim()&&v.length<=18000&&evidence.includes(normal(v))&&(!f.options||f.options.includes(v)))values[f.name]=v.trim();
    }
    return Object.keys(values).length?[{section:r.section,values,school:typeof r.school==='string'&&r.school.trim()&&evidence.includes(normal(r.school))?r.school.trim():undefined}]:[];
  });
}
export function mergeSuggestions(profile:CandidateProfile,rows:SuggestedRow[],schoolId:string) {
  const details=structuredClone(profile.details??blankDetails());let count=0;
  function append(list:Entry[],values:Record<string,string>){
    if(list.some(row=>Object.entries(values).every(([k,v])=>row.values[k]===v)))return;
    list.push({id:crypto.randomUUID(),values});count++;
  }
  for(const r of [...rows].sort((a,b)=>Number(b.section==='教育经历')-Number(a.section==='教育经历'))){
    if(r.section==='基本资料'||r.section==='工作条件'){
      for(const [k,v] of Object.entries(r.values))if(!details.basic[k]){details.basic[k]=v;count++;}
    }else if(Object.hasOwn(educationLists,r.section)){
      const schools=details.lists['教育经历']??=[];
      let school=r.school ? schools.find(s=>s.values['院校名称']===r.school) : schools.find(s=>s.id===schoolId);
      if(!school && r.school){school={id:crypto.randomUUID(),values:{院校名称:r.school}};schools.push(school);}
      if(!school)continue;
      school.children??={};append(school.children[r.section]??=[],r.values);
    }else if(Object.hasOwn(recordLists,r.section))append(details.lists[r.section]??=[],r.values);
  }
  return {profile:readProfile({...profile,details}),count};
}
