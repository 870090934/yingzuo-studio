import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [source,out,commit,mode="legacy"]=process.argv.slice(2);
assert.match(commit,/^[0-9a-f]{40}$/);
assert.match(resolve(out),/^D:\\YingzuoStudio\\verification\\p11-l1-independent/i);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const hash=value=>createHash('sha256').update(value).digest('hex');
await mkdir(out,{recursive:true});
const run=await mkdtemp(join(out,'chrome-')),extension=join(run,'extension');
await cp(join(source,'dist/extension'),extension,{recursive:true});
const manifest=JSON.parse(await readFile(join(extension,'manifest.json'),'utf8'));
manifest.permissions=manifest.permissions.filter(p=>p!=='nativeMessaging');
manifest.host_permissions=[];manifest.content_scripts=[];
await writeFile(join(extension,'manifest.json'),JSON.stringify(manifest));
const id=hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,ch=>'abcdefghijklmnop'[parseInt(ch,16)]);
const context=await chromium.launchPersistentContext(join(run,'profile'),{executablePath:process.env.CHROMIUM_PATH,headless:true,offline:true,
 viewport:{width:1220,height:790},args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','--no-first-run',
  '--disable-extensions-except='+extension,'--load-extension='+extension]});
const report={commit,mode,worker:hash(await readFile(join(extension,'background.js'))),ui:hash(await readFile(join(extension,'ui.js'))),
 chromium:context.browser().version(),external:[],pageErrors:[],cases:{}};
await context.route(/^https?:/i,route=>{report.external.push(new URL(route.request().url()).origin);return route.abort()});
context.on('page',page=>page.on('pageerror',e=>report.pageErrors.push(e.message)));
const origin='chrome-extension://'+id;
const opened=async()=>{const page=await context.newPage();await page.goto(origin+'/index.html?standalone=1');
 await page.getByRole('textbox',{name:'创作提示词',exact:true}).first().waitFor({timeout:15000});return page;};
const rpc=(page,op,params={})=>page.evaluate(m=>chrome.runtime.sendMessage(m),{portraitStudio:1,op,...params});
const state=async page=>{const r=await rpc(page,'state');assert.equal(r.ok,true,r.error);return r.data;};
const wait=async (fn,msg)=>{for(let n=0;n<80;n++){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,100));}throw Error(msg);};
const openLibrary=page=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'我的资产',exact:true}).click();
const openTile=(page,id,name)=>page.locator('[data-asset-id="'+id+'"]').getByRole('button',{name,exact:true}).click();
const openWorkbench=page=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'工作台',exact:true}).click();
let fileImage;
async function seed(page){
 fileImage=Buffer.from(await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=6;canvas.height=4;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#25ea1c';ctx.fillRect(0,0,6,4);ctx.fillStyle='#3318f1';ctx.fillRect(0,1,2,2);
  return Array.from(new Uint8Array(await (await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))).arrayBuffer()));
 }));
 await page.evaluate(async()=>{
  async function db(){return await new Promise((resolve,reject)=>{const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
  const conn=await db();
  const tx=conn.transaction(['assets','images'],'readwrite');
  const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;
  const context=canvas.getContext('2d');context.fillStyle='#ff5b1f';context.fillRect(0,0,2,2);
  const data=canvas.toDataURL().split(',')[1],blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'});
  for(const [n,id,name] of [[1,'sample-a','独审样片甲'],[2,'sample-b','独审样片乙']]){
   tx.objectStore('assets').put({id,kind:'source',name,mime:blob.type,width:2,height:2,size:blob.size,
    collection:'',tags:[],favorite:false,createdAt:n});
   tx.objectStore('images').put({id,blob,thumb:blob});
  }
  await new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=()=>rej(tx.error);});conn.close();
 });
}

async function controls(a, entry) {
 if(entry==='toolbar') return {upload:a.locator('.source-toolbar'), complete:()=>a.waitForFunction(()=>!document.querySelector('.source-toolbar input[type=file]')?.disabled)};
 await a.getByRole('button',{name:'添加白模参考',exact:true}).click();
 const dialog=a.getByRole('dialog',{name:'添加白模参考',exact:true});
 const upload=dialog.getByRole('region',{name:'添加白模参考窗口'});
 await upload.waitFor();
 return {upload,dialog,complete:()=>a.waitForFunction(()=>!document.querySelector('.reference-picker[aria-busy=true]'))};
}
async function hook(a, phase){
 await a.evaluate(mode=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  const gates=globalThis.l1Check={saved:[],defer:mode,committed:null,result:null};
  chrome.runtime.sendMessage=async(payload,...args)=>{
   if(payload.op==='draft.save'&&gates.committed){
    const item={sourceId:payload.sourceId,expectedSource:payload.expectedDraft?.sourceId,referenceVersion:payload.expectedReferenceVersion,ids:payload.inputs,prompt:payload.prompt};
    gates.saved.push(item);
    if(mode==='before-save')await new Promise(resolve=>{gates.releaseCommit=resolve;});
    item.reply=await send(payload,...args);
    return item.reply;
   }
   const reply=await send(payload,...args);
   if(payload.op==='draft.reference.close')gates.closeConfirmed=reply.ok===true;
   if(payload.op==='asset.add'){
    gates.committed=reply.data?.id;
    await new Promise(resolve=>{gates.releaseAsset=resolve;});
   }
   return reply;
  };
 },phase);
}
async function liveSave(page, adjust){
 const original=(await state(page)).draft;
 const save=await rpc(page,'draft.save',{...adjust(structuredClone(original)),expectedDraft:original});
 assert.equal(save.ok,true,save.error);assert.equal(save.data.saved,true);
 return (await state(page)).draft;
}
const waitSource=(page,id)=>page.waitForFunction(want=>document.querySelector('.slot-source img')?.getAttribute('data-preview-asset')===want,id);
const wire=value=>JSON.parse(JSON.stringify(value));
try{
 const admin=await opened();await seed(admin);
 if(mode==='ledger'){
  const started=await rpc(admin,'portraitLook.open',{schema:2});
  assert.equal(started.ok,true,started.error);
  assert.match((await state(admin)).referenceDraftVersion,/^\[/u);
 }else assert.match((await state(admin)).referenceDraftVersion??'legacy:',/^legacy:/u);
 const isolatedCases=[
  {name:'open-picker-cross-sample',entry:'picker',change:'sample',passes:0},
  {name:'toolbar-cross-sample',entry:'toolbar',change:'sample',passes:0},
  {name:'cross-window-same-sample-new-text',entry:'picker',change:'text',passes:0},
  {name:'picker-sample-ABA',entry:'picker',change:'aba',passes:0},
  {name:'close-picker',entry:'picker',change:'close',passes:0},
  {name:'close-after-submit-start',entry:'picker',change:'close-before-save',passes:0},
  {name:'before-transaction-rival-write',entry:'picker',change:'before-save',passes:0},
  {name:'before-transaction-asset-recycled',entry:'picker',change:'asset-before-save',passes:0},
  {name:'unchanged-picker',entry:'picker',change:'none',passes:1},
  {name:'unchanged-toolbar',entry:'toolbar',change:'none',passes:1},
 ];
 for(let i=0;i<isolatedCases.length;i++){
  const item=isolatedCases[i],entry={};report.cases[item.name]=entry;
  await liveSave(admin,current=>({...current,sourceId:'sample-a',prompt:'组合回归 '+i,promptEdited:true,
    inputs:{source:true,white:false,decompose:false,identity:false,recipe:false}}));
  const a=await opened(),b=await opened();
  try{
   await a.bringToFront();await waitSource(a,'sample-a');
   const ui=await controls(a,item.entry);
   await hook(a,['before-save','asset-before-save','close-before-save'].includes(item.change)?'before-save':'asset');
   const varied=Buffer.from(await a.evaluate(async n=>{
    const canvas=document.createElement('canvas');canvas.width=20;canvas.height=12;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#c27152';ctx.fillRect(0,0,20,12);ctx.fillStyle='#109598';ctx.fillRect(n,2,4,7);
    return Array.from(new Uint8Array(await (await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))).arrayBuffer()));
   },i));
   const before=await state(b);entry.before=before.draft;entry.beforeVersion=before.referenceDraftVersion;
   await ui.upload.locator('input[type=file]').setInputFiles({name:'独审L1-'+item.name+'.png',mimeType:'image/png',buffer:varied});
   await a.waitForFunction(()=>Boolean(globalThis.l1Check?.releaseAsset),null,{timeout:8000});
   const uploaded=await a.evaluate(()=>globalThis.l1Check.committed);entry.assetId=uploaded;
   let expected=before.draft;
   if(item.change==='sample'||item.change==='aba'){
    expected=await liveSave(b,raw=>({...raw,sourceId:'sample-b'}));await waitSource(a,'sample-b');
    if(item.change==='aba'){expected=await liveSave(b,raw=>({...raw,sourceId:'sample-a'}));await waitSource(a,'sample-a');}
   }else if(item.change==='text'){
    expected=await liveSave(b,raw=>({...raw,prompt:raw.prompt+'，另一窗口手写'}));
   }else if(item.change==='close'){
    await ui.dialog.getByRole('button',{name:'关闭',exact:true}).click();
    await ui.dialog.waitFor({state:'hidden'});
   }
   entry.expected=expected;
   await a.evaluate(()=>globalThis.l1Check.releaseAsset());
   if(['before-save','asset-before-save','close-before-save'].includes(item.change)){
    await a.waitForFunction(()=>Boolean(globalThis.l1Check?.releaseCommit),null,{timeout:8000});
    if(item.change==='before-save'){
     expected=await liveSave(b,raw=>({...raw,prompt:raw.prompt+'，提交时的另一窗手写'}));entry.expected=expected;
    }else if(item.change==='close-before-save'){
     await ui.dialog.getByRole('button',{name:'关闭',exact:true}).click();
     await ui.dialog.waitFor({state:'hidden'});
     if(before.referenceDraftVersion)await a.waitForFunction(()=>Boolean(globalThis.l1Check.closeConfirmed),null,{timeout:8000});
    }else{
     const recycled=await rpc(b,'asset.update',{ids:[uploaded],patch:{deletedAt:1720000000000}});
     assert.equal(recycled.ok,true,recycled.error);entry.recycleReturned=true;
    }
    await a.evaluate(()=>globalThis.l1Check.releaseCommit());
    await a.waitForFunction(()=>Boolean(globalThis.l1Check.saved[0]?.reply),null,{timeout:8000});
   }
   if(item.passes===1)await a.waitForFunction(()=>globalThis.l1Check.saved.some(row=>row.reply),null,{timeout:8000});
   await ui.complete();
   const after=await state(b),saves=await a.evaluate(()=>globalThis.l1Check.saved);
   entry.after=after.draft;entry.afterVersion=after.referenceDraftVersion;entry.saves=saves;
   entry.retained=after.assets.some(x=>x.id===uploaded);
   entry.jobDelta=after.jobs.length-before.jobs.length;
   const linked=item.entry==='toolbar'?(after.draft.inputs?.extraSourceIds??[]).includes(uploaded):after.draft.inputs?.whiteId===uploaded;
   entry.linked=linked;entry.successfulWrites=saves.filter(row=>row.reply?.ok===true&&row.reply.data?.saved===true).length;
   if(item.passes===0)assert.deepEqual(wire(after.draft),wire(expected));
   if(item.passes===1)assert.equal(after.draft.prompt,expected.prompt);
   assert.equal(linked,!!item.passes);assert.equal(entry.successfulWrites,item.passes);
   assert.equal(entry.jobDelta,0);assert.equal(entry.retained,true);
   entry.pass=true;
  }catch(error){entry.pass=false;entry.error=String(error.stack??error);}
  finally{await a.close();await b.close();}
 }
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);
 if(Object.values(report.cases).some(item=>!item.pass))process.exitCode=1;
}catch(error){report.failure=String(error.stack??error);process.exitCode=1;}
finally{await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');await context.close();console.log(join(run,'report.json'));}




