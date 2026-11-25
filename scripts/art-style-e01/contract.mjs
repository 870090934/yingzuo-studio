import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

export const baseline='647074df7ad59f1e47136a9b0687ad5beed92222';
export const research='c2b2d5a6208a90cf69677a815eef9eeb4389a8a8';
const blobs={'art-style-library-d1':'767dc367adcdc7aca8212fbe47375564e453ed17','replay-fixtures-d1':'b4c4a347bd4f7841541be33159ebd53320f58fb8'};
export function readPackage(sha=research){
 assert.equal(sha,research,'unreviewed D1 input');
 function read(name){
  const bytes=readFileSync(new URL('../../tests/fixtures/art-style-r3/'+name+'.json',import.meta.url));
  const oid=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.equal(oid,blobs[name],name+' differs from reviewed Git blob');
  return JSON.parse(bytes.toString('utf8'));
 }
 return {library:read('art-style-library-d1'),fixture:read('replay-fixtures-d1')};
}
export function index(rows,key){
 const map=new Map();
 for(const row of rows){const id=row[key];assert.ok(typeof id==='string'&&id&&!map.has(id),'missing/duplicate '+key+' '+id);map.set(id,row);}
 return map;
}
export function target(scene,ref){
 if(ref==='scene-bound-targets')return scene.requiredBindings[ref].flatMap(x=>target(scene,x));
 const src=scene.targetAliases[ref]??ref;
 const [root,leaf,...extra]=src.split('/'),[id,rev,...more]=root.split('@');
 assert.ok(!extra.length&&!more.length,'invalid target '+ref);
 const t=scene.targets.find(t=>[t.ref,t.alias,t.grid?.id].includes(id));
 assert.ok(t&&(!rev||rev===t.revision),'unknown target revision '+ref);
 const region=leaf??scene.defaultLeafByTarget[t.alias]??'*';
 assert.ok(region==='*'||t.leaves.includes(region)||t.grid?.cellIds.includes(region),'unknown leaf '+ref);
 return [{id:t.ref,revision:t.revision,region,kind:t.grid?(region==='border'?'region':t.grid.cellIds.includes(region)?'cell':'layout'):t.kind,
   label:t.alias,characterRevision:t.characterRevision}];
}
export function sameLeaf(a,b){
 return a.id===b.id&&a.revision===b.revision&&a.region===b.region;
}
function coversLeaf(scene,entry,t){
 return entry.targets.some(ref=>{
  const root=ref!=='scene-bound-targets'&&!(scene.targetAliases[ref]??ref).includes('/');
  return target(scene,ref).some(bound=>sameLeaf(bound,t)||(root&&bound.id===t.id&&bound.revision===t.revision));
 });
}
export function editableAt(pkg,entry,id,scope){
 return entry.kind==='library'&&allowed(pkg.presets.get(entry.presetId)).has(id)&&
  target(pkg.scene,scope).every(t=>coversLeaf(pkg.scene,entry,t));
}
export function allowed(source){return new Set([...(source.editableOptionIds??[]),...source.selections.map(s=>s.optionId)]);}
export function loadPackage(library,fixture){
 assert.equal(library.packageType,'s03-d1-content-handoff');assert.equal(fixture.packageType,'s03-d1-replay-fixtures');
 assert.equal(library.schemaVersion,2);assert.equal(fixture.schemaVersion,2);
 assert.equal(library.baseline.commit,baseline);assert.equal(fixture.baseline,baseline);
 assert.equal(library.libraryVersion,fixture.libraryVersion);assert.equal(library.libraryVersion,'d1-647074d-r3');
 const {scene}=fixture;assert.equal(scene.synthetic,true);assert.deepEqual(scene.initialGrants,[]);assert.deepEqual(scene.initialApprovedText,[]);
 const opts=index(library.options,'id'),controls=index(library.contextControls,'id'),presets=index(library.presets,'presetId'),virtual=index(fixture.fixturePresets,'presetId');
 const variables=index(library.variables,'variableId');index(scene.targets,'ref');index(scene.targets,'alias');
 for(const o of opts.values()){
  assert.ok(!controls.has(o.id)&&variables.has(o.variableId)&&o.id.startsWith(o.variableId+'.'));
  assert.ok(o.emitPrompt===true&&o.typedMeaning.owner==='ArtStyle'&&o.full?.trim()&&o.short?.trim()&&o.visibleCriterion?.trim(),o.id);
 }
 assert.deepEqual([presets.size,opts.size,controls.size,virtual.size,variables.size,library.facets.length],[8,36,3,2,34,9]);
 for(const o of opts.values()){
  if(o.typedMeaning.targetTypes.includes('personRegion')){
   const grant=o.requiresContext;assert.equal(grant?.owner,'CharacterContext',o.id);
   assert.equal(grant.recordType,'currentSubjectGrant');assert.deepEqual([...grant.match].sort(),
    ['characterRevision','draftRevision','leaf','operation','personRef','personRevision']);
   assert.equal(grant.requiredValues.operation,'graphite');assert.equal(grant.onMissingOrRevoked,'block-person-scope');
  }
 }
 assert.deepEqual([...controls.keys()].sort(),['V10.base-subject-protection','V28.approved-text-subset','V28.disabled']);
 assert.deepEqual(opts.get('V27.type-next-to-image').requiresContext.match,['draftRevision','textExact','cellRef']);
 for(const m of controls.values()){
  assert.ok(!opts.has(m.id)&&m.kind==='context-state-mirror'&&m.emitPrompt===false);
  for(const k of ['acceptedAsSelection','acceptedFromImport','canIssueGrant'])assert.equal(m.contextAccess[k],false,m.id+' '+k);
 }
 for(const p of presets.values()){
  assert.ok(!virtual.has(p.presetId)&&p.libraryVersion===library.libraryVersion);
  for(const id of allowed(p))assert.ok(opts.has(id),'invalid editable option '+id);
 }
 const cases=index(fixture.cases,'id');
 assert.deepEqual(fixture.runnerContract.executionOrder,['T01','T02','T03','T04','T05','T06','T07','T08']);
 assert.deepEqual([...cases.keys()].sort(),[...fixture.runnerContract.executionOrder].sort());
 for(const c of cases.values()){
  assert.ok(presets.has(c.presetId));const entries=index(c.entries,'entryId');index(c.steps,'id');
  assert.equal(c.entries.filter(e=>e.layer==='primary').length,1);assert.ok(c.entries.length<=3);
  for(const e of c.entries){
   assert.ok(['library','fixture'].includes(e.kind)&&['primary','secondary'].includes(e.layer));
   const p=(e.kind==='fixture'?virtual:presets).get(e.presetId);
   assert.ok(p&&p.revision===e.presetRevision&&e.libraryVersion===p.libraryVersion&&p.libraryVersion===library.libraryVersion,'invalid source '+e.entryId);
   for(const t of e.targets)target(scene,t);
   if(e.kind==='fixture'){
    assert.equal(p.sourceRule,'explicit-selections-only');assert.equal(p.caseId,c.id);assert.equal(p.layer,e.layer);assert.deepEqual(e.targets,p.targets);
    const project=rows=>rows.map(s=>JSON.stringify([s.target,s.optionId])).sort();
    assert.deepEqual(project(c.initialSelections.filter(s=>s.entryId===e.entryId)),project(p.selections),'fixture projection');
   }
  }
  const seen=new Set();
  for(const s of c.initialSelections){
   const e=entries.get(s.entryId);assert.ok(e&&opts.has(s.optionId),'unknown selection');
   const p=(e.kind==='fixture'?virtual:presets).get(e.presetId);assert.ok(allowed(p).has(s.optionId),'source option '+s.optionId);
   for(const t of target(scene,s.target)){
    assert.ok(coversLeaf(scene,e,t),'outside source '+s.target);
    const kind=t.kind==='person'&&t.region!=='*'?'personRegion':t.kind;
    assert.ok(opts.get(s.optionId).typedMeaning.targetTypes.includes(kind),'invalid initial target '+s.optionId);
    const key=JSON.stringify([e.entryId,t.id,t.region,s.optionId]);assert.ok(!seen.has(key),'duplicate selection '+key);seen.add(key);
   }
  }
 }
 return {library,fixture,scene,opts,controls,presets,virtual};
}
