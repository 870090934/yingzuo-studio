import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {LocalStore} from '../native/storage';
import {NativeService} from '../native/service';
import {validateRequest} from '../native/protocol';
import {DirectorConfigInbox} from '../native/director-config-inbox';
import {Store} from '../src/background/store';
import {directorConfigRequest,readDirectorConfigView} from '../src/background/director-config';
import {createDirectorImportSync} from '../src/background/director-import-sync';
import type {NativeClient} from '../src/background/native';
import type {DirectorConfig,DirectorModule} from '../src/shared/director-config';

test('local director import preserves permissions and history and acknowledges exactly once across restarts',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'director-import-'));
 const disk=new LocalStore(directory);
 const inbox=new DirectorConfigInbox(path.join(directory,'director-config-inbox'));
 const service=new NativeService(disk,undefined as never);
 const db=new Store('director-import-'+crypto.randomUUID());
 const module:DirectorModule={id:'camera',kind:'knowledge',version:1,scope:'custom',title:'自定义镜头',tags:['镜头'],enabled:true,body:'保留手工知识。'};
 const base:DirectorConfig={format:'yingzuo.director',schema:1,name:'原导演',settings:{model:'gpt-6.2-sol',effort:'low',budget:8000,
  includeWorkbench:true,autoImages:false,instructions:'保留用户偏好',systemPrompt:'原正文。'},deniedTools:['prepare_task'],maxTaskImages:2,
  memories:[{id:'saved',title:'长期偏好',kind:'aesthetic',projectId:null,body:'保留。'}],modules:[module]};
 const pack:DirectorConfig={...base,name:'新导演',settings:{...base.settings,model:null,autoImages:true,autoSavePlans:true,
  systemPrompt:'包正文逐字保存。'},deniedTools:[],maxTaskImages:99,memories:[],
  modules:[{...module,scope:'specialized',title:'新摄影模块',body:'两个镜头方案。'}]};
 let notifyCount=0,failAck=true;
 const native={async request<T>(op:string,request:Record<string,unknown>){
  if(op==='director.config.ack'&&failAck){failAck=false;throw Error('断线');}
  return await service.handle(validateRequest({id:crypto.randomUUID(),op,...request})) as T;
 }} satisfies Pick<NativeClient,'request'>;
 try{
  await directorConfigRequest(db,{op:'save',config:base,expectedRevision:0});
  const ticket=await inbox.stage(pack);
  await assert.rejects(createDirectorImportSync(db,native,async()=>{notifyCount++;})(true),/断线/);
  const staged=await inbox.status(ticket.id);
  assert.equal(staged.state,'pending');
  assert.equal(await inbox.next(crypto.randomUUID()),null);
  const applied=await readDirectorConfigView(db);
  assert.deepEqual(applied.config.settings,{...base.settings,systemPrompt:pack.settings.systemPrompt});
  assert.deepEqual(applied.config.deniedTools,base.deniedTools);
  assert.equal(applied.config.maxTaskImages,base.maxTaskImages);
  assert.deepEqual(applied.config.memories,base.memories);
  assert.deepEqual(applied.config.modules,[module,{...pack.modules[0],id:'camera-import'}]);
  assert.equal(applied.revision,2);
  assert.deepEqual(await directorConfigRequest(db,{op:'version',revision:1}),base);

  const sync=createDirectorImportSync(db,native,async()=>{notifyCount++;});
  await Promise.all([sync(true),sync(true)]);
  const receipt=await inbox.status(ticket.id);
  assert.deepEqual(receipt,{id:ticket.id,submittedAt:ticket.submittedAt,state:'applied',revision:2,modules:2});
  assert.equal((await readDirectorConfigView(db)).revision,2);
  assert.equal(notifyCount,2);
  const same=await inbox.stage(pack);
  await sync(true);
  assert.equal((await inbox.status(same.id)).state,'applied');
  assert.equal((await readDirectorConfigView(db)).revision,2);
  assert.throws(()=>validateRequest({id:'test',op:'director.config.next',profile:'../../other'}),/编号/);
  assert.throws(()=>validateRequest({id:'test',op:'director.config.next',profile:crypto.randomUUID(),path:'secret'}),/不支持的字段/);
  await assert.rejects(inbox.stage({...pack,credentials:'invalid'}),/未知字段/);
 }finally{await db.close();}
});
