// Isolated host authority. Only the fixture host owns its mutation capabilities.
// Materialized draft records and delayed reads cannot rewrite the private archive.
import {isDeepStrictEqual as equal} from 'node:util';
const hosts=new WeakMap();
export function bindHost(ctx,initialProfile){
  if(hosts.has(ctx))throw Error('authority-already-bound');
  let current=Object.freeze([]),profile=structuredClone(initialProfile);
  const highest=new Map(),retired=new Map();
  function retire(id,rev){retired.set(id,Math.max(retired.get(id)??0,rev));}
  function ingest(records){
    const next=structuredClone(records);
    for(const [id,last] of highest){
      if(!next.some(g=>g.grantId===id&&g.status==='active'&&g.grantRev>=last.grantRev))
        retire(id,last.grantRev);
    }
    for(const g of next){
      if(!g.grantId||!Number.isSafeInteger(g.grantRev)||g.grantRev<1)continue;
      const last=highest.get(g.grantId);
      if(g.status!=='active')retire(g.grantId,g.grantRev);
      if(last && last.grantRev===g.grantRev&&!equal(last,g))retire(g.grantId,g.grantRev);
      if(!last||last.grantRev<g.grantRev)highest.set(g.grantId,structuredClone(g));
    }
    current=Object.freeze(next.map(record=>Object.freeze(record)));
  }
  hosts.set(ctx,{
    valid:g=>g.grantRev>(retired.get(g.grantId)??0)&&equal(highest.get(g.grantId),g),
    profile:()=>structuredClone(profile)
  });
  Object.defineProperty(ctx,'grants',{enumerable:true,configurable:false,get:()=>current,set:ingest});
  // Callback retained by the trusted wardrobe editor, never exposed on the draft.
  return (expectedRevision,confirmedProfile)=>{
    if(expectedRevision!==profile.revision||confirmedProfile.id!==profile.id||
       confirmedProfile.revision!==expectedRevision+1||confirmedProfile.person!==profile.person||
       confirmedProfile.shot!==profile.shot||confirmedProfile.shotRev!==profile.shotRev||
       !Number.isSafeInteger(confirmedProfile.wardrobeRev)||confirmedProfile.wardrobeRev<=profile.wardrobeRev||!confirmedProfile.bindings.length||
       new Set(confirmedProfile.bindings.map(f=>f.key)).size!==confirmedProfile.bindings.length)
      throw Error('wardrobe-revision');
    profile=structuredClone(confirmedProfile);
  };
}
export const currentGrant=(ctx,grant)=>hosts.get(ctx)?.valid(grant)===true;
export const currentProfile=ctx=>hosts.get(ctx)?.profile();
