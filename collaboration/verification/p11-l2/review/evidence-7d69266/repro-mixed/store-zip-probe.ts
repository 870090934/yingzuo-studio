import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {exportBackup,importBackup,readBackup} from '../../../../src/background/backup';
import {categoryGrantId,categoryMaterialKey} from '../../../../src/background/category-reverse-actions';
import {prepareAssetPurge} from '../../../../src/background/asset-retention';
import {updateAssetMetadata} from '../../../../src/background/asset-access';
import {seriesFinalCreationVersion,seriesFinalRequest} from '../../../../src/background/series-final';
import {Store,TABLES} from '../../../../src/background/store';
import {DEFAULT_PREFS} from '../../../../src/shared/defaults';
import {freezeStoryboard} from '../../../../src/shared/storyboard';
import {newStoryboard,storyboardPresets} from '../../../../src/shared/storyboard-presets';

const prefs=DEFAULT_PREFS;
const encode=(bytes:Uint8Array)=>btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join(''));
const sha=async (bytes:Uint8Array|ArrayBuffer)=>
 Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as BufferSource)),byte=>byte.toString(16).padStart(2,'0')).join('');
const stable=(value:any):any=>Array.isArray(value)?value.map(stable):
 value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const equal=(a:any,b:any,label='values')=>check(JSON.stringify(stable(a))===JSON.stringify(stable(b)),label+' differ');
function check(value:any,label:string):asserts value{if(!value)throw Error(label);}
async function reject(job:Promise<unknown>,pattern:RegExp,label:string){
 try{await job;}catch(error){
  const typed=error as (Error & {code?:string})|null|undefined;
  const msg=(typed?.code?typed.code+' ':'')+String(typed?.message??error);
  check(pattern.test(msg),label+' wrong error: '+msg);return msg;
 }
 throw Error(label+' was accepted');
}
const sourceId='l2-source',oldAsset='l2-asset-old',newAsset='l2-asset-new';
const trash='l2-unrelated-trash';
const B_UNKNOWN=/BACKUP_ARCHIVED_REFERENCES_UNKNOWN/;
const B_INVALID=/BACKUP_ARCHIVED_REFERENCES_INVALID/;
const UNKNOWN=/ARCHIVED_REFERENCES_UNKNOWN/;
const INVALID=/ARCHIVED_REFERENCES_INVALID/;

async function asset(id:string,createdAt:number,creationId?:string){
 const canvas=new OffscreenCanvas(3,2), ctx=canvas.getContext('2d')!;
 ctx.fillStyle='rgb('+((id.length*31+createdAt)%255)+','+(id.length*17%255)+',105)';
 ctx.fillRect(0,0,3,2);ctx.fillStyle='#dec8a6';ctx.fillRect(1,0,1,1);
 const blob=await canvas.convertToBlob({type:'image/png'}),thumb=await canvas.convertToBlob({type:'image/webp'});
 return {id,kind:creationId?'result' as const:'source' as const,creationId,createdAt,name:id,
  mime:blob.type,width:3,height:2,size:blob.size,blob,thumb,tags:[],collection:'',favorite:false};
}
async function checkpoint(db:Store){
 return Object.fromEntries(await Promise.all(TABLES.map(async table=>{
  const rows=await db.all(table);
  const normalized=table==='images'?await Promise.all((rows as {id:string;blob:Blob;thumb:Blob}[]).map(async row=>({
   id:row.id,blob:await sha(await row.blob.arrayBuffer()),thumb:await sha(await row.thumb.arrayBuffer()),
  }))):rows;
  return [table,{count:rows.length,sha256:await sha(strToU8(JSON.stringify(stable(normalized))))}];
 })));
}
function zipVariant(bytes:Uint8Array,edit:(manifest:any,files:Record<string,Uint8Array>)=>void){
 const files=unzipSync(bytes), manifest=JSON.parse(strFromU8(files['manifest.json']));
 edit(manifest,files);files['manifest.json']=strToU8(JSON.stringify(manifest));return zipSync(files);
}
async function imageHash(db:Store,id:string){
 const image=await db.get('images',id);check(image,'missing image '+id);return sha(await image.blob.arrayBuffer());
}

type OrdinaryCase='new-keep'|'new-copy'|'remapped-copy'|'kept-attempt-changed'|'kept-task-removed';
type OrdinaryArchive={version:1|2;data:string};

export async function runOrdinaryZipRaces(inputs:OrdinaryArchive[]){
 const cases:Record<string,unknown>={};
 for(const {version,data} of inputs){
  const bytes=Uint8Array.from(atob(data),letter=>letter.charCodeAt(0));
  const sha256=await sha(bytes);
  const {manifest}=await readBackup(bytes);
  equal(manifest.schema,version,'ordinary archive version');
  check(!manifest.seriesFinal,'ordinary archive has formal sidecar');
  const work=manifest.creations.find(creation=>creation.id==='new');
  check(work,'missing archived work');
  const incoming=manifest.jobs.find(job=>job.id===work.jobId);
  check(incoming?.nativeId,'missing archived attempt');
  const patterns:OrdinaryCase[]=['new-keep','new-copy','remapped-copy','kept-attempt-changed','kept-task-removed'];
  for(const pattern of patterns){
   const label='G-04-ordinary-v'+version+'-'+pattern;
   const name='p11-ordinary-'+version+'-'+pattern+'-'+crypto.randomUUID();
   const target=new Store(name),racer=new Store(name);
   try{
    const policy=pattern.endsWith('copy')?'copy':'keep';
    const wasKept=pattern.startsWith('kept');
    const remapped=pattern==='remapped-copy';
    const firstOwner={...incoming,nativeId:'local-original-attempt',status:'failed' as const,stage:'合成的原占号者'};
    if(wasKept||remapped)await target.put('jobs',wasKept?incoming:firstOwner);
    await target.saveAsset(await asset('stable-local-sentinel',28));
    await target.put('meta',{id:'l2-independent-local-meta',value:{unchanged:true}});
    const originalWrite=target.write.bind(target);
    let plannedId='';
    let guardedJobRow=false;
    let racingJob:typeof incoming|undefined;
    let racedCheckpoint:Awaited<ReturnType<typeof checkpoint>>|undefined;
    let calls=0;
    const actor='local-racer-'+version+'-'+pattern;
    target.write=async(ops,awaitAbortEvidence)=>{
     check(++calls===1,'the restore must be planned as one transaction');
     const planned=ops.find(op=>op.table==='jobs'&&(op.value as typeof incoming|undefined)?.nativeId===incoming.nativeId);
     plannedId=wasKept?incoming.id:String((planned?.value as typeof incoming|undefined)?.id??'');
     check(plannedId,'failed to locate actual target job');
     if(remapped)check(plannedId!==incoming.id,'copy did not remap an already occupied original key');
     else equal(plannedId,incoming.id,'direct restored job');
     guardedJobRow=ops.some(op=>op.table==='jobs'&&op.id===plannedId&&!!op.update);
     if(pattern==='kept-task-removed'){
      await racer.remove('jobs',plannedId);
     }else{
      racingJob={...incoming,id:plannedId,nativeId:actor,status:'failed',stage:'规划后另一连接占号',updatedAt:incoming.updatedAt+9};
      await racer.put('jobs',racingJob);
     }
     racedCheckpoint=await checkpoint(racer);
     return originalWrite(ops,awaitAbortEvidence);
    };
    let rejected=false,error:string|undefined;
    try{await importBackup(target,bytes,policy);}
    catch(reason){rejected=true;error=String((reason as Error|null)?.message??reason);}
    finally{target.write=originalWrite;}
    check(racedCheckpoint,'the other connection did not write after planning');
    const after=await checkpoint(target);
    const tableDelta=TABLES.filter(table=>JSON.stringify(after[table])!==JSON.stringify(racedCheckpoint[table]));
    const observed=await target.get('jobs',plannedId);
    const racerPreserved=JSON.stringify(stable(racingJob))===JSON.stringify(stable(observed));
    const fileUnchanged=await sha(bytes)===sha256;
    const ordinaryError=rejected&&/恢复期间|目标.*(变更|变化)|冲突|重新导入/.test(error??'');
    const passed=ordinaryError&&plannedId!==''&&racerPreserved&&!tableDelta.length&&fileUnchanged;
    cases[label]={
     passed,policy,version,inputSha256:sha256,plannedId,originalId:incoming.id,boundWork:work.id,
     actualRemap:remapped,existingJobAtRead:wasKept||remapped,guardedJobRow,rejected,error,
     racerAttempt:racingJob?.nativeId,observedAttempt:observed?.nativeId,
     racerPreserved,tableDelta,fileUnchanged,usedIndependentStoreConnections:true,
    };
   }catch(error){cases[label]={passed:false,error:String((error as Error|null)?.message??error)};}
   finally{await target.close();await racer.close();}
  }

  const preexisting='G-04-ordinary-v'+version+'-incompatible-existing-keep';
  const previousTarget=new Store('p11-ordinary-original-different-'+version+'-'+crypto.randomUUID());
  try{
   const owner={...incoming,nativeId:'local-different-original-attempt'};
   await previousTarget.put('jobs',owner);
   const before=await checkpoint(previousTarget);
   let rejected=false,error:string|undefined;
   try{await importBackup(previousTarget,bytes,'keep');}
   catch(reason){rejected=true;error=String((reason as Error|null)?.message??reason);}
   const after=await checkpoint(previousTarget);
   const tableDelta=TABLES.filter(table=>JSON.stringify(after[table])!==JSON.stringify(before[table]));
   const fileUnchanged=await sha(bytes)===sha256;
   const unchanged=JSON.stringify(stable(await previousTarget.get('jobs',owner.id)))===JSON.stringify(stable(owner));
   cases[preexisting]={passed:rejected&&/恢复期间|目标.*(变更|变化)|冲突|重新导入/.test(error??'')
    &&!tableDelta.length&&fileUnchanged&&unchanged,inputSha256:sha256,version,rejected,error,
    incompatibleOriginalAttempt:owner.nativeId,existingRowPreserved:unchanged,tableDelta,fileUnchanged};
  }catch(error){cases[preexisting]={passed:false,error:String((error as Error|null)?.message??error)};}
  finally{await previousTarget.close();}

  for(const policy of ['keep','copy'] as const){
   const label='G-04-ordinary-v'+version+'-normal-'+policy;
   const target=new Store('p11-ordinary-color-check-'+version+'-'+policy+'-'+crypto.randomUUID());
   try{
    const owner=policy==='keep'?incoming:{...incoming,nativeId:'local-copy-control',stage:'合成的旧任务'};
    await target.put('jobs',owner);
    const restored=await importBackup(target,bytes,policy);
    const actual=await target.get('creations',work.id);
    check(actual,'restored work not found');
    const restoredJob=await target.get('jobs',actual.jobId);
    check(restoredJob,'work lost its restored job');
    equal(restoredJob.nativeId,incoming.nativeId,'bound attempt');
    equal(await target.get('jobs',owner.id),owner,'existing original row preserved');
    if(policy==='copy')check(restoredJob.id!==owner.id,'copy must bind the remapped job');
    else equal(restoredJob.id,owner.id,'keep must bind the compatible existing job');
    equal((await target.all('creations')).length,manifest.creations.length,'remaining ordinary works');
    equal(await sha(bytes),sha256,'raw ZIP unchanged');
    cases[label]={passed:true,version,policy,inputSha256:sha256,work:actual.id,boundJob:restoredJob.id,
     boundAttempt:restoredJob.nativeId,existingRowPreserved:true,counts:restored.counts};
   }catch(error){cases[label]={passed:false,error:String((error as Error|null)?.message??error)};}
   finally{await target.close();}
  }
  const dangling=zipVariant(bytes,archive=>{archive.jobs=archive.jobs.filter((job:any)=>job.id!==incoming.id);});
  const danglingSha256=await sha(dangling);
  for(const policy of ['keep','copy'] as const){
   for(const occupied of [false,true]){
    const label='G-04-ordinary-v'+version+'-missing-job-'+policy+(occupied?'-occupied':'-unknown');
    const target=new Store('p11-ordinary-dangling-'+version+'-'+policy+'-'+crypto.randomUUID());
    try{
     const other={...incoming,nativeId:'local-not-from-this-archive'};
     if(occupied)await target.put('jobs',other);
     const before=await checkpoint(target);
     if(occupied){
      let rejected=false,error:string|undefined;
      try{await importBackup(target,dangling,policy);}
      catch(reason){rejected=true;error=String((reason as Error|null)?.message??reason);}
      const after=await checkpoint(target);
      const tableDelta=TABLES.filter(table=>JSON.stringify(after[table])!==JSON.stringify(before[table]));
      const fileUnchanged=await sha(dangling)===danglingSha256;
      cases[label]={passed:rejected&&/恢复期间|目标.*(变更|变化)|冲突|重新导入/.test(error??'')
       &&!tableDelta.length&&fileUnchanged,version,policy,inputSha256:danglingSha256,rejected,error,tableDelta,fileUnchanged};
     }else{
      await importBackup(target,dangling,policy);
      equal((await target.get('creations',work.id))?.jobId,incoming.id,'missing task coordinate');
      check(!await target.get('jobs',incoming.id),'the import fabricated an unknown task');
      equal(await sha(dangling),danglingSha256,'raw altered legacy ZIP unchanged');
      cases[label]={passed:true,version,policy,inputSha256:danglingSha256,
       historicalWorkRetainsUnresolvedTaskId:true,jobWasNotFabricated:true};
     }
    }catch(error){cases[label]={passed:false,error:String((error as Error|null)?.message??error)};}
    finally{await target.close();}
   }
  }
 }
 return cases;
}

export async function runL2(expectReadableAbort=false){
 const databases:Store[]=[];
 const db=(name:string)=>{const store=new Store('l2-'+name+'-'+crypto.randomUUID());databases.push(store);return store;};
 const report:Record<string,any>={cases:{},archives:{}};
 async function run(name:string,body:()=>Promise<Record<string,unknown>>){
  try{report.cases[name]={passed:true,...await body()};}
  catch(error){report.cases[name]={passed:false,error:String((error as Error).message??error)};}
 }
 async function fixture(name:string){
  const store=db(name), [shot]=freezeStoryboard(newStoryboard(storyboardPresets[0]));
  const coords={planId:shot.planId,shotId:shot.shot.id};
  await store.saveAsset(await asset(sourceId,31));
  for(const [id,assetId,n] of [['old',oldAsset,1],['new',newAsset,2]] as const){
   const snapshot={mode:'reference' as const,ratio:shot.shot.ratio??shot.brief.ratio??'3:4',
    count:shot.total,batch:'series' as const,sourceId,variables:{},preserve:[],storyboard:shot,prompt:'合成镜头 '+id,
    inputs:{source:id!=='old',identity:false,recipe:false,decompose:false,white:false}};
   const job={id:'l2-job-'+id,groupId:'l2-group',snapshot,kind:'generate' as const,status:'done' as const,
    stage:'已完成',index:0,createdAt:n,updatedAt:n,resultIds:[assetId],nativeId:'l2-attempt-'+id};
   const output=await asset(assetId,n,id);
   await store.saveAsset(output);await store.put('jobs',job);
   await store.put('creations',{id,jobId:job.id,assetId,createdAt:n,snapshot,prompt:snapshot.prompt,
    actualReferenceIds:id==='old'?[]:[sourceId]});
  }
  async function select(creationId:string,requestId:string){
   const view:any=await seriesFinalRequest(store,{op:'read',...coords,creationId});
   const command={op:'select',...coords,creationId,requestId,creationVersion:view.candidate.creationVersion,
    expectedReviewRevision:view.reviewRevision};
   return {command,receipt:await seriesFinalRequest(store,command)};
  }
  return {store,coords,select};
 }
 try {
  const base=await fixture('source');
  const v1=await exportBackup(base.store,prefs);
  const first=await base.select('old','l2-first-confirmation');
  const last=await base.select('new','l2-replacement');
  await updateAssetMetadata(base.store,[oldAsset],{deletedAt:100});
  const recycledAt=(await base.store.get('assets',oldAsset))?.deletedAt;
  check(Number.isFinite(recycledAt),'the true recycle action must record a timestamp');
  const v3=await exportBackup(base.store,prefs);
  const category=await fixture('category');
  const categoryId='l2-category-white';
  const categoryImage=await asset(categoryId,35);
  const materialKey=categoryMaterialKey(categoryId,1);
  await category.store.saveAsset(Object.assign(categoryImage,{categoryReverseMaterial:{key:materialKey,referenceOnly:false}}));
  const digest=await sha(await categoryImage.blob.arrayBuffer());
  await category.store.put('meta',{id:materialKey,value:{
   outputId:categoryId,outputRevision:1,outputSetId:'l2-category-set',track:'image',categoryId:'white',
   sourceId,sourceRevision:31,callId:'l2-category-call',attemptId:'l2-category-attempt',digest,
   assetId:categoryId,listed:true,revision:1,grantRevision:1,
  }});
  const grantKey=categoryGrantId(categoryId);
  await category.store.put('meta',{id:grantKey,value:{
   outputId:categoryId,outputRevision:1,sourceId,sourceRevision:31,grantRevision:1,scopes:['archiveExport'],
  }});
  const v2=await exportBackup(category.store,prefs);
  for (const [version,bytes] of [[1,v1],[2,v2],[3,v3]] as const){
   report.archives[version]={bytes:encode(bytes),size:bytes.length,sha256:await sha(bytes)};
   await run('G-04-schema-'+version,async()=>{
    const {manifest}=await readBackup(bytes);
    equal(manifest.schema,version,'ZIP schema');
    equal(manifest.creations.find(row=>row.id==='old')?.actualReferenceIds,[],'explicit empty');
    for(const policy of ['keep','copy'] as const){
     const target=db('format-'+version+'-'+policy);
     await importBackup(target,bytes,policy);
     const creations=await target.all('creations'),old=creations.find(row=>row.createdAt===1);
     check(old,'old creation missing');equal(old.actualReferenceIds,[],'import explicit empty');
     const oldHash=await imageHash(target,old.assetId);
     equal(oldHash,await imageHash(base.store,oldAsset),'imported byte hash');
     if(version===2){
      check((await target.all('meta')).some(row=>row.id.startsWith('categoryReverse:material:'))||
        (await target.all('assets')).some(row=>Boolean((row as any).categoryReverseMaterial)),'category archive missing');
      check(!(await target.all('meta')).some(row=>row.id===grantKey),'archive must not grant export');
     }
    }
    return {schema:version,explicitEmpty:true,keepAndCopy:true,imageHashesVerified:true};
   });
  }
  await run('G-04-formal-keep-receipts-and-exact-replay',async()=>{
   const target=db('formal-keep');
   await importBackup(target,v3,'keep');
   const firstArchived:any=first.receipt,lastArchived:any=last.receipt;
   const selection:any=await seriesFinalRequest(target,{op:'read',...base.coords});
   equal(selection.selection,lastArchived.selection,'current formal selection');
   const before=await checkpoint(target);
   equal(await seriesFinalRequest(target,{op:'check',...base.coords,requestId:first.command.requestId}),firstArchived,'old receipt');
   equal(await seriesFinalRequest(target,first.command),firstArchived,'old request replay');
   equal(await seriesFinalRequest(target,last.command),lastArchived,'last request replay');
   const incompatibleReplay=await reject(seriesFinalRequest(target,{...last.command,requestId:first.command.requestId}),
    /变化|冲突/,'reuse an old request for a different selection');
   await importBackup(target,v3,'keep');
   equal(await checkpoint(target),before,'keep repeat and exact replay');
   equal((await target.get('assets',oldAsset))?.deletedAt,recycledAt,'recycled formal asset');
   equal(await imageHash(target,oldAsset),await imageHash(base.store,oldAsset),'old formal SHA256');
   await reject(prepareAssetPurge(target,oldAsset,{prefs}).then(operations=>target.write(operations)),/引用/,'old formal purge');
   equal(await checkpoint(target),before,'formal purge rejection');
   return {current:lastArchived.selection,oldReceipt:firstArchived.requestId,oldAssetRecycled:true,recycledAt,incompatibleReplay,
    oldReplayKeepsAllTables:true,oldImageSha256:await imageHash(target,oldAsset)};
  });
  await run('G-04-formal-copy-closure-and-own-signature',async()=>{
   const target=db('formal-copy');
   await importBackup(target,v3,'keep');await importBackup(target,v3,'copy');
   const copied=(await target.all('creations')).find(row=>row.snapshot.storyboard?.planId!==base.coords.planId);
   check(copied?.snapshot.storyboard,'copy plan missing');
   const coords={planId:copied.snapshot.storyboard.planId,shotId:copied.snapshot.storyboard.shot.id};
   equal(coords.shotId,base.coords.shotId,'stable shot key');
   const current:any=await seriesFinalRequest(target,{op:'read',...coords});
   check(current.selection,'missing copy pointer');
   const original:any=await seriesFinalRequest(target,{op:'read',...base.coords});
   equal(original.selection,(last.receipt as any).selection,'original pointer');
   check(current.selection.creationId!==original.selection.creationId&&
    current.selection.assetId!==original.selection.assetId&&current.selection.jobId!==original.selection.jobId,'copy identity collision');
   const rows=(await target.all('meta')).filter(row=>row.id.startsWith('seriesFinal:v1:receipt:'+coords.planId+':'));
   equal(rows.length,2,'copied old and current receipts');
   const tableBefore=await checkpoint(target);
   for(const requestId of [first.command.requestId,last.command.requestId]){
    equal(await seriesFinalRequest(target,{op:'check',...coords,requestId}),null,'the original replay key cannot target the copied plan');
   }
   for(const row of rows){
    const {receipt}=row.value as any;
    const c=await target.get('creations',receipt.selection.creationId);
    check(c&&c.jobId===receipt.selection.jobId&&c.assetId===receipt.selection.assetId,'copy receipt points outside closure');
    equal(await seriesFinalCreationVersion(c),receipt.selection.creationVersion,'copy creation version');
    equal(await seriesFinalRequest(target,{op:'check',...coords,requestId:receipt.requestId}),receipt,'copy receipt');
    const {selection}=receipt;
    equal(await seriesFinalRequest(target,{op:'select',...coords,creationId:selection.creationId,
      creationVersion:selection.creationVersion,requestId:receipt.requestId,expectedReviewRevision:selection.reviewRevision-1}),receipt,'copy replay');
   }
   equal(await checkpoint(target),tableBefore,'copy receipt replay');
   equal(await imageHash(target,current.selection.assetId),await imageHash(base.store,newAsset),'copied current image SHA256');
   return {originalPlan:base.coords.planId,copyPlan:coords.planId,stableShot:coords.shotId,
    copiedReceipts:2,canonicalCreationVersion:true,exactReplay:true,originalReplayKeysExcluded:true};
  });
  const shapes=[
   ['missing',(row:any)=>{delete row.actualReferenceIds;},UNKNOWN,B_UNKNOWN],
   ['null',(row:any)=>{row.actualReferenceIds=null;},INVALID,B_INVALID],
   ['string',(row:any)=>{row.actualReferenceIds=sourceId;},INVALID,B_INVALID],
   ['member',(row:any)=>{row.actualReferenceIds=[null];},INVALID,B_INVALID],
  ] as const;
  for(const [label,alter,purgeCode,backupCode] of shapes){
   await run('G-02-G-04-reference-shape-'+label,async()=>{
    const orig=await fixture('shape-'+label), target=db('shape-target-'+label);
    await orig.store.saveAsset(await asset(trash,80));
    await updateAssetMetadata(orig.store,[trash],{deletedAt:90});
    const old=await orig.store.get('creations','old');check(old,'fixture old creation');alter(old);
    await orig.store.put('creations',old);await target.saveAsset(await asset('existing-target',57));
    const before=await checkpoint(orig.store), targetBefore=await checkpoint(target);
    const purge=await reject(prepareAssetPurge(orig.store,trash,{prefs}).then(operations=>orig.store.write(operations)),purgeCode,'archive purge');
    const exp=await reject(exportBackup(orig.store,prefs),backupCode,'archive export');
    const bytes=zipVariant(v1,manifest=>alter(manifest.creations.find((row:any)=>row.id==='old')));
    const inputSha256=await sha(bytes);
    const read=await reject(readBackup(bytes),backupCode,'archive read');
    for(const policy of ['keep','copy'] as const)await reject(importBackup(target,bytes,policy),backupCode,'archive '+policy);
    equal(await sha(bytes),inputSha256,'immutable bad ZIP');
    equal(await checkpoint(orig.store),before,'source DB after rejected purge/export');
    equal(await checkpoint(target),targetBefore,'target DB after rejected imports');
    return {purge,exp,read,inputSha256,sourceAndTargetUnchanged:true};
   });
  }
  await run('G-02-explicit-empty-and-legitimate-nonempty',async()=>{
   const {store}=await fixture('allowed-closure');
   const archivedOnly='l2-history-only';
   await store.saveAsset(await asset(trash,81));await store.saveAsset(await asset(archivedOnly,82));
   const current=await store.get('creations','new');check(current,'missing later archived creation');
   await store.put('creations',{...current,actualReferenceIds:[sourceId,archivedOnly]});
   await updateAssetMetadata(store,[trash,archivedOnly],{deletedAt:91});
   await store.write(await prepareAssetPurge(store,trash,{prefs}));
   check(!await store.get('assets',trash)&&!await store.get('images',trash),'irrelevant recycled candidate remains');
   const before=await checkpoint(store);
   const denied=await reject(prepareAssetPurge(store,archivedOnly,{prefs}).then(operations=>store.write(operations)),/引用/,'referenced only in archival list');
   equal(await checkpoint(store),before,'nonempty precise rejection');
   return {explicitEmptyAllowsOtherGuards:true,referencedAssetRetained:true,denied};
  });
  for(const [label,edit,code] of [
   ['missing-old-receipt',(m:any)=>m.seriesFinal.receipts.shift(),/正式片备份/],
   ['missing-old-asset',(m:any)=>{m.assets=m.assets.filter((row:any)=>row.id!==oldAsset);},/丢失的图片引用|正式片备份/],
   ['missing-old-image',(_m:any,files:any)=>delete files['images/'+oldAsset+'.bin'],/图片校验失败|正式片备份/],
   ['changed-image',(_m:any,files:any)=>{files['images/'+oldAsset+'.bin']=strToU8('synthetic alteration');},/图片校验失败/],
  ] as const){
   await run('G-04-corrupt-'+label,async()=>{
    const target=db('corrupt-'+label);await target.saveAsset(await asset('local-before',53));
    const before=await checkpoint(target),bytes=zipVariant(v3,edit);
    const inputSha256=await sha(bytes),read=await reject(readBackup(bytes),code,'read corrupt');
    for(const policy of ['keep','copy'] as const)await reject(importBackup(target,bytes,policy),code,policy);
    equal(await checkpoint(target),before,'damaged ZIP zero delta');
    equal(await sha(bytes),inputSha256,'damaged ZIP unchanged');
    return {read,inputSha256,allTablesUnchanged:true};
   });
  }
  await run('G-04-real-concurrent-collision',async()=>{
   const target=db('race'), competitor=new Store((target as any).name);
   databases.push(competitor);
   const old=await base.store.get('creations','old');check(old,'missing race creation');
   const actual=target.write.bind(target);
   const expected={...old,prompt:'合成的另一写入者'};
   let raced=false;
   target.write=async (ops,awaitAbortEvidence)=>{
    check(!raced,'Restore unexpectedly used multiple writes');raced=true;
    await competitor.put('creations',expected);
    return actual(ops,awaitAbortEvidence);
   };
   const error=await reject(importBackup(target,v3,'keep'),/目标资料已改变|冲突/,'concurrent claim');
   check(raced,'writer race missing');equal(await target.all('creations'),[expected],'concurrent row preserved');
   for(const table of TABLES.filter(table=>table!=='creations'))equal(await target.all(table),[],'other table '+table);
   return {actualTwoConnections:true,error,otherTablesZero:true};
  });
  await run('G-04-actual-idb-abort-after-put',async()=>{
   const target=db('abort');await target.saveAsset(await asset('abort-sentinel',55));
   const before=await checkpoint(target),put=IDBObjectStore.prototype.put;
   let seen=false,aborted=false;
   IDBObjectStore.prototype.put=function(value:any,key?:IDBValidKey){
    const request=key===undefined?put.call(this,value):put.call(this,value,key);
    if(!seen&&this.transaction.db.name===(target as any).name&&this.name==='images'){
     seen=true;
     request.addEventListener('success',()=>{aborted=true;request.transaction!.abort();},{once:true});
    }
    return request;
   };
   let error:string;
   try{
    const pattern=expectReadableAbort?/资料库事务中断/:/事务中断|ROLLED_BACK|abort|^null$/i;
    error=await reject(importBackup(target,v3,'copy'),pattern,'IDB abort');
    check(seen&&aborted,'fault must occur after a real image put succeeded');
    equal(await checkpoint(target),before,'rollback after put');
   }finally{IDBObjectStore.prototype.put=put;}
   const received=await importBackup(target,v3,'copy');
   equal((await target.all('creations')).length,2,'explicit retry restores complete works');
   equal((await target.all('meta')).filter(row=>row.id.startsWith('seriesFinal:v1:receipt:')).length,2,'explicit retry restores both receipts');
   return {imagePutSucceeded:true,actualAbort:true,error,readableError:error!=='null',allTablesUnchanged:true,
    explicitRetryCompleted:true,retryCounts:received.counts};
  });
  return report;
 }finally{await Promise.all(databases.map(store=>store.close()));}
}

export async function runReviewMixed(base64:string){
 const bytes=Uint8Array.from(atob(base64),character=>character.charCodeAt(0)),inputSha256=await sha(bytes);
 const {manifest}=await readBackup(bytes);
 const originalWork=manifest.creations.find(row=>row.id==='mixed-ordinary-creation');
 check(originalWork&&manifest.schema===3&&manifest.seriesFinal,'v3 mixed closure');
 const incoming=manifest.jobs.find(row=>row.id===originalWork.jobId);
 check(incoming,'v3 incoming ordinary Job');
 const outcomes=[];
 for(const [policy,match] of [['keep',true],['keep',false],['copy',false]] as const){
  const store=new Store('independent-mixed-'+policy+'-'+match+'-'+crypto.randomUUID());
  try{
   const local=match?incoming:{...incoming,nativeId:'local-different-mixed-native',resultIds:[]};
   await store.put('jobs',local);
   const before=await checkpoint(store);
   let result,rejected=false,error;
   try{result=await importBackup(store,bytes,policy);}catch(x){rejected=true;error=String(x?.message??x);}
   const after=await checkpoint(store),works=await store.all('creations');
   const restored=works.find(row=>row.id===originalWork.id);
   const preserved=JSON.stringify(stable(await store.get('jobs',local.id)))===JSON.stringify(stable(local));
   const bound=restored&&await store.get('jobs',restored.jobId);
   const tableDelta=TABLES.filter(table=>JSON.stringify(before[table])!==JSON.stringify(after[table]));
   const condition=match
    ?!rejected&&restored?.jobId===local.id&&preserved&&works.length===3
    :policy==='keep'
    ?rejected&&!tableDelta.length&&preserved&&!restored
    :!rejected&&!!bound&&bound.id!==local.id&&bound.nativeId===incoming.nativeId&&preserved&&works.length===3&&!!result?.counts.creations;
   outcomes.push({policy,match,rejected,error,tableDelta,restoredWorkCount:works.length,localJobPreserved:preserved,
    originalJobId:local.id,restoredJobId:bound?.id,restoredAttempt:bound?.nativeId,actualPass:condition});
  }finally{await store.close();}
 }
 check(inputSha256===await sha(bytes),'original unchanged');
 return {passed:true,inputSha256,outcomes,contractPass:outcomes.every(row=>row.actualPass)};
}
