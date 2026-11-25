import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeSnapshot,snapshotReferences,generationPrompt,identitySnapshot} from '../src/shared/domain';
import {normalizeModificationReferences} from '../src/shared/requirements';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {CharacterCard,Creation,ModificationReference} from '../src/shared/types';
import {modificationError,visualInputCount} from '../src/ui/ModificationEditor';

const card:CharacterCard={id:'person',name:'人物',description:'',tags:[],sourceIds:['face'],mainSourceId:'face',referenceAssetIds:['face','portrait'],versions:[{id:'v',assetId:'portrait',confirmed:true,createdAt:1}],activeVersionId:'v',createdAt:1,updatedAt:1};
const parent:Creation={id:'parent',assetId:'result',jobId:'previous',createdAt:1,prompt:'原有场景',actualReferenceIds:['face','portrait'],snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'原有场景',sourceId:'sample',initialSourceId:'sample',identity:identitySnapshot(card),variables:{},preserve:[]}};
const references=(count:number):ModificationReference[]=>Array.from({length:count},(_,i)=>({assetId:'detail-'+i,instruction:'服装细节 '+i}));

for(const continued of [false,true])for(const mode of ['prompt','reference'] as const)test(`${continued?'continuation':'creation'} ${mode} allows all 99 visual inputs and rejects 100 before submission`,()=>{
 const baseCount=mode==='reference'?3:2;
 const request={kind:'generate' as const,mode,sourceId:'sample',prompt:'新场景',characterId:'person',...(continued?{parentCreationId:'parent'}:{})};
 const snapshot=makeSnapshot({...request,modificationReferences:references(99-baseCount)},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]);
 const ids=snapshotReferences(snapshot);assert.equal(ids.length,99);assert.equal(ids.at(-1),'detail-'+(98-baseCount));assert.match(generationPrompt(snapshot),/第99张图是修改参考/);
 assert.equal(ids.includes(continued?'result':'sample'),mode==='reference');assert.equal(snapshot.count,1);
 assert.throws(()=>makeSnapshot({...request,modificationReferences:references(100-baseCount)},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]),/最多.*99.*参考/);
});

test('local edit permits its base image and 98 attachments without reintroducing historical identity inputs',()=>{
 const request={kind:'generate' as const,operation:'edit' as const,parentCreationId:'parent',modifications:'只更换指定服装'};
 const snapshot=makeSnapshot({...request,modificationReferences:references(98)},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]);
 assert.deepEqual(snapshotReferences(snapshot),['result',...references(98).map(r=>r.assetId)]);assert.equal(snapshot.count,1);assert.match(generationPrompt(snapshot),/第99张是局部修改参考/);
 assert.throws(()=>makeSnapshot({...request,modificationReferences:references(99)},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]),/最多.*99.*参考/);
});

test('attachment normalization preserves 99 entries and rejects a hundredth or a repeated attachment',()=>{
 const refs=references(99);assert.deepEqual(normalizeModificationReferences(refs),refs);assert.throws(()=>normalizeModificationReferences(references(100)),/99/);
 assert.throws(()=>normalizeModificationReferences([refs[0],refs[0]]),/重复/);
});

test('the displayed budget counts repeated roles exactly as transmitted and reports duplicate attachment entries',()=>{
 const base=['same','same'],refs=[{assetId:'same',instruction:'衣服'},...references(96)];
 const snapshot=makeSnapshot({kind:'generate',mode:'reference',sourceId:'same',characterId:'person',prompt:'photo',modificationReferences:refs},[{...card,sourceIds:['same'],mainSourceId:'same',referenceAssetIds:['same'],versions:[]}],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.equal(visualInputCount(base,refs),99);assert.equal(snapshotReferences(snapshot).length,99);assert.deepEqual(snapshotReferences(snapshot).slice(0,3),['same','same','same']);
 assert.equal(modificationError('',refs,base),'');assert.match(modificationError('',[...refs,{assetId:'extra',instruction:'细节'}],base),/99/);
 assert.match(modificationError('',[refs[0],refs[0]],[]),/重复/);
});
