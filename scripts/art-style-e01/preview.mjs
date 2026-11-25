import assert from 'node:assert/strict';
import {target,allowed} from './contract.mjs';
import {selectCandidate} from '../../src/shared/art-style/arbitrate.ts';

export const blocked=(reason,detail={})=>({state:'blocked',reason,allowApply:false,keys:[],full:null,short:null,...detail});
export const keyOf=(t,property)=>JSON.stringify(['ArtStyle',t.id,t.region,property]);
export function initial(pkg,c){
 const sc=pkg.scene;
 return {caseId:c.id,draftRevision:sc.draftRevisions[c.id],entries:structuredClone(c.entries),picks:structuredClone(c.initialSelections),
  active:[...sc.activeTargets],revisions:Object.fromEntries(sc.targets.map(t=>[t.ref,t.revision])),cards:Object.fromEntries(sc.targets.filter(t=>t.characterRevision).map(t=>[t.ref,t.characterRevision])),
  relations:structuredClone(sc.effectiveRelations),winners:{},operands:{},mode:'by-target',excluded:[],excludedSuggestions:[],
  grants:{},revoked:[],textDisabled:false,pendingTargets:[],draft:{handWritten:sc.handWritten,locks:structuredClone(sc.ownerLocks),blocks:{}},
  draftVersion:0,receipts:{},tasks:structuredClone(sc.taskStateFixtures[c.id]??[]),events:[]};
}
export function scopeName(t){
 const region={border:'边框',grid:'网格','internal-seam':'内部接缝','outer-edge':'外缘',surface:'表面','wash-edge':'洗色边','hand-back':'手背','visible-segments':'可见段',eyes:'眼部'}[t.region];
 const obj={person:'人物 ',object:t.label==='X'?'物件 ':'',background:'背景 ',region:'版面',layout:'版面',cell:'版面'}[t.kind]??'';
 return (['layout','cell','region'].includes(t.kind)?obj:obj+t.label)+(region??(t.region==='*'?'':t.region));
}
export function currentGrants(s){
 return Object.entries(s.grants).filter(([id,g])=>!s.revoked.includes(id)&&g.draftRevision===s.draftRevision&&
  (!g.personRef||(s.active.includes(g.personRef)&&s.revisions[g.personRef]===g.personRevision&&s.cards[g.personRef]===g.characterRevision)));
}
export function put(pkg,s,row){
 const o=pkg.opts.get(row.optionId);assert.ok(o,'unknown option '+row.optionId);
 const matches=p=>p.entryId===row.entryId&&pkg.opts.get(p.optionId).typedMeaning.property===o.typedMeaning.property&&(
  p.target===row.target||o.variableId==='V27'||p.target==='scene-bound-targets'&&target(pkg.scene,p.target).some(t=>t.id===target(pkg.scene,row.target)[0].id));
 // Keep siblings when overriding one leaf of a compound projection.
 s.picks=s.picks.flatMap(p=>!matches(p)?[p]:p.target==='scene-bound-targets'&&p.target!==row.target?
  target(pkg.scene,p.target).filter(t=>t.id!==target(pkg.scene,row.target)[0].id).map(t=>({...p,target:t.label})):[]);
 s.picks.push(row);
}
export function sourceFor(pkg,s,id,scope){
 const o=pkg.opts.get(id),property=o.typedMeaning.property;
 const candidates=s.entries.filter(e=>allowed((e.kind==='fixture'?pkg.virtual:pkg.presets).get(e.presetId)).has(id));
 const t=target(pkg.scene,scope)[0];
 const existing=candidates.filter(e=>s.picks.some(p=>p.entryId===e.entryId&&pkg.opts.get(p.optionId).typedMeaning.property===property&&
  target(pkg.scene,p.target).some(a=>a.id===t.id)));
 const valid=existing.length?existing:candidates;assert.equal(valid.length,1,'ambiguous or unavailable source '+id);return valid[0].entryId;
}
function scopedText(scene,t){
 if(t.kind==='cell'){
  const grid=scene.targets.find(x=>x.ref===t.id).grid;
  const [,r,c]=/^r(\d+)c(\d+)$/.exec(t.region);
  return (c==1?'左':c==grid.columns?'右':'中')+(r==1?'上':r==grid.rows?'下':'中')+'格（'+t.region+'）';
 }
 return scopeName(t);
}
export function preview(pkg,s){
 const {scene,opts}=pkg,byKey=new Map(),conditions=new Set(),denied=[],projection=[];
 let denial,approvedText=null;const subs=[];
 for(const pick of s.picks){
  let option=opts.get(pick.optionId);
  const entry=s.entries.find(e=>e.entryId===pick.entryId);
  assert.ok(entry&&option,'missing source or option');
  const source=(entry.kind==='fixture'?pkg.virtual:pkg.presets).get(entry.presetId);
  assert.ok(allowed(source).has(option.id),'invalid source option '+option.id);
  for(let t of target(scene,pick.target)){
   let o=option;
   if(!s.active.includes(t.id)||s.revisions[t.id]!==t.revision)return blocked('target-missing-await-rebind');
   const keyKind=t.kind==='person'&&t.region!=='*'?'personRegion':t.kind;
   if(!o.typedMeaning.targetTypes.includes(keyKind)||o.targetConstraint?.kind==='non-person-leaf-only'&&(t.kind==='person'||t.region==='*'))return blocked('option-target-not-allowed');
   const policy=source.selectionRules?.find(r=>r.optionId===o.id&&r.editability==='fixed-preserve');
   if(policy&&scene.targets.find(x=>x.ref===t.id).existingBaseMedium!==policy.requiresExistingMedium)continue;
   const req=o.requiresContext;
   if(req?.owner==='CharacterContext'){
    const wanted={draftRevision:s.draftRevision,personRef:t.id,personRevision:t.revision,characterRevision:s.cards[t.id],leaf:t.region,operation:req.requiredValues.operation};
    const match=Object.entries(s.grants).find(([id,g])=>!s.revoked.includes(id)&&req.match.every(k=>g[k]===wanted[k]));
    projection.push(o.id);
    if(!match){
     const old=Object.entries(s.grants).some(([id,g])=>!s.revoked.includes(id)&&req.match.filter(k=>k!=='characterRevision').every(k=>g[k]===wanted[k]));
     denial=old?'person-grant-character-revision-mismatch':'person-grant-required';denied.push(o.id);continue;
    }
   }
   if(req?.owner==='CreationContext'){
    const approval=currentGrants(s).map(([,g])=>g).find(g=>g.type==='confirm-text'&&g.cellRef===pick.target&&!s.textDisabled);
    if(!approval){subs.push(o.id);o=opts.get('V27.no-type');t=target(scene,'layout')[0];}
    else approvedText=approval.textExact;
   }
   const property=o.typedMeaning.property,k=keyOf(t,property),list=byKey.get(k)??[];
   list.push({entry:entry.entryId,value:o.id,t,property});byKey.set(k,list);
  }
 }
 if(denied.length)return blocked(denial,{blockedOptionIds:denied,effectiveSelectionProjection:projection});
 for(const [k,entry] of Object.entries(s.winners))if(!byKey.get(k)?.some(c=>c.entry===entry))return blocked('winner-removed-reselect');
 const rows=[],winners=[];
 for(const [k,choices] of byKey){
  const c=selectCandidate(choices,s.winners[k]);const [owner,instanceId,leafRegionId,property]=JSON.parse(k);
  const key={owner,instanceId,leafRegionId,property};
  if(!c)return blocked('same-key-unresolved',{conflict:{...key,entries:choices.map(c=>c.entry)}});
  if(s.winners[k])winners.push({...key,entryId:c.entry});
  rows.push({...key,target:c.t,optionId:c.value,source:c.entry,sources:choices.map(v=>({entry:v.entry,option:v.value}))});
 }
 if(!rows.length)return blocked('no-effective-options');
 const subjects=scene.targets.filter(t=>t.kind==='person'&&s.active.includes(t.ref));
 const lines={full:[],short:[]};
 const layers=Object.fromEntries(Object.entries(s.operands).map(([k,v])=>[k,{'paper-shape':'独立纸形','photo-fragment':'摄影片','base-photo':'摄影底','print-ink':'丝印墨层'}[v.split('/')[1]]]));
 for(const row of rows){
  const o=opts.get(row.optionId),t=row.target,grid=scene.targets.find(x=>x.ref===t.id)?.grid;
  const vars={target:scopedText(scene,t),approvedText,...layers};
  row.phrases={};
  for(const mode of ['full','short']){
   const phrase=o[mode].replace(/\{(\w+)\}/g,(_,key)=>{assert.ok(vars[key],'unbound '+key);return vars[key];});
   const header=o.conditionalPromptRuleIds?.length?'丝印表现，':o.typedMeaning.value?.kind==='relief-cut'?'木刻刀法，':'';
   row.phrases[mode]=header+(grid&&o.typedMeaning.property==='spatialExpression'?grid.columns+'列'+grid.rows+'行，':'')+phrase;lines[mode].push(row.phrases[mode]);
   if(approvedText&&o.requiresContext?.owner==='CreationContext')lines[mode].push('其余格保持无新增文字');
   if(o.id==='V05.transparent-watercolor')lines[mode].push('保留原器形、接触关系和配色');
   if(o.id==='V05.graphite')lines[mode].push('保留'+scopedText(scene,t)+'原有形体');
  }
  for(const id of o.conditionalPromptRuleIds??[]){
   const rule=pkg.library.conditionalPromptRules.find(r=>r.id===id);assert.ok(rule);
   const relations=s.relations.filter(r=>r.kind===rule.conditions.relation&&r.from===t.id+'/'+t.region);
   if(relations.some(r=>!scene.targets.some(p=>p.ref===r.to.split('/')[0]&&p.protected?.includes(r.to.split('/')[1]))))return blocked('unsafe-boundary');
   if(relations.some(r=>subjects.some(p=>r.to.startsWith(p.ref+'/'))))conditions.add(id);
  }
 }
 for(const id of conditions){const rule=pkg.library.conditionalPromptRules.find(r=>r.id===id);for(const mode of ['full','short'])lines[mode].push(rule[mode]);}
 for(const p of subjects){
  lines.full.push('保留人物 '+p.alias+' 的身份、脸型及已指定妆服'+(p.protected.includes('black-coat')?'（黑外套）':'')+'；其余区域沿用写实摄影表现');
  lines.short.push(p.alias+' 保留脸型与原妆服，其他区域沿用写实摄影');
 }
 return {state:'preview-ready',allowApply:true,keys:rows,full:lines.full.join('。')+'。',short:lines.short.join('；')+'。',
  conditionalPromptRuleIds:[...conditions],winners,approvedText,suppressed:subs};
}
