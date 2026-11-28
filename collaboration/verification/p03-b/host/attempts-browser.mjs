import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(value).digest('hex');
export async function verify({page,okay,rpc,records,report,assert}){
 const scenario=process.env.P03B_VARIANT;
 const request=payload=>okay('categoryReverse.request',{request:payload});
 const source=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=3;canvas.height=2;return canvas.toDataURL();});
 const {id:sourceAssetId}=await okay('asset.add',{name:'本地分轨合成样片',dataUrl:source,setDraft:false});
 const selection={op:'preview',sourceAssetId,categories:['wardrobe'],globalMode:'both',overrides:{},includeOverallPrompt:false};
 const preview=await request(selection);report.scenario=scenario;
 if(scenario==='original'){
  assert.equal(preview.canDispatch,false);assert.equal(preview.totalCost,null);
  assert.deepEqual(await request({op:'list',sourceAssetId}),[]);report.cases.production={preview};return;
 }
 assert.equal(preview.totalCost,2);
 const operationId=crypto.randomUUID();
 const batch=await request({op:'start',operationId,previewId:preview.previewId,previewDigest:preview.previewDigest});
 const [child]=batch.children,[image,first]=child.attempts;
 const readImage=async()=>{const out=await request({op:'output-read',sourceAssetId,outputId:image.outputId,outputRevision:1});
  return hash(Buffer.from(out.imageUrl.split(',')[1],'base64'));};
 const originalBytes=await readImage();
 const target={batchId:batch.batchId,childId:child.childId,previousAttemptId:first.attemptId,callId:first.callId,track:'text'};
 let terminal=first;
 if(scenario==='pending-cancel'){
  assert.equal(first.state,'pendingCheck');
  const pointer={batchId:batch.batchId,childId:child.childId,attemptId:first.attemptId};
  const pending=await request({op:'cancel',...pointer});assert.equal(pending.children[0].attempts[1].cancelRequested,true);
  assert.equal(pending.children[0].attempts[1].charged,null);
  const premature=await rpc('categoryReverse.request',{request:{op:'preview-retry-one',...target}});
  assert.equal(premature.ok,false);
  const checked=await request({op:'check',...pointer});terminal=checked.children[0].attempts[1];
  assert.equal(terminal.state,'cancelled');assert.equal(terminal.charged,1);report.cases.cancel={pending:pending.children[0].attempts[1],terminal};
 }else assert.equal(first.state,'failed');
 const intentId=String(Date.now()),single=await request({op:'preview-retry-one',...target,intentId});
 assert.equal(single.totalCost,1);
 const retry={op:'retry-one',...target,previewDigest:single.previewDigest,operationId:crypto.randomUUID()};
 const denied={};
 for(const field of Object.keys(target)){
  const wrong={...retry,[field]:field==='track'?'image':'other',operationId:crypto.randomUUID()};
  const reply=await rpc('categoryReverse.request',{request:wrong});assert.equal(reply.ok,false);
  assert.equal(await request({op:'query-operation',operationId:wrong.operationId}),null);denied[field]=reply.error;
 }
 const saved=await request(retry);
 const attempts=saved.children[0].attempts;
 assert.equal(attempts.length,3);assert.deepEqual(attempts[0],image);assert.deepEqual(attempts[1],terminal);
 assert.equal(attempts[2].state,scenario==='retry-fails'?'failed':'succeeded');
 assert.notEqual(attempts[2].attemptId,first.attemptId);assert.notEqual(attempts[2].callId,first.callId);
 assert.deepEqual(await request(retry),saved);
 const receipt=await request({op:'query-operation',operationId:retry.operationId,sourceAssetId});
 assert.equal(receipt.batchId,batch.batchId);
 assert.equal(await readImage(),originalBytes);
 assert.deepEqual(attempts.map(a=>[a.measurement,a.charged,a.unit]),Array(3).fill(['confirmed',1,'本地合成单位']));
 assert.deepEqual(await records([{table:'jobs'},{table:'creations'}]),[[],[]]);
 report.cases.singleRetry={denied,operationId,receipt,target,attempts,originalBytes,finalBytes:await readImage(),totalLocalUnits:3};
}
