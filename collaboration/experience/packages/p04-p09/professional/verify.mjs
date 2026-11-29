// Offline configuration check: imports pure product functions and reads fixed evidence.
import './registry.mjs';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {artPreset} from '../../../../../src/shared/art-style/catalog.ts';
import {newArtChoice,artTargets,artApprovalKey,makeArtStyleBlock,makeArtRequestBlock} from '../../../../../src/shared/art-style/recipe.ts';
import {workspaceParameterLibraries} from '../../../../../src/shared/parameter-catalog.ts';
import {referencesOf} from '../../../../../src/shared/configurator.ts';
import {projectProfessionalBlock,resolveProfessionalClaims} from '../../../../../src/background/p06-professional.ts';

const root=new URL('../../../../../',import.meta.url);
const read=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
const unified='collaboration/verification/unified-p06-p11-p03/';
const fixtures=JSON.parse(await readFile(new URL('./slice-cases.json',import.meta.url),'utf8'));
const statuses=['已实现同版验收','部分','缺宿主','缺事务','权限阻塞','远端待验'];
assert.deepEqual(new Set(fixtures.map(row=>row.status)),new Set(statuses));
assert.equal(new Set(fixtures.map(row=>row.caseId)).size,fixtures.length);
for(const row of fixtures){
  for(const key of ['slice','id','input','positive','counterexample','negative','anchor'])assert.ok(row[key],key);
  const anchor=row.anchor.includes('/')?row.anchor:unified+(row.anchor==='workbench.json'?'host/evidence-16b5e91/':'professional/evidence/')+row.anchor;
  await access(new URL(anchor,root));
}

const target={scope:{kind:'single'},draftId:'synthetic-A'};
const claim=(objectId,valueKey)=>({target,owner:'lighting',field:'CR',purpose:'parameterSection',valueKey,level:'professional-or-manual',
  source:{kind:'professional',owner:'lighting',objectId,version:1,contributionKey:'lighting.CR.global'}});
const a=claim('source-A','CR02'), b=claim('source-B','CR02');
const resolve=items=>resolveProfessionalClaims(target,items);
assert.equal(resolve([a,a,b])[0].effectiveSources.length,2);
assert.equal(resolve([b])[0].effectiveSources.length,1);
assert.deepEqual(resolve([]),[]);
assert.equal(resolve([a,claim('source-B','CR03')])[0].decision.state,'choose');
assert.throws(()=>resolve([{...a,target:{...target,draftId:'synthetic-B'}}]),/SCOPE_MISMATCH/);
assert.throws(()=>resolve([a,{...a,source:{...a.source,version:2}}]),/SOURCE_STALE/);

const person={cardId:'synthetic-card',name:'合成人物',versionId:'v1',referenceIds:['synthetic-ref'],description:'合成'};
const context={baseId:'base-A',people:[person]};
const leaf=artTargets(context).find(x=>x.kind==='person'&&x.leaf==='clothing');
const choice=newArtChoice(artPreset('graphite'),'local',leaf);
const block=makeArtStyleBlock(choice);
const token=artApprovalKey(choice,context);
assert.equal(makeArtRequestBlock(block,context,token).id,'art_style');
assert.throws(()=>makeArtRequestBlock(block,context));
assert.throws(()=>makeArtRequestBlock(block,{...context,people:[{...person,versionId:'v2'}]},token));
const updated=structuredClone(choice);
updated.primary.picks.V23='parallel';
assert.throws(()=>makeArtRequestBlock(makeArtStyleBlock(updated),context,token));
assert.equal(projectProfessionalBlock(block,{kind:'single'}).status,'opaque');
const screen=newArtChoice(artPreset('screenprint'),'background',{kind:'background'});
const art=projectProfessionalBlock(makeArtStyleBlock(screen),{kind:'single'});
assert.equal(art.status,'mapped');
assert.ok(art.fields.some(v=>v.key==='V25'&&v.instanceId==='background'));

const dual=(await read(unified+'host/evidence-16b5e91/workbench.json')).promptAndRecipe.recipe;
assert.ok(dual.sameVersionOnBothEntries&&dual.olderVersionRefused&&dual.concurrentVersionAtCommitRefused&&dual.draftTextUnchanged);
assert.equal(dual.version,2);
const mix=(await read(unified+'professional/evidence/mix.json')).cases.mix;
assert.equal(mix.crossOwnerHandoff,false);
const lock=(await read(unified+'professional/evidence/adoption.json')).cases.p06;
assert.equal(lock.afterOwnerUndo.locked,true);
assert.equal(lock.afterOwnerUndo.manual,lock.manualText);
assert.equal(lock.afterOwnerUndo.paragraphId,lock.paragraphId);

const guides=(await read('collaboration/specifications/pose-expression/sources-and-figures.json')).figures;
const seen=new Set();
let presetLinks=0,optionLinks=0;
for(const [id,lib] of Object.entries(workspaceParameterLibraries)){
  for(const preset of lib.presets){
    for(const ref of referencesOf(preset)){
      presetLinks++;
      assert.equal(id,'pose_expression');
      const path='src/assets/'+ref.src;
      const record=guides.find(g=>g.path===path&&g.presets.includes(preset.id));
      assert.ok(record,path+' '+preset.id);
      assert.ok(record.inAppDisplay&&record.modelUse.includes('未接入'));
      await access(new URL(path,root));
      seen.add(path);
    }
  }
  optionLinks+=lib.variables.flatMap(v=>v.options).flatMap(referencesOf).length;
}
assert.equal(seen.size,28);
assert.equal(optionLinks,0);
for(const leaf of ['spatial-media.webp','local-effects.webp'])await access(new URL('src/assets/visual-effects/'+leaf,root));
const media=await read(unified+'professional/evidence/artifacts.json');
for(const row of media.localWebP){
  const bytes=await readFile(new URL('src/ui/'+row.src,root));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256);
}
assert.ok(media.firstEightReferences.every(r=>!r.bundle&&!r.modelInput&&!r.defaultSelected));
console.log(JSON.stringify({fixtureRows:fixtures.length,slices:new Set(fixtures.map(r=>r.slice)).size,statuses,
  posePresetReferenceLinks:presetLinks,poseUniqueGuides:seen.size,optionReferenceLinks:optionLinks,effectComparisonSheets:2,
  lookMedia:media.localWebP.length,sameTemplate:dual,artOldApprovalRefused:true,lockedTextPreserved:true},null,2));
