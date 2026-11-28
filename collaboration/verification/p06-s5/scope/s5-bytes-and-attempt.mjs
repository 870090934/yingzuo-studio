import { prepareS5 } from './s5-execution-live.mjs';

export async function verify(runtime) {
  const {assert,report,worker,okay}=runtime;
  const s=await prepareS5(runtime);
  assert.equal(s.fixtureBridge,true);
  const draft=await s.create('S5 同 ID 换字节与尝试证据');
  await s.byIntent(draft,{action:'insert',text:'S5 冻结字节与正文证据 Q77'});
  const ticket=await s.preview(await s.describe(draft));
  assert.equal(ticket.pre.dispatchable,true);
  const before=await s.checkpoint();
  const source=ticket.pre.basis.selection.orderedAssets.find(asset=>asset.assetId===s.source);
  assert.ok(source);

  async function replaceImage(restore){
    await worker.evaluate(async ({restore,id})=>{
      const db=await new Promise((resolve,reject)=>{
        const open=indexedDB.open('portrait-studio-v1');
        open.onsuccess=()=>resolve(open.result);
        open.onerror=()=>reject(open.error);
      });
      try{
        let blob;
        if(!restore){
          const canvas=new OffscreenCanvas(6,4),ctx=canvas.getContext('2d');
          ctx.fillStyle='#da9359';ctx.fillRect(0,0,6,4);
          blob=await canvas.convertToBlob({type:'image/png'});
        }
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('images','readwrite');
          const table=tx.objectStore('images');
          const lookup=table.get(id);
          lookup.onsuccess=()=>{
            if(!lookup.result){tx.abort();return;}
            if(restore){
              table.put(globalThis.p06S5Test.originalFixtureImage);
              delete globalThis.p06S5Test.originalFixtureImage;
            }else{
              globalThis.p06S5Test.originalFixtureImage=lookup.result;
              table.put({...lookup.result,blob});
            }
          };
          tx.oncomplete=()=>resolve();
          tx.onabort=()=>reject(tx.error??Error('Fixture image update aborted'));
          tx.onerror=()=>reject(tx.error);
        });
      }finally{db.close();}
    },{restore,id:s.source});
  }
  await replaceImage(false);
  try{
    const newer=await s.describe(draft);
    assert.notEqual(newer.selection.orderedAssets.find(asset=>asset.assetId===source.assetId).bytesSha256,source.bytesSha256);
    const refused=await s.submit(ticket);
    assert.equal(refused.ok,false);
    assert.match(refused.error,/STALE_PREFLIGHT|SOURCE_STALE/);
    assert.deepEqual(await s.checkpoint(),before);
    assert.deepEqual((await s.observed()).captures,[]);
    report.cases['ED-13-same-asset-id-replaced-bytes-do-not-pass-old-ticket']={passed:true,sameAssetId:true,
      newBytesDigest:true,refused:refused.error,queuedZero:true};
  }finally{await replaceImage(true);}

  const active=await s.preview(await s.describe(draft));
  assert.equal(active.pre.dispatchable,true);
  await s.updateSwitch('noRoles',true);
  let job;
  try{
    const result=await s.submit(active);
    assert.equal(result.ok,true,result.error);
    [job]=await s.terminal(result.data.jobIds);
  } finally {await s.updateSwitch('noRoles',false);}
  assert.equal(job.status,'done',job.error);
  const captured=await s.observed();
  assert.equal(captured.captures.length,1);
  assert.equal(captured.captures[0].images.length,2);
  const history=await s.history(job.id,job.nativeId,['frozenImages','sentImages','sentText']);
  assert.equal(history.fields.frozenImages.state,'known');
  assert.equal(history.fields.frozenImages.value.length,2);
  assert.deepEqual(history.fields.sentImages,{state:'unrecorded'});
  assert.equal(history.fields.sentText.state,'known');
  assert.equal(history.fields.sentText.value,captured.captures[0].prompt);
  const unknown=await s.original('s5-not-recorded',draft);
  assert.deepEqual(unknown,{state:'unknown'});
  report.cases['ED-13-sent-attachments-unknown-when-channel-omits-evidence']={passed:true,
    actualCaptureHadBytes:true,frozenImagesKnown:true,historicalSentImagesUnrecorded:true,
    exactTextAttemptKnown:true,unknownOperationUnchanged:true};
}
