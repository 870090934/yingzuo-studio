import type {MappedOwner,DiffRow} from './global-agent-g2';
import {professionalMixKey,type ProfessionalMixSource,type ProfessionalMixReview} from './professional-mix';

export const groupOwners:readonly MappedOwner[]=['camera_variation','lighting'];
export interface GroupRequest {
  scope:'single'; creationKey:string; draftRevision:number;
  sources:ProfessionalMixSource[]; selected:string[]; resolutions?:Record<string,string>;
}
export interface GroupOrigin {id:string; version:number; role:'main'|'auxiliary'; digest:string}
export interface GroupEffect extends DiffRow {sources:GroupOrigin[]}
export interface GroupChange {
 effectId:string;owner:string;field:string;instanceId?:string;before:string[];after:string[];editorBefore:string[];editorAfter:string[];
 beforeSources:GroupOrigin[];afterSources:GroupOrigin[];ownerRevision:{before:number;after:number};
 generation:{before:number;after:number};blockDigest:{before:string|null;after:string|null};
 preset:{before:string;after:string};ratio?:{before:string;after:string};
}
export type GroupAction='apply'|'undo';
export interface GroupTicket {token:string; intentDigest:string; action:GroupAction; effects:GroupEffect[]; changes:GroupChange[]}
export interface GroupReceipt {
  action:GroupAction; operationId:string; intentDigest:string; creationKey:string; draftRevision:number;
  effects:GroupEffect[]; changes:GroupChange[]; originalOperationId?:string;
}
export const groupFail=(reason:string):never=>{throw Error(reason);};
const safe=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const allKeys=(o:object,keys:string[])=>Object.keys(o).every(k=>keys.includes(k));
export function validateGroupRequest(q:GroupRequest){
  if(!q||q.scope!=='single'||!safe(q.creationKey)||!Number.isSafeInteger(q.draftRevision)||q.draftRevision<0||
    !allKeys(q,['scope','creationKey','draftRevision','sources','selected','resolutions'])||
    !Array.isArray(q.selected)||q.selected.length!==2||new Set(q.selected).size!==2||
    !Array.isArray(q.sources)||!q.sources.length||q.sources.length>8||
    q.sources.filter(s=>s?.role==='main').length!==1||new Set(q.sources.map(s=>s?.id)).size!==q.sources.length)groupFail('NOT_ATOMIC');
  for(const s of q.sources){
    if(!s||!safe(s.id)||!Number.isSafeInteger(s.version)||s.version<1||!['main','auxiliary'].includes(s.role)||
      !allKeys(s,['id','version','role','targets'])||!Array.isArray(s.targets)||!s.targets.length||s.targets.length>2)groupFail('UNMAPPED_SOURCE');
    const keys=s.targets!.map(t=>{
      if(!t||!allKeys(t,['owner','field','instanceId'])||!(t.owner==='camera_variation'&&['aspect_ratio','focal_length'].includes(t.field)||
        t.owner==='lighting'&&['CR','LH'].includes(t.field))||(t.field==='LH'?!safe(t.instanceId):t.instanceId!==undefined))groupFail('UNMAPPED_TARGET');
      return professionalMixKey(t);
    });
    if(new Set(keys).size!==keys.length||keys.some(k=>!q.selected.includes(k)))groupFail('UNMAPPED_TARGET');
  }
  if(q.resolutions!==undefined&&(!q.resolutions||typeof q.resolutions!=='object'||Array.isArray(q.resolutions)||Object.entries(q.resolutions).some(([k,v])=>!q.selected.includes(k)||!safe(v))))groupFail('CONFLICT');
}

/** Only explicitly scoped, currently effective, typed alternatives reach the existing owner compiler. */
export function planProfessionalGroup(q:GroupRequest,view:ProfessionalMixReview,digests:ReadonlyMap<string,string>){
  validateGroupRequest(q);
  if(view.scope.kind!=='workbench'||view.revision!==q.draftRevision)groupFail('STALE');
  if(view.diagnostics.length)groupFail('UNMAPPED_SOURCE');
  const effects=q.selected.map(key=>{
    const row=view.rows.find(r=>r.key===key);
    if(q.resolutions?.[key]&&!row?.options.some(o=>o.id===q.resolutions![key]))groupFail('CONFLICT');
    if(!row||row.status!=='available'||!row.selectedOption)throw Error(row?.status==='same'?'DEPENDENCY':row?.status==='locked'?'LOCKED':'CONFLICT');
    const option=row.options.find(o=>o.id===row.selectedOption)!;
    const sources=option.sources.map(({id,version,role})=>{
      const digest=digests.get(id);
      if(!digest)throw Error('UNMAPPED_SOURCE');
      return {id,version,role,digest};
    });
    return {edit:{...row.target,id:key,optionId:option.id},sources};
  });
  if(!groupOwners.every(owner=>effects.some(e=>e.edit.owner===owner)))groupFail('NOT_ATOMIC');
  return effects;
}
