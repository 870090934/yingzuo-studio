import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {generationPrompt,makeSnapshot,reversePrompt,snapshotReferences} from '../src/shared/domain';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {JobManager} from '../src/background/jobs';
import {verifyFrozenSend} from '../src/background/look-generation';
import {Store} from '../src/background/store';
import {exportBackup,importBackup} from '../src/background/backup';
import type {NativeClient} from '../src/background/native';
import type {CharacterCard,CreateRequest,Creation,Job,Snapshot} from '../src/shared/types';

const primary:CharacterCard={
 id:'primary',name:'主卡',tags:[],description:'肤色必须深铜色，发型必须高马尾；重度磨皮；眼线：紫色',
 sourceIds:['face-selected','face-unused'],mainSourceId:'face-selected',referenceAssetIds:['face-selected'],
 versions:[{id:'v1',assetId:'portrait',createdAt:1,confirmed:true}],activeVersionId:'v1',createdAt:1,updatedAt:1
};
const additional:CharacterCard={
 ...primary,id:'additional',name:'附加卡',description:'肤色必须青绿；发型：利落短发',sourceIds:['face-additional'],
 mainSourceId:'face-additional',referenceAssetIds:['face-additional'],versions:[],activeVersionId:undefined
};
const oldWords=/深铜色|高马尾|重度磨皮|紫色|青绿|利落短发/;
const skin={id:'skin_surface',name:'肤质',text:'原生纹理 TX03'};
const inputs={identity:true,source:false,recipe:true,decompose:false,white:false,parameters:[skin]};
const request:CreateRequest={kind:'generate',characterId:primary.id,mode:'prompt',prompt:'街拍配方',inputs,
 preserveFrom:{identity:['人物'],reference:[]}};
function snapshot(change:Partial<CreateRequest>={},cards=[primary,additional],creations:Creation[]=[]){
 return makeSnapshot({...request,...change},cards,DEFAULT_TEMPLATES,DEFAULT_PREFS,creations);
}
function legacySnapshot(){
 const old=snapshot();
 Reflect.deleteProperty(old,'omitCardDescription');
 return old;
}

test('backup restores both generations of frozen card text and their actual attachments',async()=>{
 const source=new Store('purpose-export-'+crypto.randomUUID());
 const target=new Store('purpose-import-'+crypto.randomUUID());
 try{
  await source.seed();
  for(const id of [...primary.sourceIds,'portrait',...additional.sourceIds]){
   const blob=new Blob([id],{type:'image/png'});
   await source.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:blob.size,
    createdAt:1,favorite:false,tags:[],collection:'',blob,thumb:blob});
  }
  await source.put('cards',primary);
  await source.put('cards',additional);
  const current=snapshot({inputs:{...inputs,additionalCardIds:[additional.id]}});
  const old=structuredClone(current);
  delete old.omitCardDescription;
  for(const [id,frozen] of [['current',current],['old',old]] as const){
   await source.put('jobs',{id,groupId:id,kind:'generate',status:'failed',stage:'fixture',
    snapshot:frozen,index:0,createdAt:1,updatedAt:1,resultIds:[]});
  }
  await importBackup(target,await exportBackup(source,DEFAULT_PREFS),'keep');
  for(const [id,frozen] of [['current',current],['old',old]] as const){
   const restored=(await target.get('jobs',id))!.snapshot;
   assert.equal(Object.hasOwn(restored,'omitCardDescription'),id==='current');
   assert.equal(restored.omitCardDescription,frozen.omitCardDescription);
   assert.equal(generationPrompt(restored),generationPrompt(frozen));
   assert.equal(oldWords.test(generationPrompt(restored)),id==='old');
   assert.deepEqual(snapshotReferences(restored),['face-selected','face-additional']);
  }
 }finally{
  await source.close();
  await target.close();
 }
});

test('R05 new identity-only request keeps its actual photo and independent skin setting',()=>{
 const current=snapshot();
 const out=generationPrompt(current);
 assert.deepEqual(snapshotReferences(current),['face-selected']);
 assert.match(out,/保留人物卡：人物/);
 assert.match(out,/原生纹理 TX03/);
 assert.doesNotMatch(out,oldWords);
 assert.equal(current.identity?.description,primary.description);
});

test('R06 explicit photo uses and chosen blocks keep their roles for both participants without deriving card text authorization',()=>{
 const out=snapshot({inputs:{...inputs,additionalCardIds:[additional.id]},preserveFrom:{identity:['人物','发型','肤色'],reference:[]}});
 const prompt=generationPrompt(out);
 assert.deepEqual(snapshotReferences(out),['face-selected','face-additional']);
 assert.match(prompt,/第2至2张图专属于人物2「附加卡」/);
 assert.match(prompt,/保留人物卡：人物、发型、肤色/);
 assert.match(prompt,/分别取自各自的人物卡/);
 assert.match(prompt,/TX03/);
 assert.doesNotMatch(prompt,oldWords);
 assert.equal(out.additionalIdentities?.[0].description,additional.description);
});

test('R07 disabled identity sends no card references, text, or labels; undefined and explicitly empty selections differ',()=>{
 const disabled=snapshot({inputs:{...inputs,identity:false,additionalCardIds:[additional.id]}},
  [{...primary,referenceAssetIds:[]},additional]);
 assert.deepEqual(snapshotReferences(disabled),[]);
 assert.equal(disabled.identity,undefined);
 assert.equal(disabled.additionalIdentities,undefined);
 assert.doesNotMatch(generationPrompt(disabled),/保留人物卡：人物|人物描述（辅助）|附加卡/);
 assert.throws(()=>snapshot({},[{...primary,referenceAssetIds:[]},additional]),/至少选择一张/);
 assert.throws(()=>snapshot({inputs:{...inputs,additionalCardIds:[additional.id]}},[primary,{...additional,referenceAssetIds:[]}]),/至少选择一张/);
 assert.deepEqual(snapshotReferences(snapshot({},[{...primary,referenceAssetIds:undefined},additional])),['portrait']);
});

test('R08 continuing from an earlier creation freezes its identity while a local edit sends only the current base and explicit edit reference',()=>{
 const old=legacySnapshot();
 const parent:Creation={id:'parent',assetId:'current-base',jobId:'old-job',createdAt:1,snapshot:old,prompt:'历史配方',
  effectivePrompt:generationPrompt(old),actualReferenceIds:['face-selected']};
 const historical=structuredClone(parent);
 const current=snapshot({characterId:additional.id,parentCreationId:parent.id},[primary,additional],[parent]);
 assert.equal(current.identity?.cardId,primary.id);
 assert.deepEqual(snapshotReferences(current),['face-selected']);
 assert.doesNotMatch(generationPrompt(current),oldWords);
 const edited=snapshot({operation:'edit',parentCreationId:parent.id,modifications:'只改眼线',
  modificationReferences:[{assetId:'liner-ref',instruction:'只取眼线'}]},[primary,additional],[parent]);
 assert.deepEqual(snapshotReferences(edited),['current-base','liner-ref']);
 assert.doesNotMatch(generationPrompt(edited),/历史配方|深铜色|高马尾|重度磨皮/);
 assert.match(generationPrompt(edited),/第1张是唯一编辑底图/);
 assert.deepEqual(parent,historical);
});

test('old Look frozen instruction still matches its signed historical body and new Look compilation applies current purpose',async()=>{
 const old=legacySnapshot(),oldText=generationPrompt(old),provider=old.provider??'codex';
 assert.match(oldText,oldWords);
 const frozen:Snapshot={...old,frozenLook:{schema:1,required:['portrait-look.v1'],creationKey:'old-key',draftRevision:'old-draft',
  look:{id:'old-look',revision:'1'},shot:{id:'old-shot',revision:'1'},
  person:{id:'old-person',card:{id:primary.id,revision:'1'},displayName:primary.name,identityScope:'face-structure'},
  receiptIds:[],owners:[],adopted:[],ratio:old.ratio,provider,mode:'full',full:oldText,short:oldText,channelText:oldText,
  selectedText:oldText,selectedTextDigest:createHash('sha256').update(oldText).digest('hex'),
  attachments:[{index:1,channel:provider,asset:{id:'face-selected',revision:'1'},role:'identity',
   purposes:['人物'],available:true,contentSha256:'fixture'}]}};
 const before=structuredClone(frozen);
 await verifyFrozenSend(frozen,generationPrompt(frozen));
 assert.deepEqual(frozen,before);
 assert.doesNotMatch(generationPrompt(snapshot()),oldWords);
});

test('explicit retry checks the original native attempt then submits the same legacy body and attachments from the frozen snapshot',async()=>{
 const db=new Store('identity-purpose-'+crypto.randomUUID());
 await db.seed();
 try{
  const old=legacySnapshot(),oldText=generationPrompt(old);
  assert.match(oldText,oldWords);
  const job:Job={id:'old-job',groupId:'old-group',kind:'generate',status:'failed',stage:'执行失败',snapshot:old,index:0,
   createdAt:1,updatedAt:1,resultIds:[],nativeId:'old-attempt',effectivePrompt:oldText};
  await db.put('jobs',job);
  await db.saveAsset({id:'face-selected',kind:'source',name:'选中原照',mime:'image/png',width:1,height:1,size:1,createdAt:1,
   favorite:false,tags:[],collection:'',blob:new Blob(['face-selected']),thumb:new Blob(['thumb'])});
  const events:string[]=[];
  const bridge={
   query:async(id:string)=>{events.push('query:'+id);return {state:'failed',error:'合成失败'};},
   upload:async(blob:Blob)=>blob.text(),
   submit:async(...args:Parameters<NativeClient['submit']>)=>{
    events.push('submit:'+args[0]);
    assert.equal(args[2],oldText);
    assert.deepEqual(args[3],[{key:'face-selected',role:'identity'}]);
    throw Error('合成结束');
   }
  } as unknown as NativeClient;
  const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
  await manager.retry(job.id);
  let saved:Job|undefined;
  for(let i=0;i<100;i++){
   saved=await db.get('jobs',job.id);
   if(saved?.status==='failed'&&saved.nativeId!=='old-attempt')break;
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(saved?.status,'failed');
  assert.equal(saved.error,'合成结束');
  assert.deepEqual(events,['query:old-attempt','submit:'+saved.nativeId]);
  assert.deepEqual(saved.snapshot,old);
 }finally{await db.close();}
});

test('legacy and professional reverse compilers continue using their existing source-only request paths',()=>{
 for(const reverseMode of [undefined,'professional'] as const){
  const requestChange={kind:'reverse' as const,sourceId:'sample',mode:'reference' as const,reverseMode,
   inputs:{...inputs,source:true}};
  const old=snapshot(requestChange);
  const plain=snapshot(requestChange,[{...primary,description:''},additional]);
  assert.equal(reversePrompt(old),reversePrompt(plain));
  assert.doesNotMatch(reversePrompt(old),oldWords);
  if(reverseMode)assert.deepEqual(snapshotReferences(old),['sample']);
 }
});
