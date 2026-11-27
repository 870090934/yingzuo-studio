import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';

const unknown=reason=>({state:'unknown',reason});
const value=(field)=>({state:'value',value:field});
const serialized=input=>JSON.stringify(input,(_key,item)=>
 item&&typeof item==='object'&&!Array.isArray(item)?
  Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const digest=input=>createHash('sha256').update(serialized(input)).digest('hex');

function projectArchivedReferences(record, currentAccess, originalRequest){
 return record.actualReferenceIds?.map((id,index)=>{
  const position=index+1;
  if(!currentAccess.canViewReference(id))return {position,state:'redacted'};
  const sent=originalRequest && record.jobId && record.originalRequestId &&
   originalRequest.jobId===record.jobId && originalRequest.requestId===record.originalRequestId
   ? originalRequest.references.find(reference=>reference.id===id)
   : undefined;
  return {position,id,source:'archived_selection',
   upload:sent?.upload?value(sent.upload):unknown('缺少同一原请求的逐图上传记录'),
   channelUse:sent?.channelUse?value(sent.channelUse):unknown('缺少同一原请求的逐图用途记录')};
 });
}

function projectFrozen(record,currentAccess,selection,originalRequest){
 if(!currentAccess.canView(record.id))throw Error('creation access unavailable');
 const s=record.snapshot;
 const candidates={
  composition:typeof record.effectivePrompt==='string'?
   {form:'effective',text:record.effectivePrompt}:
   typeof record.prompt==='string'?{form:'legacy_recorded',text:record.prompt}:undefined,
  storyboard:s?.storyboard&&{planId:s.storyboard.planId,planRevision:s.storyboard.revision,
   shotId:s.storyboard.shot.id,position:s.storyboard.position},
  generation_options:s?.ratio&&{ratio:s.ratio,provider:s.provider??null},
  profession:s?.inputs?.parameters?.map(block=>({owner:block.id,frozenText:block.text})),
  references:projectArchivedReferences(record,currentAccess,originalRequest),
 };
 const sections=selection.map(key=>({key,value:candidates[key]===undefined?
  unknown('冻结记录缺失此项'):value(structuredClone(candidates[key]))}));
 return {sourceType:'creation',source:{id:record.id,revision:record.revision},
  sections,unknowns:sections.filter(section=>section.value.state==='unknown').map(section=>section.key)};
}

const targetKey=t=>serialized([t.area,t.record.id,t.record.revision,t.owner,t.instanceId,t.field,t.leaf,t.shot]);
function reviewCandidate(current,candidate){
 const visible=new Map(current.map(row=>[targetKey(row.target),row]));
 const groups=new Map();
 for(const row of candidate.rows){
  const key=targetKey(row.target),group=groups.get(key)??[];
  group.push(row);
  groups.set(key,group);
 }
 return [...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([key,rows])=>{
  const {target}=rows[0],live=visible.get(key);
  const sources=[...new Map(rows.flatMap(r=>r.evidence).map(ref=>[serialized(ref),ref])).entries()]
   .sort(([a],[b])=>a.localeCompare(b)).map(([,ref])=>ref);
  const proposals=[...new Map(rows.map(r=>[serialized(r.proposed),r.proposed])).values()];
  const before=live?.before??unknown('当前目标缺少可核实的有效值');
  if(!live)return {target,state:'unknown',before,after:unknown('目标未提供或版本过期'),sources};
  if(live.locked)return {target,state:'locked',before,after:before,sources};
  if(rows.some(r=>r.disposition==='advice'))return {target,state:'advice',before,after:unknown('只有策划建议'),sources};
  if(proposals.length!==1)return {target,state:'conflict',before,after:unknown('同一目标有多个拟值'),sources};
  const after=proposals[0];
  return {target,state:serialized(before)===serialized(after)?'unchanged':'changed',before,after,sources};
 });
}

function preflight(refs,available,userText,limit){
 const pick=r=>available.find(a=>a.record.id===r.record.id&&a.kind===r.kind&&a.source===r.source&&
  a.record.revision===r.record.revision&&a.purposes.includes(r.purpose)&&!a.deleted&&a.canReadText);
 const selected=[];
 const unavailable=[];
 for(const r of refs){
  const allowed=pick(r);
  if(allowed)selected.push({record:r.record,summary:allowed.summary,purpose:r.purpose});
  else unavailable.push(r.record.id);
 }
 const text=serialized({userText,selected});
 const bytes=new TextEncoder().encode(text).length;
 return {selected,unavailable,bytes,attachmentCount:0,outcome:unavailable.length?'incomplete':bytes>limit?'overflow':'within_local_limits'};
}

const fixture={
 id:'creation-7',revision:2,jobId:'job-7',originalRequestId:'request-7',
 effectivePrompt:'原冻结有效正文',prompt:'原候选正文',actualReferenceIds:['selected-1','hidden-2'],
 snapshot:{ratio:'3:4',provider:'codex',inputs:{parameters:[{id:'lighting',text:'冻结的灯层'}]},
  storyboard:{planId:'old-plan',revision:3,shot:{id:'shot-2'},position:2}},
};
const access={canView:id=>id===fixture.id,canViewReference:id=>id==='selected-1'};
const shot={planId:'p',planRevision:8,shotId:'stable-shot'};
const record={id:'workbench',revision:8};
const target={area:'profession',record,shot,owner:'lighting',instanceId:'light-1',field:'EV'};
const second={...target,instanceId:'light-2'};
const source={id:'proposal-1',revision:1};
const candidateRow=(t,v,e=source,disposition='mapped')=>({target:t,proposed:value(v),evidence:[e],disposition});
const current=[{target,before:value(0),locked:false},{target:second,before:value(1),locked:true}];

test('B08 projects actual frozen material from the selected creation and preserves the stable shot',()=>{
 const before=digest(fixture);
 const projection=projectFrozen(fixture,access,['storyboard','composition','references','profession','generation_options']);
 const [story,composition,references,profession,parameters]=projection.sections.map(s=>s.value.value);
 assert.deepEqual(story,{planId:'old-plan',planRevision:3,shotId:'shot-2',position:2});
 assert.equal(composition.text,'原冻结有效正文');
 assert.equal(references[0].source,'archived_selection');
 assert.equal(references[0].upload.state,'unknown');
 assert.equal(references[0].channelUse.state,'unknown');
 assert.deepEqual(references[1],{position:2,state:'redacted'});
 assert.equal(profession[0].frozenText,'冻结的灯层');
 assert.equal(parameters.ratio,'3:4');
 assert.equal(digest(fixture),before);
});

test('B08 accepts per-reference evidence only for the same original request',()=>{
 const record={...fixture,actualReferenceIds:['selected-1','selected-3']};
 const openAccess={...access,canViewReference:()=>true};
 const sendRecord={jobId:'job-7',requestId:'request-7',references:[
  {id:'selected-1',upload:'uploaded',channelUse:'identity'},
  {id:'selected-3',upload:'uploaded'},
 ]};
 const [first,second]=projectArchivedReferences(record,openAccess,sendRecord);
 assert.deepEqual(first.upload,value('uploaded'));
 assert.deepEqual(first.channelUse,value('identity'));
 assert.deepEqual(second.upload,value('uploaded'));
 assert.equal(second.channelUse.state,'unknown');
 for(const offSource of [{...sendRecord,requestId:'retry-7'},{...sendRecord,jobId:'job-8'}]){
  for(const row of projectArchivedReferences(record,openAccess,offSource)){
   assert.equal(row.source,'archived_selection');
   assert.equal(row.upload.state,'unknown');
   assert.equal(row.channelUse.state,'unknown');
  }
 }
});

test('B08 legacy missing values stay unknown and a denied work returns no projection',()=>{
 const legacy={id:fixture.id,revision:1,prompt:'原记录正文'};
 const {sections,unknowns}=projectFrozen(legacy,access,['composition','references','storyboard']);
 assert.deepEqual(sections[0].value,value({form:'legacy_recorded',text:'原记录正文'}));
 assert.deepEqual(unknowns,['references','storyboard']);
 const archived=projectArchivedReferences({...legacy,actualReferenceIds:['selected-1']},access);
 assert.equal(archived[0].upload.state,'unknown');
 assert.throws(()=>projectFrozen(legacy,{...access,canView:()=>false},['composition']),/access unavailable/);
});

test('B11 two surfaces converge on the same sorted semantic rows and same-value contribution group',()=>{
 const before=digest(current);
 const rows=[candidateRow(target,2),candidateRow(second,3),candidateRow(target,2,{id:'proposal-2',revision:1})];
 const panel=reviewCandidate(current,{surface:'suggestions',rows});
 const chat=reviewCandidate(current,{surface:'chat_card',rows:[...rows].reverse()});
 assert.equal(digest(panel),digest(chat));
 assert.equal(panel.length,2);
 assert.deepEqual(panel.map(row=>row.state),['changed','locked']);
 assert.equal(panel[0].sources.length,2);
 assert.equal(digest(current),before);
});

test('B11 conflicts, stale scope and advice receive distinct dispositions',()=>{
 const [conflict]=reviewCandidate(current,{rows:[candidateRow(target,1),candidateRow(target,2)]});
 const [stale]=reviewCandidate(current,{rows:[candidateRow({...target,record:{...record,revision:7}},2)]});
 const [advice]=reviewCandidate(current,{rows:[candidateRow(target,2,source,'advice')]});
 assert.equal(conflict.state,'conflict');
 assert.equal(stale.state,'unknown');
 assert.equal(advice.state,'advice');
});

test('B14 @ uses ID, revision and purpose, keeps image references separate, and exposes unknowns',()=>{
 const picked={kind:'reference_asset',source:'history',record:{id:'image-a',revision:3},purpose:'compare'};
 const catalog=[{...picked,purposes:['compare'],canReadText:true,summary:'同名 · 一张图'},{
  ...picked,record:{...picked.record,id:'image-b'},purposes:['compare'],canReadText:true,summary:'同名 · 另一张图'}];
 const ready=preflight([picked],catalog,'比较当前作品',2000);
 assert.equal(ready.outcome,'within_local_limits');
 assert.equal(ready.attachmentCount,0);
 assert.equal(ready.selected[0].record.id,'image-a');
 const stale=preflight([picked],catalog.slice(1),'比较当前作品',2000);
 assert.deepEqual(stale.unavailable,['image-a']);
 assert.equal(stale.outcome,'incomplete');
 assert.deepEqual(preflight([picked],[{...catalog[0],deleted:true}],'问题',2000).unavailable,['image-a']);
 assert.deepEqual(preflight([picked],[{...catalog[0],purposes:['describe']}],'问题',2000).unavailable,['image-a']);
 assert.equal(preflight([picked],catalog,'比较当前作品',15).outcome,'overflow');
});
