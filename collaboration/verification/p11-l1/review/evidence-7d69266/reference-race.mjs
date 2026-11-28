import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const [source,out,commit]=process.argv.slice(2);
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
const report={commit,worker:hash(await readFile(join(extension,'background.js'))),ui:hash(await readFile(join(extension,'ui.js'))),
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
try{
 const initializer=await opened();await seed(initializer);await initializer.reload();
 await openLibrary(initializer);await openTile(initializer,'sample-a','独审样片甲');
 await initializer.getByRole('button',{name:'用作样片',exact:true}).click();
 const start=await wait(async()=>{const s=await state(initializer);return s.draft.sourceId==='sample-a'&&s;},'source A not persisted');
 const a=await opened(), b=await opened();
 await a.bringToFront();
 await a.getByRole('button',{name:'添加白模参考',exact:true}).click();
 const picker=a.getByRole('region',{name:'添加白模参考窗口'});
 await picker.waitFor();
 await a.evaluate(()=>{
  const original=chrome.runtime.sendMessage.bind(chrome.runtime);
  globalThis.l1Gate={held:false,released:false,saves:[]};
  chrome.runtime.sendMessage=async(payload,...args)=>{
   const reply=await original(payload,...args);
   if(payload.op==='draft.save')globalThis.l1Gate.saves.push({sourceId:payload.sourceId,whiteId:payload.inputs?.whiteId,expectedSource:payload.expectedDraft?.sourceId,reply});
   if(payload.op==='asset.add'){
    globalThis.l1Gate.committedAsset=reply.data?.id;globalThis.l1Gate.held=true;
    await new Promise(res=>{globalThis.l1Gate.release=()=>{globalThis.l1Gate.released=true;res();};});
   }
   return reply;
  };
 });
 await picker.locator('input[type=file]').setInputFiles({name:'独审白模晚到.png',mimeType:'image/png',buffer:fileImage});
 await a.waitForFunction(()=>globalThis.l1Gate?.held);
 const uploaded=await a.evaluate(()=>globalThis.l1Gate.committedAsset);assert.ok(uploaded);
 await b.bringToFront();
 const remote=await state(b);
 const remoteSave=await rpc(b,'draft.save',{...remote.draft,sourceId:'sample-b',expectedDraft:remote.draft});
 report.remoteSave=remoteSave;
 assert.equal(remoteSave.ok,true,remoteSave.error);
 assert.equal(remoteSave.data.saved,true);
 const before=await wait(async()=>{const s=await state(b);return s.draft.sourceId==='sample-b'&&s;},'source B not persisted');
 assert.equal(before.draft.inputs?.whiteId,undefined);
 await a.bringToFront();
 await a.waitForFunction(()=>document.querySelector('.slot-source img')?.getAttribute('data-preview-asset')==='sample-b');
 await a.evaluate(()=>globalThis.l1Gate.release());
 await wait(async()=>!(await picker.isVisible())||!(await picker.getAttribute('aria-busy')==='true'),'upload UI finished');
 const after=await state(b);
 const requests=await a.evaluate(()=>globalThis.l1Gate.saves);
 report.cases.staleUploadAcrossSource={selectionSourceAtStart:start.draft.sourceId,anotherWindowSourceAtCommit:before.draft.sourceId,
  uploaded,after:after.draft,retainedUploadedInLibrary:after.assets.some(asset=>asset.id===uploaded),
  jobsDelta:after.jobs.length-before.jobs.length,requests,pass:after.draft.sourceId==='sample-b'&&after.draft.inputs?.whiteId!==uploaded};
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);
}catch(e){report.failure=String(e.stack??e);throw e;}
finally{await writeFile(join(run,'report.json'),JSON.stringify(report,null,2)+'\n');await context.close();console.log(join(run,'report.json'));}
