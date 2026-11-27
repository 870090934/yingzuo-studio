import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {newStoryboard,storyboardPresets} from '../../../../src/shared/storyboard-presets.ts';
import {freezeStoryboard} from '../../../../src/shared/storyboard.ts';

const folder=await realpath(process.argv[2]);
assert.match(folder,/YingzuoStudio[\\/]verification[\\/]/i);
const extension=join(folder,'extension');
const manifest=JSON.parse(await readFile(join(extension,'manifest.json'),'utf8'));
assert.ok(!manifest.permissions.includes('nativeMessaging'));
const extensionId=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
 .replace(/./g,x=>'abcdefghijklmnop'[parseInt(x,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const context=await chromium.launchPersistentContext(await mkdtemp(join(folder,'profile-')),{
  executablePath:process.env.CHROMIUM_PATH,offline:true,headless:true,viewport:{width:1440,height:900},
  args:['--disable-background-networking','--disable-sync','--disable-extensions-except='+extension,'--load-extension='+extension],
});
const external=[],errors=[];
await context.route(/^https?:/,route=>{external.push(route.request().url());return route.abort();});
try{
 const url='chrome-extension://'+extensionId+'/index.html?standalone=1';
 const page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(url);await page.locator('.yz-experience').waitFor();
 const [shot]=freezeStoryboard(newStoryboard(storyboardPresets[0]));
 await page.evaluate(async shot=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=16;
  const blob=await new Promise(resolve=>canvas.toBlob(resolve));
  const db=await new Promise((yes,no)=>{const r=indexedDB.open('portrait-studio-v1');r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});
  const tx=db.transaction(['images','assets','jobs','creations'],'readwrite');
  const snapshot={mode:'reference',ratio:'3:4',count:1,batch:'series',prompt:'合成样片',variables:{},preserve:[],storyboard:shot};
  for(const id of ['first','second']){
   const assetId='asset-'+id,jobId='job-'+id,createdAt=Date.now();
   tx.objectStore('images').put({id:assetId,blob,thumb:blob});
   tx.objectStore('assets').put({id:assetId,name:id,kind:'result',width:16,height:16,mime:'image/png',size:blob.size,creationId:id,createdAt,tags:[],collection:'',favorite:false});
   tx.objectStore('creations').put({id,assetId,jobId,createdAt,snapshot,prompt:snapshot.prompt,actualReferenceIds:[]});
   tx.objectStore('jobs').put({id:jobId,kind:'generate',status:'done',stage:'done',snapshot,index:0,groupId:'group',createdAt,updatedAt:createdAt,resultIds:[assetId]});
  }
  await new Promise((yes,no)=>{tx.oncomplete=yes;tx.onabort=()=>no(tx.error);});db.close();
 },shot);
 await page.reload();
 const button=(name)=>page.getByRole('button',{name,exact:true});
 await button('最大化作品与任务').click();
 const rpc=(p,request)=>p.evaluate(async request=>chrome.runtime.sendMessage({portraitStudio:1,op:'series.finalSelection',request}),request);
 const scope={planId:shot.planId,shotId:shot.shot.id};
 const second=await context.newPage();await second.goto(url);
 const stale=(await rpc(second,{op:'read',...scope,creationId:'second'})).data;
 await button('查看作品：first').click();await button('核对本镜正式片').click();await button('设为本镜正式片').click();
 const unchanged=await rpc(second,{op:'read',...scope});assert.equal(unchanged.data.reviewRevision,0);
 await button('确认保存正式片').click();await page.getByText(/正式片操作号/).waitFor();
 const rejected=await rpc(second,{op:'select',...scope,creationId:'second',creationVersion:stale.candidate.creationVersion,expectedReviewRevision:0,requestId:'stale'});
 assert.equal(rejected.ok,false);assert.match(rejected.error,/已变化/);
 await button('查看作品：second').click();await button('核对本镜正式片').click();await button('替换正式片').click();
 // Lose only the response after the original worker has durably committed.
 await page.evaluate(()=>{
   const original=chrome.runtime.sendMessage.bind(chrome.runtime);window.seriesOps=[];
   chrome.runtime.sendMessage=async m=>{
    const result=await original(m);
    if(m.op==='series.finalSelection'){window.seriesOps.push({op:m.request.op,id:m.request.requestId});if(m.request.op==='select'&&result?.ok)throw Error('模拟回执丢失');}
    return result;
   };
 });
 await button('确认保存正式片').click();await button('核对原选片回执').click();
 await page.getByText(/正式片操作号/).waitFor();
 const operations=await page.evaluate(()=>window.seriesOps);
 assert.deepEqual(operations.map(o=>o.op),['select','check']);assert.equal(operations[0].id,operations[1].id);
 const result=await rpc(second,{op:'check',...scope,requestId:operations[1].id});
 assert.equal(result.data.selection.creationId,'second');assert.equal(result.data.previousSelection.creationId,'first');
 const state=await second.evaluate(()=>chrome.runtime.sendMessage({portraitStudio:1,op:'state'}));
 assert.equal(state.data.jobs.length,2);assert.equal(state.data.creations.length,2);
 await second.goto('chrome-extension://'+extensionId+'/index.html?tool=color-studio');
 assert.equal((await rpc(second,{op:'read',...scope})).ok,false);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 await page.screenshot({path:join(folder,'正式片核对.png')});
 await writeFile(join(folder,'series-final.json'),JSON.stringify({version:manifest.version,browser:context.browser().version(),selection:result.data.selection,oldCreationId:result.data.previousSelection.creationId,staleRequest:rejected.error,operations,jobCount:2,creationCount:2,external,errors},null,2));
 console.log('正式片初选、双窗口过期拒绝、替换后按原号核对及受限页面拒绝通过');
}finally{await context.close();}

