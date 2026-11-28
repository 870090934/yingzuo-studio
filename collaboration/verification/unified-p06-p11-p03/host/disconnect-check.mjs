import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {writeFile} from 'node:fs/promises';

const [source,output]=process.argv.slice(2);
createRequire(join(source,'package.json'))('fake-indexeddb/auto');
const load=path=>import(pathToFileURL(join(source,path)).href);
const {Store}=await load('src/background/store.ts');
const {JobManager}=await load('src/background/jobs.ts');
const {DEFAULT_PREFS}=await load('src/shared/defaults.ts');
const db=new Store('disconnect-check-'+crypto.randomUUID());await db.seed();
await db.saveAsset({id:'s',kind:'source',name:'合成样片',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x'],{type:'image/png'}),thumb:new Blob(['x'],{type:'image/webp'})});
let release;
const gate=new Promise(resolve=>release=resolve);
let submitted=0;
const bridge={upload:async()=>{await gate;return '';},submit:async()=>{submitted++;throw Error('port disconnected');},query:async()=>{throw Error('disconnected');}};
try{
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);
 const [job]=await manager.create({kind:'generate',sourceId:'s',prompt:'photo'});
 await delay(30);
 const at30ms=submitted;
 assert.equal(at30ms,0);release();
 const end=Date.now()+10000;
 let row;
 do{row=await db.get('jobs',job.id);if(row.status==='interrupted')break;await delay(10);}while(Date.now()<end);
 assert.equal(row.status,'interrupted');assert.equal(submitted,1);
 await assert.rejects(()=>manager.retry(job.id),/核对/);
 await db.put('jobs',{...job,id:'stale',status:'generating'});await manager.recover();
 assert.equal((await db.get('jobs','stale')).status,'interrupted');assert.equal(submitted,1);
 await writeFile(output,JSON.stringify({at30ms,afterInterruption:submitted,jobId:job.id,originalStatus:row.status,retryRefused:true,recoveredStatus:'interrupted'},null,2));
}finally{release();await db.close();}
