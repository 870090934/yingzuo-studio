// Executed in a fresh Chromium context. All records, PNGs and IDs below are synthetic.
export async function run(){
 const ok=(condition,message)=>{if(!condition)throw Error(message)};
 const equal=(a,b,message)=>ok(JSON.stringify(a)===JSON.stringify(b),message+' '+JSON.stringify({a,b}));
 const value=result=>{ok(result.ok,'Rejected '+result.reason);return result.value};
 const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('');
 const txt=new TextEncoder();
 const db=(api,tag)=>new api.Store('ga41-'+tag+'-'+crypto.randomUUID());
 async function state(store){
  const result={};
  for(const name of ['assets','images','cards','templates','jobs','creations','meta']){
   const rows=await store.all(name);
   result[name]=name==='images'?await Promise.all(rows.map(async r=>[r.id,await hash(await r.blob.arrayBuffer()),await hash(await r.thumb.arrayBuffer())])):rows;
  }
  return hash(txt.encode(JSON.stringify(result)));
 }
 async function inspect(store){
  const [c,t,j,r]=await Promise.all([store.get('cards','person'),store.get('templates','fixture-template'),store.get('jobs','job-complete'),store.get('creations','finished-photo')]);
  const img=await store.asset('identity'),version=await store.asset('identity-v2'),output=await store.asset('photo');
  return {imageHashes:await Promise.all([img.blob,img.thumb,version.blob,version.thumb,output.blob,output.thumb].map(async b=>hash(await b.arrayBuffer()))),
   card:{id:c.id,name:c.name,main:c.mainSourceId,selected:c.referenceAssetIds,activeVersion:c.activeVersionId,versions:c.versions},
   template:{id:t.id,version:t.version,instruction:t.instruction,count:t.count},job:{id:j.id,status:j.status,group:j.groupId,originalId:j.nativeId,results:j.resultIds},
   history:{id:r.id,asset:r.assetId,job:r.jobId,creator:output.creationId,references:r.actualReferenceIds,sourceVersion:r.snapshot.identity.versionId,
    frozenText:r.effectivePrompt,frozenInput:j.snapshot.prompt,oldRatio:j.snapshot.ratio}};
 }
 const old=db(Original,'old'),next=db(Candidate,'next'),back=db(Original,'back');
 for(const [id,tint,kind] of [['identity','#456789','source'],['identity-v2','#779900','portrait'],['photo','#fabcde','result']]){
  const canvas=new OffscreenCanvas(8,6),ctx=canvas.getContext('2d');ctx.fillStyle=tint;ctx.fillRect(0,0,8,6);
  const blob=await canvas.convertToBlob({type:'image/png'}),thumb=await canvas.convertToBlob({type:'image/webp'});
  await old.saveAsset({id,name:id,kind,width:8,height:6,mime:'image/png',size:blob.size,createdAt:1,collection:'fixture',tags:[],favorite:false,
   ...(kind==='result'?{creationId:'finished-photo'}:{}),blob,thumb});
 }
 const versions=[{id:'rev1',assetId:'identity',createdAt:1,confirmed:true},{id:'rev2',assetId:'identity-v2',createdAt:2,confirmed:true}];
 const card={id:'person',name:'合成身份',description:'夹具',tags:[],createdAt:1,updatedAt:3,sourceIds:['identity'],mainSourceId:'identity',
  versions,activeVersionId:'rev2',referenceAssetIds:['identity-v2']};
 const template={...Original.DEFAULT_TEMPLATES.find(t=>t.id==='continue-series'),id:'fixture-template',name:'副本模板',version:4,instruction:'在合成背景前靠近一步。',isDefault:false};
 const snapshot={mode:'prompt',ratio:'3:4',count:1,batch:'variants',prompt:'已确认的旧构图',variables:{},preserve:[],
  identity:{cardId:card.id,name:card.name,versionId:'rev2',referenceIds:['identity-v2'],description:''}};
 const task={kind:'generate',id:'job-complete',groupId:'group',status:'done',stage:'已完成',index:0,nativeId:'original-native-id',snapshot,
  resultIds:['photo'],updatedAt:4,createdAt:3,effectivePrompt:'冻结的合成请求'};
 const creation={id:'finished-photo',jobId:task.id,assetId:'photo',createdAt:4,prompt:snapshot.prompt,snapshot,
  effectivePrompt:task.effectivePrompt,actualReferenceIds:['identity-v2']};
 await old.write([{table:'cards',value:card},{table:'templates',value:template},{table:'jobs',value:task},{table:'creations',value:creation}]);
 const prefs=structuredClone(Original.DEFAULT_PREFS);prefs.quick.characterId=card.id;prefs.quick.count=2;prefs.quick.ratio='16:9';
 prefs.quick.provider='codex';prefs.defaultContinueId=template.id;prefs.reverseMode='professional';prefs.generationExtraPrompt='原稿设定';
 const prefView=p=>[p.quick.characterId,p.quick.count,p.quick.ratio,p.quick.provider,p.defaultContinueId,p.reverseMode,p.generationExtraPrompt];
 const expected=await inspect(old),before=await state(old);
 const oldZIP=await Original.exportBackup(old,prefs);
 const first=await Candidate.importBackup(next,oldZIP,'keep');equal(await inspect(next),expected,'候选恢复普通资料');equal(prefView(first.prefs),prefView(prefs),'候选返回偏好');
 const nextBefore=await state(next);
 const second=await Candidate.importBackup(next,oldZIP,'keep');equal(await state(next),nextBefore,'重复 keep 应幂等');equal(prefView(second.prefs),prefView(first.prefs),'重复恢复偏好');
 const corrupt=Candidate.unzipSync(oldZIP);corrupt['images/identity.bin'][0]^=1;
 let corruptError='';try{await Candidate.importBackup(next,Candidate.zipSync(corrupt),'copy')}catch(e){corruptError=e.message}
 ok(corruptError.includes('校验失败'),'候选应拒绝校验失败');equal(await state(next),nextBefore,'损坏备份改变已有副本');
 const candidateZIP=await Candidate.exportBackup(next,first.prefs);
 const rollback=await Original.importBackup(back,candidateZIP,'keep');equal(await inspect(back),expected,'旧程序回读候选 ZIP');equal(prefView(rollback.prefs),prefView(prefs),'回退偏好');
 equal(before,await state(old),'旧副本原表被改变');
 const backBefore=await state(back);
 const secondBack=await Original.importBackup(back,candidateZIP,'keep');equal(await state(back),backBefore,'回退后重复 keep');
 const duplicate=await Original.importBackup(back,candidateZIP,'copy');
 const jobs=await back.all('jobs'),cloned=jobs.find(j=>j.id!==task.id);
 const copied=(await back.all('creations')).find(c=>c.id!==creation.id);
 ok(cloned&&copied&&copied.jobId===cloned.id&&cloned.resultIds.includes(copied.assetId)&&copied.assetId!=='photo','显式另存的任务作品引用错误');
 ok(duplicate.prefs.quick.characterId!==card.id&&cloned.snapshot.identity.cardId===duplicate.prefs.quick.characterId,'显式另存人物与偏好 ID 未重映射');
 ok(await back.asset(cloned.snapshot.identity.referenceIds[0]),'复制人物引用无图');equal(await inspect(back),expected,'另存副本改变已有 ID');
 const g2=await Candidate.createG2Fixture(),tx=g2.host(),preview=value(await tx.preview(g2.plan));
 const op={operationId:'ga41-op',token:preview.token};g2.approve(op);value(await tx.apply(op));ok(value(await tx.check(op.operationId)),'G2 实际回执应存在');
 const g2rows=await g2.store.all('meta');ok(g2rows.some(r=>r.id.startsWith('global-agent:g2:')),'未找到 G2 账本');
 const target2=db(Candidate,'restore-g2');await Candidate.importBackup(target2,await Candidate.exportBackup(g2.store,Candidate.DEFAULT_PREFS),'keep',true);
 const restored2=await target2.all('meta');
 const owners=restored2.filter(r=>r.id.startsWith('parameter-library:')).map(r=>r.id).sort();
 equal(owners,['parameter-library:camera_variation','parameter-library:lighting'],'G2 模块实际资料');
 const restoredDraft=restored2.find(r=>r.id==='portraitLook:workbench:v2')?.value;
 equal(restoredDraft?.prefs.quick.ratio,'3:4','G2 实际采用画幅');
 ok(!restored2.some(r=>r.id.startsWith('global-agent:g2:')),'发现未映射 G2 授权信息');
 const recoveredTx=Candidate.createAgentTransactions(await target2.open(),()=>g2.auth,()=>undefined,()=>100);
 equal(value(await recoveredTx.check(op.operationId)),null,'普通备份恢复后不应伪造 G2 操作回执');
 const g3=await Candidate.createG3Fixture({count:1}),p=value(await g3.host.prepare());
 g3.approve({taskId:p.taskId,scope:p.scope,plan:p.plan,channel:p.channel,assets:p.assetRefs,unit:p.unit,actions:['generate','review'],
  maxOutputs:1,maxAttempts:1,costCeiling:p.unitCost,expiresAt:Date.now()+60000});
 const initial=value(await g3.host.start(p.taskId));const jobId=initial.attempts[0].jobId;
 let completed;for(let i=0;i<400;i++){const j=await g3.db.get('jobs',jobId);if(j.status==='done'){completed=j;break}if(j.status==='failed')throw Error(j.error);await new Promise(r=>setTimeout(r,20));}
 ok(completed,'G3 真实 JobManager 未完成');const id=completed.resultIds[0];
 const originalRecord=await g3.db.asset(id),savedG3=await g3.db.get('meta','agent-g3:task:'+p.taskId);ok(originalRecord&&savedG3,'G3 原作及任务账本');
 const g3ZIP=await Candidate.exportBackup(g3.db,Candidate.DEFAULT_PREFS);
 const third=db(Original,'restore-g3');await Original.importBackup(third,g3ZIP,'keep');
 const restoredJob=await third.get('jobs',jobId),restoredAsset=await third.asset(id),restoredCreation=await third.get('creations',restoredAsset.creationId);
 equal(restoredJob.nativeId,completed.nativeId,'G3 原任务编号');
 equal(restoredCreation.jobId,jobId,'G3 图像关联作业');
 equal(restoredCreation.snapshot.storyboard.shot.id,'shot-01','G3 镜头快照');
 equal(await hash(await restoredAsset.blob.arrayBuffer()),await hash(await originalRecord.blob.arrayBuffer()),'G3 原图像字节');
 ok(!await third.get('meta','agent-g3:task:'+p.taskId),'G3 模拟账本不应出现在普通备份中');
 const result={originalUnchanged:before===await state(old),originalRecordDigest:before,ordinary:expected,retainedPrefs:prefView(rollback.prefs),
  repeatKeep:{unchanged:true,onCandidate:second.counts,onRollback:secondBack.counts},repeatCopy:{protectedOriginal:true,linkedSeparateCopy:true,counts:duplicate.counts},
  corrupt:{error:corruptError,existingTargetUnchanged:true},ordinaryZip:{oldBytes:oldZIP.length,candidateBytes:candidateZIP.length},
  agentBoundary:{g2:{realAppliedReceiptAtSource:true,restoredOwners:owners,restoredDraftRatio:restoredDraft.prefs.quick.ratio,restoredOperationLedger:false},
   g3:{simulatedChannelSubmissions:g3.events.filter(e=>e.kind==='submit').length,actualJobManagerCompletions:1,restoredImageHash:await hash(await restoredAsset.blob.arrayBuffer()),
    preservedOriginalJobAndChannelIds:true,restoredShot:'shot-01',restoredTaskLedger:false}}};
 for(const db of [old,next,back,g2.store,target2,g3.db,third])await db.close();
 return result;
}
