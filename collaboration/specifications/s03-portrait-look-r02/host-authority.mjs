// Isolated host authority. Only the fixture host owns its mutation capabilities.
// Materialized draft records and delayed reads cannot rewrite the private archive.
import {isDeepStrictEqual as equal} from 'node:util';
const hosts=new WeakMap();
export function bindHost(ctx,initialProfile){
  if(hosts.has(ctx))throw Error('authority-already-bound');
  let current=Object.freeze([]),profile=structuredClone(initialProfile);
  const highest=new Map(),retired=new Map();
  // The publisher capability belongs to this host. The transport can deliver
  // authentic messages out of order, but cannot create or edit their payloads.
  const issued=new WeakMap(),history=new Map();
  const pending=new Map();
  let version=0,gapEpoch=0;
  function grantEnvelope(sequence,kind,payload){
    const envelope=Object.freeze({});
    issued.set(envelope,structuredClone({sequence,kind,payload}));
    return envelope;
  }
  function readGrant(envelope){
    const message=issued.get(envelope);
    if(!message)throw Error('grant-source');
    const {sequence,kind,payload}=message;
    if(!Number.isSafeInteger(sequence)||sequence<1)throw Error('grant-version');
    if(sequence<=version){
      if(!equal(history.get(sequence),message))throw Error('grant-version-conflict');
      return sequence===version?'duplicate':'stale';
    }
    // A gap could contain a withdrawal. The host must replay the missing event.
    const queued=pending.get(sequence);
    if(queued&&!equal(queued,message))throw Error('grant-version-conflict');
    if(sequence!==version+1){
      if(!queued){
        if(!pending.size)gapEpoch++;
        pending.set(sequence,message);
      }
      throw Error('grant-version-gap');
    }
    if(kind==='revoke'){
      const {grantId,grantRev}=payload;
      if(!highest.has(grantId)||highest.get(grantId).grantRev!==grantRev)
        throw Error('grant-revoke-revision');
      retired.set(grantId,grantRev);
      current=Object.freeze(current.filter(g=>g.grantId!==grantId));
    }else if(kind==='snapshot'){
      if(!Array.isArray(payload))throw Error('grant-incomplete-snapshot');
      const ids=new Set();
      for(const g of payload){
        if(!g||typeof g.grantId!=='string'||!g.grantId.trim()||g.status!=='active'||
          ids.has(g.grantId)||!Number.isSafeInteger(g.grantRev)||g.grantRev<1)throw Error('grant-record');
        ids.add(g.grantId);
        const last=highest.get(g.grantId);
        if(g.grantRev<=(retired.get(g.grantId)??0)||last&&(g.grantRev<last.grantRev||
          g.grantRev===last.grantRev&&!equal(g,last)))throw Error('grant-stale-or-conflicting-record');
      }
      if(current.some(g=>!ids.has(g.grantId)))throw Error('grant-explicit-revoke-required');
      // Commit only after validating every row in the complete snapshot.
      current=Object.freeze(payload.map(g=>Object.freeze(structuredClone(g))));
      for(const g of current)highest.set(g.grantId,g);
    }else throw Error('grant-event-kind');
    history.set(sequence,message);version=sequence;pending.delete(sequence);return 'accepted';
  }
  const factReviews=new Map();
  function reviewCardFact(binding,additionalClaims){
    if(!Array.isArray(additionalClaims)||additionalClaims.some(x=>typeof x!=='string'||!x.trim()))throw Error('card-fact-scope');
    factReviews.set(binding,Object.freeze([...new Set(additionalClaims)]));
  }
  hosts.set(ctx,{
    syncedEpoch:()=>{
      if(pending.size)throw Error('grant-sync-pending');
      return gapEpoch;
    },
    cardClaims:key=>factReviews.get(key),
    valid:g=>g.grantRev>(retired.get(g.grantId)??0)&&equal(highest.get(g.grantId),g),
    profile:()=>structuredClone(profile)
  });
  Object.defineProperty(ctx,'grants',{enumerable:true,configurable:false,get:()=>current});
  // Callback retained by the trusted wardrobe editor, never exposed on the draft.
  function publishProfile(expectedRevision,confirmedProfile){
    if(expectedRevision!==profile.revision||confirmedProfile.id!==profile.id||
       confirmedProfile.revision!==expectedRevision+1||confirmedProfile.person!==profile.person||
       confirmedProfile.shot!==profile.shot||confirmedProfile.shotRev!==profile.shotRev||
       !Number.isSafeInteger(confirmedProfile.wardrobeRev)||confirmedProfile.wardrobeRev<=profile.wardrobeRev||!confirmedProfile.bindings.length||
       new Set(confirmedProfile.bindings.map(f=>f.key)).size!==confirmedProfile.bindings.length)
      throw Error('wardrobe-revision');
    profile=structuredClone(confirmedProfile);
  }
  return {grantEnvelope,readGrant,publishProfile,reviewCardFact};
}
export const reviewedCardClaims=(ctx,key)=>hosts.get(ctx)?.cardClaims(key);
export const currentGrant=(ctx,grant)=>hosts.get(ctx)?.valid(grant)===true;
export const currentProfile=ctx=>hosts.get(ctx)?.profile();
export function syncedGrantEpoch(ctx){
  const host=hosts.get(ctx);
  if(!host)throw Error('grant-source');
  return host.syncedEpoch();
}
