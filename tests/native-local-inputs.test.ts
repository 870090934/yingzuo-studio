import {test} from 'node:test';
import type {TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,readdir,realpath,rm,rmdir,symlink,unlink,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {build} from 'esbuild';
import sharp from 'sharp';
import {LocalStore} from '../native/storage';
import type {CodexRunner} from '../native/codex';
import type {ImageRef,JobInput,NativeJob,OutputImage} from '../native/types';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
async function fixture(t:TestContext){
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-local-inputs-'));t.after(async()=>{assert(path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep));await rm(root,{recursive:true,force:true});});
 const store=new LocalStore(root);await store.init();const calls:{method:string;params:any}[]=[];let inspectTurn:((params:any)=>Promise<void>)|undefined;
 const client={onEvent:(_event:any)=>{},onFailure:(_error:Error)=>{},close:async()=>{},rpc:async(method:string,params:any)=>{calls.push({method,params});if(method==='thread/start')return {thread:{id:'test-thread'}};if(method==='turn/start'){await inspectTurn?.(params);queueMicrotask(()=>{client.onEvent({method:'item/completed',params:{threadId:'test-thread',item:{type:'agentMessage',id:'text',text:'模拟反推完成'}}});client.onEvent({method:'turn/completed',params:{threadId:'test-thread',turn:{status:'completed'}}});});return {turn:{id:'test-turn'}};}throw Error('Unexpected RPC');}};
 const key='testCodexSession_'+randomUUID();(globalThis as any)[key]=client;t.after(()=>{delete (globalThis as any)[key];});
 // Only replace the external app-server connection; execute the real runner, image store and input assembly.
 const output=await build({entryPoints:['native/codex.ts'],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',plugins:[{name:'in-memory-app-server',setup(builder){builder.onLoad({filter:/[\\/]app-server\.ts$/},()=>({contents:`export const findCodex=async()=>"mock-only";export const isolatedAppServer=async()=>globalThis[${JSON.stringify(key)}];`,loader:'ts'}));}}]});
 const module={exports:{}};new Function('require','module','exports',output.outputFiles[0].text)(createRequire(new URL('../package.json',import.meta.url)),module,module.exports);
 const Runner=(module.exports as {CodexRunner:typeof CodexRunner}).CodexRunner;const runner=new Runner(store);
 const run=async(images:ImageRef[],id=randomUUID(),signal=new AbortController().signal,kind:JobInput['kind']='reverse')=>{const input:JobInput={jobId:id,kind,prompt:'描述这些测试图片',ratio:'1:1',images};const job:NativeJob={id,kind,state:'running',stage:'读取图片',createdAt:1};return runner.run(job,input,signal,async()=>{});};
 return {root,store,calls,run,inspectTurn:(callback:(params:any)=>Promise<void>)=>{inspectTurn=callback;}};
}

test('the real CodexRunner assembles all 99 localImage slots in order without inline base64',async t=>{
 const {store,calls,run,inspectTurn}=await fixture(t);const buffers=[png,await sharp(png).jpeg().toBuffer(),await sharp(png).webp().toBuffer()];
 const assets:OutputImage[]=[];for(const bytes of buffers)assets.push(await store.putImage(bytes));
 const images:ImageRef[]=Array.from({length:99},(_,i)=>({key:assets[i%3].key,role:i%3===1?'identity':'source'}));const id=randomUUID();
 inspectTurn(async turn=>{for(const [i,picture] of turn.input.slice(1).entries()){assert.equal(picture.type,'localImage');assert.equal(path.dirname(picture.path),await realpath(path.join(store.workPath(id),'inputs')));assert.deepEqual(await readFile(picture.path),buffers[i%3]);}});
 await run(images,id);
 const turn=calls.find(c=>c.method==='turn/start')!.params;const pictures=turn.input.slice(1);assert.equal(pictures.length,99);assert.equal(turn.input[0].type,'text');
 for(const [i,picture] of pictures.entries()){
  assert.equal(picture.type,'localImage');assert.equal(picture.url,undefined);assert.equal(path.extname(picture.path),['.png','.jpg','.webp'][i%3]);await assert.rejects(()=>readFile(picture.path),{code:'ENOENT'});
 }
 assert.equal(new Set(pictures.map((picture:any)=>picture.path)).size,3);assert.equal(pictures[0].path,pictures[3].path);
 const json=JSON.stringify(turn);assert(json.length<100*1024);assert.doesNotMatch(json,/data:image|base64/);assert.deepEqual(await readdir(path.join(store.workPath(id),'inputs')),[]);assert.deepEqual(await readFile(store.assetPath(assets[0].key)),png);
});

test('generation binds every reference to this turn and offers attachment-count input only within its supported range',async t=>{
 const {store,calls,run}=await fixture(t);const asset=await store.putImage(png);
 for(const count of [0,1,5,6]){
  calls.length=0;
  const images:ImageRef[]=Array.from({length:count},()=>({key:asset.key,role:'source'}));
  // The fixture returns only text. Missing image output must still fail without a second turn.
  await assert.rejects(()=>run(images,randomUUID(),new AbortController().signal,'generate'),/图片/);
  const instructions=calls.find(call=>call.method==='thread/start')!.params.developerInstructions as string;
  const turns=calls.filter(call=>call.method==='turn/start');assert.equal(turns.length,1);
  if(count>0)assert.deepEqual(JSON.parse(instructions.split('\n').at(-1)!),turns[0].params.input.slice(1).map((item:{path:string})=>item.path));
  if(count===1||count===5)assert.ok(instructions.includes('num_last_images_to_include='+count));
  else assert.ok(!instructions.includes('num_last_images_to_include'));
 }
});

test('localImage staging rejects a junction in the content-addressed asset store',async t=>{
 const {root,store,calls,run}=await fixture(t);const asset=await store.putImage(png);const outside=path.join(root,'outside-assets');await mkdir(outside);await writeFile(path.join(outside,asset.key),png);await unlink(store.assetPath(asset.key));await rmdir(path.join(root,'assets'));await symlink(outside,path.join(root,'assets'),process.platform==='win32'?'junction':'dir');
 await assert.rejects(()=>run([{key:asset.key,role:'source'}]),/链接|校验|图片/);assert.equal(calls.length,0);
});

test('localImage staging rejects an inputs junction instead of writing outside the task directory',async t=>{
 const {root,store,calls,run}=await fixture(t);const asset=await store.putImage(png);const id=randomUUID(),outside=path.join(root,'outside-inputs');await mkdir(outside);await mkdir(store.workPath(id));await symlink(outside,path.join(store.workPath(id),'inputs'),process.platform==='win32'?'junction':'dir');
 await assert.rejects(()=>run([{key:asset.key,role:'source'}],id),/链接|目录/);assert.equal(calls.length,0);assert.deepEqual(await readdir(outside),[]);
});

test('tampered image bytes fail before any app-server call and never become a localImage path',async t=>{
 const {store,calls,run}=await fixture(t);const asset=await store.putImage(png);await writeFile(store.assetPath(asset.key),Buffer.from('not the hashed image'));
 await assert.rejects(()=>run([{key:asset.key,role:'source'}]),/校验/);assert.equal(calls.length,0);
});

test('an image preparation failure cleans only the already staged inputs',async t=>{
 const {store,calls,run}=await fixture(t);const first=await store.putImage(png),second=await store.putImage(await sharp(png).jpeg().toBuffer());await writeFile(store.assetPath(second.key),Buffer.from('tampered'));const id=randomUUID();
 await assert.rejects(()=>run([{key:first.key,role:'source'},{key:second.key,role:'identity'}],id),/校验/);assert.equal(calls.length,0);assert.deepEqual(await readdir(path.join(store.workPath(id),'inputs')),[]);assert.deepEqual(await readFile(store.assetPath(first.key)),png);
});
