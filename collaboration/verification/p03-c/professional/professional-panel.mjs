import {createHash,randomUUID} from 'node:crypto';
import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const keys=['originalInstruction','submittedPrompt','returnedDescription'];
const purposes=['view','copy','save-with-asset'];
const rights=['localPreview','parameterAdopt','catalogSave','archiveExport'];
const groupNames={makeup:'makeup',prop:'other'};

export async function verify(runtime){
 const {page,worker,assert,report,rpc,okay,records}=runtime;
 const f=await makeFixtures(runtime);
 const {source}=f;
 const host=request=>okay('categoryReverse.request',{request});
 const raw=request=>rpc('categoryReverse.request',{request});
 const meta=async key=>(await records([{table:'meta',key}]))[0]?.value;
 const initial=(await okay('state')).draft;
 await okay('draft.save',{...initial,expectedDraft:initial,sourceId:source,prompt:'专业岗手写画面配方'});
 await okay('portraitLook.open',{schema:2});
 const samples=(await okay('state')).templates,templatesHash=hash(samples);
 const sourceRevision=await worker.evaluate(async id=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('portrait-studio-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{
   const row=await new Promise((resolve,reject)=>{const r=db.transaction('images').objectStore('images').get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const bytes=await crypto.subtle.digest('SHA-256',await row.blob.arrayBuffer());
   return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  }finally{db.close();}
 },source);
 const mk=(categoryId,id)=>({
  categoryId,outputId:'output-'+id,outputSetId:'set-'+id,outputRevision:1,sourceId:source,sourceRevision,
  sourceName:'隔离像素图',batchId:'professional-history',callId:'call-'+id,attemptId:'attempt-'+id,
  childId:'child-'+id,track:'text',attemptSource:'offline-synthetic',grantRevision:1,grants:[...rights],
  text:'合成记录中可以看见深棕色的窄线。',
  observations:[{id:'o1',group:groupNames[categoryId],certainty:'observed',target:'上睑边缘',evidence:'眼线为一条深棕细线',
   interpretation:'眼线处理',candidate:categoryId==='makeup'?{libraryId:'makeup_styling',variableId:'eyeliner',value:'深棕柔化眼线'}:null}]
 });
 const good=mk('makeup','makeup'),unknown=mk('prop','unmapped');
 const identity=o=>Object.fromEntries(['outputId','outputRevision','outputSetId','sourceId','sourceRevision','track','callId','attemptId'].map(k=>[k,o[k]]));
 const grant=o=>({outputId:o.outputId,outputRevision:o.outputRevision,sourceId:source,sourceRevision,grantRevision:1,scopes:[...rights],
   bodyRights:{identity:identity(o),digest:hash(o.text),purposes:[...purposes]},traceRights:Object.fromEntries(keys.map(k=>[k,[...purposes]]))});
 const setRow=(id,value)=>({table:'meta',value:{id,value}});
 const goodGrant=grant(good);
 const items=[good,unknown];
 for(const o of items)o.trace={outputId:o.outputId,outputRevision:o.outputRevision,attemptId:o.attemptId,
  parts:Object.fromEntries(keys.map(k=>[k,{attemptId:o.attemptId,status:'available',disclosed:Object.fromEntries(purposes.map(p=>[p,k+'_'+p+'_合成段']))}]))};
 const children=items.map(o=>({childId:o.childId,outputSetId:o.outputSetId,categoryId:o.categoryId,attempts:[{
  callId:o.callId,attemptId:o.attemptId,track:'text',state:'succeeded',outputId:o.outputId,quoted:1,charged:1,unit:'本地合成单位',measurement:'confirmed'}]}));
 children[0].attempts.push({callId:'failed-image-call',attemptId:'failed-image-attempt',track:'image',state:'failed',quoted:1,charged:1,unit:'本地合成单位',measurement:'confirmed'});
 const batch={batchId:good.batchId,sourceAssetId:source,createdAt:10,children};
 const seed=items.flatMap(o=>[setRow('categoryReverse:v1:output:'+o.outputId,o),setRow('category-reverse:grant:'+o.outputId,grant(o)),setRow('categoryReverse:v1:child:'+o.childId,batch.batchId)]);
 await f.fixtureRows([...seed,setRow('categoryReverse:v1:batch:'+batch.batchId,{batch,frozen:{sourceRevision,sourceName:'隔离像素图',selection:{sourceAssetId:source}}})]);
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 async function open(){
  await page.reload();await page.getByRole('button',{name:'分类反推',exact:true}).first().click();
  await panel.getByRole('button',{name:'使用当前样片',exact:true}).click();
 }
 await open();
 const row=panel.locator('[data-category="makeup"]');
 await row.getByRole('button',{name:'查看文字结果',exact:true}).click();
 assert.equal(await row.getByRole('button',{name:'查看图片结果'}).count(),0);
 await panel.getByRole('button',{name:'选择处置此结果',exact:true}).click();
 const actions=panel.getByRole('region',{name:'分类结果处置'});
 const target=actions.getByRole('group',{name:'妆容 · 文字'});
 await target.getByRole('checkbox',{name:'资产保存'}).uncheck();
 await target.getByRole('checkbox',{name:'专业配置采用'}).check();
 assert.equal(await target.getByRole('checkbox',{name:'资产保存'}).isChecked(),false);
 await target.getByRole('combobox',{name:'专业目标'}).selectOption('makeup_styling');
 await target.getByRole('checkbox',{name:/眼线/}).check();
 await actions.getByRole('button',{name:'预览所选处置差异'}).click();
 const dialog=page.getByRole('dialog',{name:'确认所选处置',exact:true});
 await dialog.waitFor();
 const preview=await dialog.innerText();
 await dialog.getByRole('button',{name:'确认处置',exact:true}).click();
 const receipt=actions.getByRole('region',{name:'处置回执'});
 await receipt.waitFor();
 const adopted=(await okay('state')).draft;
 const block=adopted.inputs.parameters.find(b=>b.id==='makeup_styling');
 assert.ok(block);assert.equal(adopted.prompt,'专业岗手写画面配方');
 assert.ok(block.optionIds.includes('MU_LINER_SOFT'));
 report.cases.uiAdopt={passed:true,preview,owner:block.id,options:block.optionIds,receipt:await receipt.innerText(),
  failedImageOffered:false,onlyOneAction:true,originalRecipePreserved:true};
 const partialGrant={...grant(unknown),traceRights:{originalInstruction:['view'],submittedPrompt:['copy'],returnedDescription:['save-with-asset']}};
 await f.fixtureRows([setRow('category-reverse:grant:'+unknown.outputId,partialGrant)]);
 const unknownChoice=await host({op:'discover-actions',outputId:unknown.outputId,outputRevision:1});
 assert.equal(unknownChoice.actions.adoptParameters.available,false);
 assert.equal(unknownChoice.actions.saveAsset.available,true);
 const r={outputSetId:unknown.outputSetId,outputId:unknown.outputId,outputRevision:1,sourceId:source,sourceRevision,
  callId:unknown.callId,attemptId:unknown.attemptId,track:'text',selections:{saveAsset:true,referenceImage:false,adoptParameters:false}};
 const pp=await host({op:'preview-actions',rows:[r]});assert.equal(pp.canConfirm,true);
 await host({op:'confirm-actions',operationId:randomUUID(),previewId:pp.previewId,previewDigest:pp.previewDigest});
 const material=await meta('category-reverse:material:'+unknown.outputId+':1');
 assert.equal(material.originalText,unknown.text);
 assert.deepEqual(material.trace,{returnedDescription:'returnedDescription_save-with-asset_合成段'});
 assert.deepEqual((await okay('state')).draft,adopted);
 report.cases.unmapped={passed:true,outputId:unknown.outputId,bodyHash:hash(material.originalText),savedTrace:material.trace,adoptable:false};
 const handDraft=await f.create('分类采用后的 P06 草稿');
 const sourceParagraph=view=>view.editor.paragraphs.find(p=>p.source.contributionKey==='makeup_styling');
 const sync=()=>f.byIntent(handDraft,{action:'syncProfessional'}).then(r=>r.current);
 const sourceRow=sourceParagraph(await sync());assert.ok(sourceRow);
 const customText='手写保留：眼线仅沿外眼角延伸。';
 const targetIntent=(action,p,other)=>({action,paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision,...other});
 const edited=sourceParagraph((await f.byIntent(handDraft,targetIntent('edit',sourceRow,{text:customText}))).current);
 const locked=sourceParagraph((await f.byIntent(handDraft,targetIntent('lock',edited,{value:true}))).current);
 assert.equal(locked.currentText,customText);assert.equal(locked.locked,true);
 const renewed=sourceParagraph(await sync());
 assert.equal(renewed.currentText,customText);assert.equal(renewed.locked,true);
 report.cases.p06={source:sourceRow.source,paragraphId:sourceRow.paragraphId,manualText:renewed.currentText,lock:renewed.locked};
 await receipt.getByRole('checkbox',{name:/eyeliner/}).check();
 await receipt.getByRole('button',{name:'预览撤销所选处置'}).click();
 const undoDialog=page.getByRole('dialog',{name:'确认撤销所选处置',exact:true});
 await undoDialog.getByRole('button',{name:'确认撤销',exact:true}).click();
 await page.waitForFunction(async()=>!(await chrome.runtime.sendMessage({portraitStudio:1,op:'state'})).data.draft.inputs?.parameters?.some(b=>b.id==='makeup_styling'));
 assert.equal((await okay('state')).draft.prompt,'专业岗手写画面配方');
 report.cases.undo={passed:true,ownerRemoved:true,unrelatedTextStillSaved:!!await meta('category-reverse:material:'+unknown.outputId+':1')};
 const afterUndo=await runtime.read(handDraft);
 const retained=sourceParagraph(afterUndo);
 assert.equal(retained.currentText,customText);assert.equal(retained.locked,true);
 report.cases.p06.afterOwnerUndo={paragraphId:retained.paragraphId,locked:retained.locked,manual:retained.currentText};
 report.cases.trace={};
 for(const [index,allowed] of purposes.entries()){
  const rotated=Object.fromEntries(keys.map((k,i)=>[k,[purposes[(index+i)%3]]]));
  await f.fixtureRows([setRow('category-reverse:grant:'+good.outputId,{...goodGrant,grantRevision:index+2,traceRights:rotated})]);
  const got={};
  for(const purpose of purposes){
   const granted=[];
   for(const segment of keys){
    const result=await host({op:'output-read',outputId:good.outputId,outputRevision:1,sourceAssetId:source,purpose,segment,identity:identity(good)});
    for(const part of result.trace){
     if(part.key===segment&&rotated[segment].includes(purpose)){
      assert.equal(part.status,'available');assert.equal(part.text,segment+'_'+purpose+'_合成段');granted.push(segment);
     }else assert.equal(part.text,undefined);
    }
    assert.equal(result.text,undefined);
   }
   assert.deepEqual(granted,keys.filter(k=>rotated[k].includes(purpose)));
   got[purpose]=granted;
  }
  report.cases.trace[allowed]={rotated,got};
 }
 if(process.env.P03C_BODY==='yes'){
  const key='category-reverse:grant:'+good.outputId;
  const setPurposes=async (out,body,trace=goodGrant.traceRights)=>f.fixtureRows([setRow(key,{...grant(out),grantRevision:10,
   bodyRights:{identity:identity(out),digest:hash(out.text),purposes:body},traceRights:trace})]);
  const readBody=(o)=>raw({op:'body-read',identity:identity(o),purpose:'copy'});
  const readView=o=>host({op:'output-read',outputId:o.outputId,outputRevision:o.outputRevision,sourceAssetId:source,purpose:'view'});
  const outcomes=[];
  for(const purpose of purposes){
   await setPurposes(good,[purpose]);
   const visible=await readView(good),copy=await readBody(good);
   const save=await host({op:'discover-actions',outputId:good.outputId,outputRevision:1});
   assert.equal(visible.text,purpose==='view'?good.text:undefined);
   if(purpose==='copy')assert.deepEqual(copy.data,{text:good.text});else{assert.equal(copy.ok,false);assert.equal(copy.data,undefined);}
   assert.equal(save.actions.saveAsset.available,purpose==='save-with-asset');
   outcomes.push({purpose,view:visible.text!==undefined,copy:copy.ok,save:save.actions.saveAsset.available});
  }
  const saveRow={...identity(good),selections:{saveAsset:true,referenceImage:false,adoptParameters:false}};
  await setPurposes(good,['view','copy']);
  const lockedSave=await host({op:'preview-actions',rows:[saveRow]});
  assert.equal(lockedSave.canConfirm,false);assert.equal(await meta('category-reverse:material:'+good.outputId+':1'),undefined);
  await setPurposes(good,purposes);await open();await row.getByRole('button',{name:'查看文字结果',exact:true}).click();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.testClipboard=t;}},configurable:true}));
  const copyButton=panel.getByRole('button',{name:'复制分类正文',exact:true});
  await copyButton.click();await page.waitForFunction(t=>window.testClipboard===t,good.text);
  await page.evaluate(()=>{window.testClipboard='隔离剪贴板原值';});
  await setPurposes(good,['view']);
  await copyButton.click();await panel.getByText(/当前无权复制该版分类正文/).first().waitFor();
  assert.equal(await page.evaluate(()=>window.testClipboard),'隔离剪贴板原值');
  const second={...good,outputRevision:2,trace:{...good.trace,outputRevision:2}};
  await f.fixtureRows([setRow('categoryReverse:v1:output:'+good.outputId,second)]);
  const stale=await readBody(good);assert.equal(stale.ok,false);assert.equal(stale.data,undefined);
  await setPurposes(second,['copy']);
  assert.deepEqual((await readBody(second)).data,{text:good.text});
  assert.equal((await readBody(good)).ok,false);
  const deniedCoordinates={};
  for(const k of Object.keys(identity(second))){
   const request=identity(second);request[k]=typeof request[k]==='number'?request[k]+1:request[k]+'-other';
   const reply=await raw({op:'body-read',identity:request,purpose:'copy'});
   assert.equal(reply.ok,false);assert.equal(reply.data,undefined);deniedCoordinates[k]=reply.error;
  }
  const marked={...second,text:second.text+second.trace.parts.originalInstruction.disclosed.view};
  await f.fixtureRows([setRow('categoryReverse:v1:output:'+good.outputId,marked)]);
  await setPurposes(marked,purposes,{...goodGrant.traceRights,originalInstruction:['view']});
  assert.equal((await readBody(marked)).ok,false);
  assert.equal((await host({op:'discover-actions',outputId:good.outputId,outputRevision:2})).actions.saveAsset.available,false);
  report.cases.body={outcomes,saveDeniedBeforeWrite:true,uiCopy:true,cachedCopyWithRevokedRight:'clipboard-unchanged',sameTextNewRevision:true,deniedCoordinates,restrictedTraceInBodyBlocked:true};
 }
 const oldest=await raw({op:'output-read',outputId:good.outputId,outputRevision:99,sourceAssetId:source});
 assert.equal(oldest.ok,false);assert.equal(oldest.data,undefined);
 assert.equal(hash((await okay('state')).templates),templatesHash);
 report.cases.preservation={templates:samples.length,templatesHash,missingRevisionRejected:oldest.error};
}
