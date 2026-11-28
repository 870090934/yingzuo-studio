import assert from 'node:assert/strict';

// Only the public workbench transport is used to change the ledger, drafts or Look.
export async function verifyLookOwners({page,sourceId,ok,send,req,read,bind,stage,commit}){
 const rpc=(op,args={})=>ok(page,op,args);
 const run=(op,args={})=>req(page,op,args);
 const card=await rpc('card.save',{card:{name:'隔离复验人物',sourceIds:[sourceId],mainSourceId:sourceId}});
 await rpc('prefs.save',{prefs:{quick:{characterId:card.id,mode:'prompt',ratio:'1:1',count:1,batch:'variants'}}});
 const draft=(await rpc('state')).draft,marker='持续不变的光影 SOURCE-CONTROL';
 const inputs={...draft.inputs,identity:true,source:true,recipe:true,white:false,decompose:false,
  parameters:[{id:'lighting',name:'隔离光影',text:marker}]};
 assert.equal((await rpc('draft.save',{...draft,prompt:'合成人像',promptEdited:true,promptSourceId:sourceId,inputs,expectedDraft:draft})).saved,true);
 const create=name=>run('create',{name,operationId:crypto.randomUUID(),sourceId,scope:{kind:'single'}});
 const para=(action,fields={})=>({kind:'paragraph',intent:{action,...fields}});
 const get=target=>read(page,target);
 async function apply(target,change){
  const v=await get(target),p=await stage(page,v,change),result=await commit(page,v,p,crypto.randomUUID());
  assert.ok(result.ok,result.error);return result.data;
 }
 const pick=(v,owner)=>v.editor.paragraphs.find(p=>p.source.contributionKey===owner);
 const output=async target=>run('output',{target:bind(await get(target))});
 const active=await create('持续光影'),retired=await create('待撤销光影');
 for(const t of [active,retired])await apply(t,para('sync'));
 const base=pick(await get(active),'lighting');
 const remove=async(target,owner)=>{
  const p=pick(await get(target),owner);
  return apply(target,para('remove',{paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision}));
 };
 const dir=await rpc('portraitLook.open',{schema:2});
 const revision=['1',...['camera_variation','photographic_color'].map(o=>dir.context.owners.find(x=>x.owner===o).libraryDigest)].join('.');
 const choice={creationKey:dir.creationKey,look:{id:'integration-camera-color',revision},picked:[],mode:'full'};
 const inspect=c=>rpc('portraitLook.inspect',{schema:2,choice:c});
 async function dispatch(operation,expected){
  const receipt=await rpc('portraitLook.dispatch',{schema:2,operation:{creationKey:dir.creationKey,requestId:crypto.randomUUID(),...operation}});
  assert.equal(receipt.state,expected,JSON.stringify(receipt.reason));return receipt;
 }
 async function adopt(owner){
  const row=(await inspect(choice)).differences.find(x=>x.owner===owner&&x.source==='selection');
  assert.ok(row);const preview=await inspect({...choice,picked:[row.id]});assert.ok(preview.approval);
  return dispatch({action:'apply',approval:preview.approval},'applied');
 }
 const undoLook=r=>dispatch({action:'undo',receiptId:r.receiptId},'undone');
 async function trial(writeLook){
  assert.ok((await output(active)).compiled.includes(marker));
  const removed=await remove(retired,'lighting');
  const undo={kind:'undo',originalOperationId:removed.operationId},v=await get(retired),old=await stage(page,v,undo);
  const receipt=await writeLook();
  const expired=await commit(page,v,old,crypto.randomUUID());assert.equal(expired.error,'STALE_PREVIEW');
  assert.ok((await output(active)).compiled.includes(marker));
  await apply(retired,undo);
  const recovered=pick(await get(retired),'lighting');
  assert.equal(recovered.state,'active');assert.deepEqual(recovered.source,base.source);
  return receipt;
 }
 const color=await trial(()=>adopt('photographic_color'));
 await trial(()=>undoLook(color));
 const camera=await adopt('camera_variation'),lensDraft=await create('镜头代次');
 await apply(lensDraft,para('sync'));
 const lens=pick(await get(lensDraft),'camera_variation');assert.ok(lens.source.generation>base.source.generation);
 await undoLook(camera);
 assert.equal((await send(page,'draft.target',{request:{op:'output',target:bind(await get(lensDraft))}})).error,'SOURCE_UNMAPPED');
 await adopt('camera_variation');
 assert.equal((await send(page,'draft.target',{request:{op:'output',target:bind(await get(lensDraft))}})).error,'SOURCE_STALE');
 assert.ok((await output(active)).compiled.includes(marker));
 await apply(lensDraft,para('sync'));
 const newLens=pick(await get(lensDraft),'camera_variation');
 assert.equal(newLens.source.version,lens.source.version);assert.ok(newLens.source.generation>lens.source.generation);
 return {case:'P1-03 official Look apply and undo',colorActions:['applied','undone'],lightingGeneration:base.source.generation,
  retainedOutput:true,freshDeletionUndoSucceededAfterEach:true,priorApprovalsRejected:2,cameraGeneration:[lens.source.generation,newLens.source.generation],
  sameCameraBytes:true,withdrawnAndReappliedCameraBothRejected:true};
}
