// Isolated Chromium. Only the temporary extension copy has a synthetic Native Messaging peer.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const sha=data=>createHash('sha256').update(data).digest('hex');

function installCapture(){
 chrome.runtime.connectNative=()=>{
  let reply;
  async function receive(m){
   const local=chrome.storage.local;
   if(m.op==='status')return {connected:true};
   if(m.op==='upload')return {complete:true,received:m.total};
   if(m.op==='submit'||m.op==='evolink.submit'){
    await local.set({['capture:'+m.jobId]:m});return {state:'running'};
   }
   if(m.op==='cancel'){await local.set({['cancel:'+m.jobId]:true});return {state:'cancelled'};}
   if(m.op==='query'||m.op==='evolink.query'){
    if((await local.get('cancel:'+m.jobId))['cancel:'+m.jobId])return {state:'cancelled'};
    const {release,output}=await local.get(['release','output']);
    return release?{state:'done',outputs:[output.meta]}:{state:'running',stage:'本地捕获已收到请求'};
   }
   if(m.op==='download'){const {output}=await local.get('output');return {data:output.data,total:output.meta.size,nextOffset:output.meta.size};}
   throw Error('unexpected test operation '+m.op);
  }
  return {onMessage:{addListener:fn=>reply=fn},onDisconnect:{addListener:()=>{}},
   postMessage:m=>{receive(m).then(data=>reply({id:m.id,ok:true,data}),e=>reply({id:m.id,ok:false,error:e.message}));}};
 };
}
async function run(){
 const root=path.resolve(__dirname,'..'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-d-')),dir=path.join(temp,'extension');
 const outputDir=process.argv[2];if(outputDir)await fs.mkdir(outputDir,{recursive:true});
 const evidence={browser:'',cases:[]};let context,page;
 async function launch(profile='profile'){
  context=await chromium.launchPersistentContext(path.join(temp,profile),{headless:true,executablePath:process.env.CHROMIUM_PATH,
   args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9','--load-extension='+dir,'--disable-extensions-except='+dir]});
  await context.route(/^https?:/,route=>route.abort());
  page=await context.newPage();await page.goto('chrome-extension://'+(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim()+'/index.html?standalone=1');
  await page.getByRole('button',{name:'人像风格预览',exact:true}).waitFor();
  evidence.browser=context.browser().version();
 }
 const rpc=(op,args={})=>page.evaluate(async m=>{const r=await chrome.runtime.sendMessage({portraitStudio:1,...m});if(!r.ok)throw Error(r.error);return r.data;},{op,...args});
 const set=data=>page.evaluate(data=>chrome.storage.local.set(data),data);
 const get=k=>page.evaluate(async k=>(await chrome.storage.local.get(k))[k],k);
 async function wait(fn){for(let i=0;i<150;i++){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,80));}throw Error('timed out waiting for local job');}
 const state=()=>rpc('state');
 async function waitJob(id,predicate){return wait(async()=>{const job=(await state()).jobs.find(j=>j.id===id);if(predicate(job))return job;if(job?.status==='failed')throw Error(job.error);});}
 const submitted=id=>waitJob(id,j=>j?.nativeId);
 async function request(){const {draft,prefs}=await state();return {kind:'generate',prompt:draft.prompt,inputs:draft.inputs,sourceId:draft.sourceId,mode:prefs.quick.mode,characterId:prefs.quick.characterId,provider:'codex',ratio:prefs.quick.ratio,batch:'variants',count:1};}
 const preview=request=>rpc('portraitLook.generationPreview',{schema:1,request});
 const enqueue=(request,binding)=>rpc('job.create',{request,lookBinding:binding});
 try{
  await fs.cp(path.join(root,'dist/extension'),dir,{recursive:true});
  const mf=path.join(dir,'manifest.json'),manifest=JSON.parse(await fs.readFile(mf));manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');manifest.host_permissions=[];manifest.content_scripts=[];
  await fs.writeFile(mf,JSON.stringify(manifest));const bg=path.join(dir,manifest.background.service_worker);
  await fs.writeFile(bg,'('+installCapture.toString()+')();\n'+await fs.readFile(bg,'utf8'));
  await launch();
  const [ref,identity,result]=await page.evaluate(()=>['#148','yellow','#f70'].map(color=>{const c=document.createElement('canvas');c.width=32;c.height=24;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,32,24);return c.toDataURL();}));
  const [source,face]=await Promise.all([ref,identity].map((dataUrl,i)=>rpc('asset.add',{dataUrl,name:['合成样片','合成人物参考'][i],setDraft:false})));
  const bytes=Buffer.from(result.split(',')[1],'base64');
  await set({release:false,output:{data:bytes.toString('base64'),meta:{key:sha(bytes),size:bytes.length,mime:'image/png'}}});
  const card=await rpc('card.save',{card:{name:'合成人物',description:'不应自动传入的旧描述',sourceIds:[face.id],mainSourceId:face.id,referenceAssetIds:[face.id]}});
  await rpc('prefs.save',{prefs:{quick:{characterId:card.id,ratio:'1:1',provider:'codex',mode:'reference',count:1,batch:'variants'}}});
  await rpc('draft.save',{sourceId:source.id,prompt:'合成棚拍 A',inputs:{source:true,identity:true,recipe:true,white:false,decompose:false}});
  const open=await rpc('portraitLook.open',{schema:2});assert.equal(open.features.lookGeneration,true);
  const inspect=(mode,picked)=>rpc('portraitLook.inspect',{schema:2,choice:{creationKey:open.creationKey,look:open.looks[0],mode,picked}});
  const dispatch=operation=>rpc('portraitLook.dispatch',{schema:2,operation:{creationKey:open.creationKey,requestId:crypto.randomUUID(),...operation}});
  async function apply(owner,mode){
   const diff=(await inspect(mode,[])).differences.find(d=>d.owner===owner&&d.source==='selection');
   const view=await inspect(mode,[diff.id]);const out=await dispatch({action:'apply',approval:view.approval});assert.equal(out.state,'applied');return {out,view};
  }
  const camera=await apply('camera_variation','full');
  const onlyCamera=await preview(await request());assert.equal(onlyCamera.frozen.selectedText,camera.view.full);
  const color=await apply('photographic_color','short');
  let req=await request(),v=await preview(req);
  assert.equal(v.frozen.selectedText,color.view.short);assert.deepEqual(v.frozen.receiptIds,[camera.out.receiptId,color.out.receiptId]);
  assert.deepEqual(v.frozen.attachments.map(a=>a.asset.id),[source.id,face.id]);assert(!v.frozen.selectedText.includes(card.description));
  assert.equal(v.frozen.ratio,'3:4');assert.equal(v.frozen.person.card.id,card.id);
  await assert.rejects(()=>enqueue(req,onlyCamera.binding),/失效/);
  await assert.rejects(()=>preview({...req,count:2}),/单张/);
  await page.reload();await page.getByRole('button',{name:'生成',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'确认人像风格生成'});await modal.waitFor();
  assert((await modal.innerText()).includes(v.frozen.selectedText));
  if(outputDir)await modal.screenshot({path:path.join(outputDir,'generation-preview.png')});
  await modal.getByRole('button',{name:'确认生成',exact:true}).click();
  const job=await wait(async()=> (await state()).jobs.find(j=>j.nativeId));
  const cap=await wait(()=>get('capture:'+job.nativeId));
  assert.equal(cap.prompt,job.snapshot.frozenLook.selectedText);assert.equal(cap.prompt,v.frozen.selectedText);assert.equal(sha(cap.prompt),v.frozen.selectedTextDigest);
  assert.equal(cap.ratio,'3:4');assert.deepEqual(cap.images.map(i=>i.role),['source','identity']);
  assert.deepEqual(cap.images.map(i=>i.key),[ref,identity].map(url=>sha(Buffer.from(url.split(',')[1],'base64'))));
  evidence.cases.push({case:'workbench -> JobManager -> NativeClient.submit',mode:v.frozen.mode,
   task:job.id,request:cap.jobId,body:sha(cap.prompt),channelText:job.effectivePrompt,sentText:cap.prompt,full:v.frozen.full,short:v.frozen.short,ratio:cap.ratio,images:cap.images,receipts:v.frozen.receiptIds,adopted:v.frozen.adopted,attachments:v.frozen.attachments});
  const before=(await state()).draft;
  await rpc('draft.save',{...before,expectedDraft:before,prompt:'合成棚拍 B'});
  await assert.rejects(()=>enqueue(req,v.binding),/变化|失效/);
  const undone=await dispatch({action:'undo',receiptId:color.out.receiptId});assert.equal(undone.state,'undone');
  req=await request();v=await preview(req);
  assert.deepEqual(v.frozen.receiptIds,[camera.out.receiptId]);assert(v.frozen.selectedText.includes('合成棚拍 B'));assert.equal(v.frozen.mode,'full');
  await context.close();await launch();
  await waitJob(job.id,j=>j?.status==='interrupted');await set({release:true});
  await rpc('job.reconcile',{id:job.id});const recovered=await waitJob(job.id,j=>j?.status==='done');
  const work=(await state()).creations.find(c=>c.jobId===job.id);assert(work);
  assert.deepEqual(work.snapshot.frozenLook,job.snapshot.frozenLook);assert.deepEqual(work.actualReferenceIds,[source.id,face.id]);
  assert.equal(work.effectivePrompt,job.snapshot.frozenLook.channelText);assert(work.effectivePrompt.includes(cap.prompt));assert.equal(recovered.resultIds[0],work.assetId);
  const read=await page.evaluate(async id=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('portrait-studio-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const row=await new Promise(resolve=>{const r=db.transaction('images').objectStore('images').get(id);r.onsuccess=()=>resolve(r.result);});db.close();
   const image=await createImageBitmap(row.blob);return {width:image.width,height:image.height,bytes:[...new Uint8Array(await row.blob.arrayBuffer())]};},work.assetId);
  assert.deepEqual([read.width,read.height],[32,24]);assert.equal(sha(Buffer.from(read.bytes)),sha(bytes));
  assert.equal((await page.evaluate(async()=>Object.keys(await chrome.storage.local.get(null)).filter(k=>k.startsWith('capture:')))).length,1);
  evidence.cases.push({case:'restart -> original receipt -> decoded gallery image',creation:work.id,image:sha(bytes),width:read.width,height:read.height});
  await set({release:false});const [next]=await enqueue(req,v.binding);const pending=await submitted(next.id);await wait(()=>get('capture:'+pending.nativeId));
  await rpc('job.cancel',{id:next.id});await waitJob(next.id,j=>j?.status==='cancelled');await set({release:true});
  await rpc('job.retry',{id:next.id});const retried=await waitJob(next.id,j=>j?.status==='done');assert.notEqual(retried.nativeId,pending.nativeId);
  const retryCap=await get('capture:'+retried.nativeId);assert.equal(retryCap.prompt,v.frozen.selectedText);assert.deepEqual(retried.snapshot.frozenLook,next.snapshot.frozenLook);
  const [plain]=await rpc('job.create',{request:{kind:'generate',mode:'prompt',prompt:'普通创作',ratio:'1:1',provider:'codex'}});
  assert(!plain.snapshot.frozenLook);await waitJob(plain.id,j=>j?.status==='done');
  evidence.cases.push({case:'undo -> generate -> cancel -> retry',mode:v.frozen.mode,ratio:retryCap.ratio,body:sha(retryCap.prompt),receiptIds:v.frozen.receiptIds});
  evidence.cases.push({case:'ordinary generation',ratio:plain.snapshot.ratio});
  const evoReq={...req,provider:'evolink'};const evoView=await preview(evoReq);
  const [evo]=await enqueue(evoReq,evoView.binding),evoDone=await waitJob(evo.id,j=>j?.status==='done');
  const evoCapture=await get('capture:'+evoDone.nativeId);
  assert.equal(evoDone.effectivePrompt,evoView.frozen.channelText);assert.equal(evoCapture.op,'evolink.submit');assert.deepEqual(evoCapture.options,evo.snapshot.evolink);
  assert.equal(evoCapture.prompt,evoView.frozen.selectedText);assert(evoView.frozen.attachments.every(a=>a.channel==='evolink'));
  evidence.cases.push({case:'EvoLink local protocol capture',model:evoCapture.options.model,options:evoCapture.options,ratio:evoCapture.ratio,body:sha(evoCapture.prompt)});
  await fs.writeFile(path.join(temp,'provider-fixture.json'),JSON.stringify({message:evoCapture,images:[ref,identity].map(s=>s.split(',')[1]),output:bytes.toString('base64'),channelText:evoView.frozen.channelText}));
  require('node:child_process').execFileSync(process.execPath,['--import','tsx',path.join(__dirname,'portrait-look-d-provider.mjs'),temp],{cwd:root,env:{...process.env,EVOLINK_API_KEY:''}});
  const native=JSON.parse(await fs.readFile(path.join(temp,'provider-receipt.json'),'utf8'));
  assert.equal(native.output,sha(bytes));evidence.cases.push({case:'production EvoLink service -> captured model input file',...native});
  const zip=await rpc('backup.export',{scope:{type:'all'}}),chunks=[];
  for(let offset=0;offset<zip.total;){const c=await rpc('backup.downloadChunk',{token:zip.token,offset});chunks.push({offset,data:c.data});offset=c.nextOffset;}
  await context.close();await launch('restored');
  const upload=await rpc('backup.uploadBegin',{size:zip.total});
  for(const c of chunks)await rpc('backup.uploadChunk',{token:upload.token,...c});
  await rpc('backup.import',{token:upload.token,policy:'keep',restoreLookDraft:true});
  const archive=await state();assert.deepEqual(archive.creations.find(c=>c.id===work.id).snapshot,work.snapshot);
  assert.deepEqual(archive.jobs.find(j=>j.id===job.id).snapshot,job.snapshot);
  evidence.cases.push({case:'ZIP restore original job and creation snapshots',bytes:zip.total});
  if(outputDir)await fs.writeFile(path.join(outputDir,'capture.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
 }finally{await context?.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:250});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
