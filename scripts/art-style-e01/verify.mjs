import assert from 'node:assert/strict';
import {isDeepStrictEqual as equal} from 'node:util';
import {target} from './contract.mjs';
import {currentGrants,scopeName} from './preview.mjs';

// Semantic features in the research prose. Wording is free; scope and contrary values are checked separately.
const concepts={
 person:/\bA\b/,face:/脸型|脸部|面部/,protectedDress:/妆服|妆造/,photography:/写实|摄影/,scale:/尺度/,overlap:/遮挡|遮住|覆盖/,
 background:/背景/,objectX:/X/,print:/丝印|半色调/,dots:/网点/,spacing:/疏密/,fineDots:/均匀细|等间距/,
 cutoff:/收净/,collage:/裁片|纸形|片材|纸片/,fading:/淡出/,border:/边框/,vine:/鞭线/,bud:/花苞/,stem:/茎叶/,weight:/加重/,constant:/恒宽|恒定线宽/,
 watercolor:/透明水彩/,showThrough:/透底|底层|看清前层/,paperHighlight:/留纸|纸面高光|未覆色纸面/,wet:/湿接渗边/,dry:/干纸/,
 wood:/木刻/,coarse:/粗刀/,fineCut:/细刀|窄细刀/,relief:/留版/,color:/配色|着色/,hand:/手背/,graphite:/石墨/,hatching:/排线/,
 direction:/顺形|顺体面/,parallel:/平行/,tooth:/纸齿/,grid:/网格|模块格/,dimensions:/(两|2)列(三|3)行/,noText:/无字|无新增文字/,
 left:/左上格/,right:/右下格/,copy:/「春」/,layers:/两层/,hard:/硬边/,frayed:/毛边/
};
export function verifyPrompt(expected,actual){
 assert.ok(typeof actual==='string'&&actual.trim()&&!/\{\w+\}/.test(actual));
 const required=Object.keys(concepts).filter(k=>concepts[k].test(expected));assert.ok(required.length>=2);
 for(const k of required)assert.ok(concepts[k].test(actual),'missing prompt concept '+k);
 return required;
}
function containsKey(pkg,rows,wanted){
 const [targetName,opt]=wanted.includes(':')?wanted.split(':'):[null,wanted];
 return rows.some(r=>(opt===r.optionId||opt===r.optionId.split('.')[0])&&(!targetName||
  (targetName==='selected-cell'?r.target.kind==='cell':target(pkg.scene,targetName).some(t=>r.instanceId===t.id&&r.leafRegionId===t.region))));
}
export function observations(pkg,before,after,result,restoreMainState){
 const events=after.events.slice(before.events.length),count=k=>events.filter(e=>e.split(':')[0]===k).length;
 const grants=currentGrants(after,pkg.scene),activeGrants=grants.filter(([,g])=>g.type==='confirm-person-operation');
 const state=result.state,keys=result.keys??[],plan=result.attachmentPlan??(result.allowApply?pkg.scene.sourceRefs.filter(r=>r.checked&&r.role==='source').map((r,i)=>({stage:'single',ordinal:i+1,assetId:r.assetId,role:r.role})):[]),full=result.full??null,short=result.short??null;
 const draftWrites=count('apply')+count('undo');
 const text=state==='preview-ready'?result.approvedText:grants.find(([,g])=>g.type==='confirm-text')?.[1].textExact??null;
 const mismatch=Object.entries(after.winners).some(([,id])=>!after.entries.some(e=>e.entryId===id));
 const protectedSnapshot=s=>({people:s.active.filter(id=>pkg.scene.targets.find(t=>t.ref===id)?.kind==='person'),cards:s.cards});
 return {...result,full,short,keys,attachmentPlan:plan,
  counters:{draftWrites,applies:count('apply'),uploads:count('upload'),submissions:count('submit'),queries:count('query')},
  allowApply:result.allowApply??false,approvedText:text,
  activeGrantCount:activeGrants.length,requires:activeGrants.map(([,g])=>'current-confirmation/'+g.personRef+'@'+g.personRevision+'/'+g.leaf+'/'+g.operation),
  expectedDraftWrites:draftWrites,draftWrites,expectedApplyWrites:count('apply'),expectedUndoWrites:count('undo'),
  expectedApplications:count('apply'),expectedUploads:count('upload'),expectedSubmissions:count('submit'),expectedQueries:count('query'),
  styleReferenceAttachments:plan.filter(r=>r.role==='style'),expectedAttachmentPlan:plan,
  outsideOwnerLock:after.draft.locks[0]?.lockRef,excludedTargets:result.excludedTargets??after.excluded,
  missingWinnerBindingRetained:mismatch,restoreMainState,
  residualOptionRetained:result.residualOptionRetained??result.suppressed?.some(id=>after.picks.some(p=>p.optionId===id))??false,
  personInstanceUnchanged:equal(before.active,after.active),protectionUnchanged:equal(protectedSnapshot(before),protectedSnapshot(after)),
  draftUnchanged:equal(before.draft,after.draft)&&before.draftVersion===after.draftVersion,taskStateUnchanged:equal(before.tasks,after.tasks),
  sessionUnchanged:equal(before,after),approvalStateUnchanged:equal(currentGrants(before,pkg.scene),grants),approvalRecordsUnchanged:equal([before.grants,before.revoked],[after.grants,after.revoked]),
  underlyingApprovalUnchanged:equal(before.grants,after.grants)&&equal(before.revoked,after.revoked),textRestriction:after.textDisabled?'disabled':'current-context',
  checkOriginalTaskOnly:{queries:count('query'),newUploads:count('upload'),newSubmissions:count('submit')}};
}
function verifyHalftoneProjection(pkg,op,actual){
 const [t]=target(pkg.scene,op.target),ids=['V05.screen-ink',op.optionId];
 assert.deepEqual(actual.keys.map(r=>r.optionId).sort(),ids);
 for(const id of ids){
  const opt=pkg.opts.get(id),row=actual.keys.find(r=>r.optionId===id);
  assert.deepEqual([row.owner,row.instanceId,row.target.revision,row.leafRegionId,row.property,row.source],
   ['ArtStyle',t.id,t.revision,t.region,opt.typedMeaning.property,op.entryId]);
  for(const mode of ['full','short']){
   const phrase=opt[mode].replaceAll('{target}',scopeName(t));
   assert.equal(row.phrases[mode],phrase);
   assert.ok(actual[mode].includes(phrase),'missing '+id+' '+mode+' phrase');
   assert.doesNotMatch(actual[mode],concepts.cutoff);
  }
 }
 assert.deepEqual(actual.conditionalPromptRuleIds,[]);
 return ids;
}
export function compare(pkg,expected,actual,op){
 const errors=[],features={};
 if(op?.type==='probe-halftone-context'){
  try{features.halftoneProjection=verifyHalftoneProjection(pkg,op,actual);}
  catch(e){errors.push('halftone projection · '+e.message);}
 }
 for(const [key,value] of Object.entries(expected)){
  try{
   if((key==='full'||key==='short')&&typeof value==='string')features[key]=verifyPrompt(value,actual[key]);
   else if(key==='effectiveKeyAssertions'){
    if(!value.length)assert.equal(actual.keys.length,0);
    for(const id of value)assert.ok(containsKey(pkg,actual.keys,id),'missing '+id);
   }else if(key==='excludedOrAbsent'){
    for(const term of value)for(const t of [actual.full,actual.short])assert.ok(!t?.includes(term),'unexpected '+term);
   }else if(key==='requires')assert.ok(actual.requires.includes(value));
   else if(key==='winner')assert.ok(actual.winners.some(w=>equal(w,value)));
   else assert.deepEqual(actual[key],value);
  }catch(e){errors.push(key+' · '+e.message);}
 }
 if(actual.state==='preview-ready'){
  for(const r of actual.keys)for(const mode of ['full','short']){
   if(!r.phrases?.[mode]||!actual[mode].includes(r.phrases[mode]))errors.push('missing scoped '+mode+' projection for '+r.optionId);
  }
  if(actual.approvedText!==null){
   for(const mode of ['full','short']){
    const literals=[...actual[mode].matchAll(/「([^」]*)」/g)].map(m=>m[1]);
    if(!equal(literals,[actual.approvedText]))errors.push('unauthorized or duplicated copy in '+mode);
   }
  }
 }
 if(actual.state==='blocked'&&(actual.full||actual.short||actual.expectedDraftWrites||actual.expectedUploads||actual.expectedSubmissions))errors.push('blocked state had side effects');
 return {passed:!errors.length,features,errors};
}
