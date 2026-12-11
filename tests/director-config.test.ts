import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {directorConfigRequest,readDirectorConfigView} from '../src/background/director-config';
import {createDirectorBusiness} from '../src/background/director-business';
import {createDirectorChat} from '../src/background/director-chat';
import {Store} from '../src/background/store';
import {writeTemplateSave} from '../src/background/template-save';
import {DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {templateSaveDigest} from '../src/shared/template-save';
import {readDirectorConfig,readDirectorModulePack,type DirectorConfigView} from '../src/shared/director-config';
import type {NativeClient} from '../src/background/native';
import type {DirectorChatRead} from '../src/shared/director-chat';

const files=async()=>{
 const read=async(name:string)=>JSON.parse(await readFile(new URL('../examples/director/'+name,import.meta.url),'utf8'));
 return {config:readDirectorConfig(await read('映作导演配置示例.json')),pack:await read('映作专业知识和技能包示例.json')};
};
test('director package imports, version restores and disabled modules cannot be read',async()=>{
 const db=new Store('director-config-'+crypto.randomUUID());
 try{
  const {config,pack}=await files();
  assert.equal(readDirectorModulePack(pack).length,2);
  assert.throws(()=>readDirectorConfig({...config,token:'bad'}),/未知字段/);
  assert.equal((await readDirectorConfigView(db)).config.settings.autoImages,true);
  await directorConfigRequest(db,{op:'save',config,expectedRevision:0});
  let view=await directorConfigRequest(db,{op:'import-modules',pack,expectedRevision:1}) as DirectorConfigView;
  await assert.rejects(directorConfigRequest(db,{op:'save',config,expectedRevision:1}),/已更新/);
  await assert.rejects(directorConfigRequest(db,{op:'import-modules',pack,expectedRevision:2}),/已存在/);
  const business=createDirectorBusiness(db,async()=>({}),null as never,async()=>{});
  const context={scope:{projectId:null,conversationId:'fixture'},turnId:'one',allowWorkbench:true,check(){},rpc:async()=>{}};
  const [known,disabled]=view.config.modules;
  const found=await business.invoke('knowledge_search',{query:'参考图'},context) as any[];
  assert.deepEqual(found.map(item=>item.id),[known.id]);
  assert.equal(found[0].body,undefined);
  assert.equal((await business.invoke('knowledge_read',{id:known.id,version:1},context) as any).body,known.body);
  await assert.rejects(business.invoke('knowledge_read',{id:disabled.id,version:1},context),/未启用/);
  view=await directorConfigRequest(db,{op:'save',expectedRevision:2,config:{...view.config,
   modules:[{...known,title:'新标题'},disabled],deniedTools:['knowledge_read']}}) as DirectorConfigView;
  assert.equal(view.config.modules[0].version,2);
  await assert.rejects(business.invoke('knowledge_read',{id:known.id,version:2},context),/已停用/);
  view=await directorConfigRequest(db,{op:'restore-module',expectedRevision:3,id:known.id,version:1}) as DirectorConfigView;
  assert.equal(view.config.modules.find(item=>item.id===known.id)?.version,3);
  assert.deepEqual(view.config.deniedTools,['knowledge_read']);
  view=await directorConfigRequest(db,{op:'restore',expectedRevision:4,revision:0}) as DirectorConfigView;
  assert.equal(view.revision,5);
  assert.equal(view.config.modules.length,0);
 }finally{await db.close()}
});

test('saved system prompt reaches the genuine native chat request and knowledge stays out of ordinary chat',async()=>{
 const db=new Store('director-config-chat-'+crypto.randomUUID());
 try{
  const {config,pack}=await files();
  await directorConfigRequest(db,{op:'save',expectedRevision:0,config:{...config,modules:pack.modules,
   settings:{...config.settings,model:'gpt-6.2-sol'}}});
  let call:Record<string,any>|undefined;
  let finish:(value:any)=>void=()=>{};
  const adapter={request(op:string,data:Record<string,unknown>){
   assert.equal(op,'director.chat');call=data;
   return new Promise(resolve=>{finish=resolve;});
  }} as Pick<NativeClient,'request'|'upload'>;
  const handle=createDirectorChat(db,async()=>({}),adapter,createDirectorBusiness(db,async()=>({}),null as never,async()=>{}));
  const result=await handle({op:'send',operationId:crypto.randomUUID(),text:'你好',references:[],images:[],sendImages:false}) as DirectorChatRead;
  assert.equal(call?.settings.systemPrompt,config.settings.systemPrompt);
  assert.equal(call?.text,'你好');
  assert.equal(call?.businessTools,undefined);
  assert(!JSON.stringify(call).includes(pack.modules[0].body));
  finish({text:'核验回复'});
  for(let i=0;i<20;i++){
   const resultView=await handle({op:'read',projectId:null,conversationId:result.conversation.id}) as DirectorChatRead;
   if(!resultView.active)return;
   await new Promise(resolve=>setImmediate(resolve));
  }
  assert.fail('回复未保存');
 }finally{await db.close()}
});

test('director derives from a real immutable template version with an exact save receipt',async()=>{
 const db=new Store('director-recipe-'+crypto.randomUUID());
 try{
  await db.seed();
  const source=DEFAULT_TEMPLATES.find(row=>row.kind==='body')!;
  const name='派生配方核验',text='沿用原人物的自然比例，保留肩线。';
  const business=createDirectorBusiness(db,async()=>({}),null as never,async()=>{});
  const scope={projectId:null,conversationId:'recipe-fixture'};
  const rpc=async (message:Record<string,any>)=>{
   assert.equal(message.op,'template.saveExact');
   assert.equal(await templateSaveDigest(message.template,message.derivedFrom),message.key.digest);
   const stored={...message.template,id:'child-recipe',version:1,createdAt:1,updatedAt:1};
   const receipt=await writeTemplateSave(db,message.key,stored,[{table:'templates',value:stored}],message.derivedFrom);
   return {state:'recorded',receipt};
  };
  const context={scope,turnId:'recipe-turn',allowWorkbench:true,check(){},rpc};
  const params={sourceId:source.id,version:source.version,name,text};
  await assert.rejects(business.invoke('save_recipe',params,context),/另存衍生版本/);
  const proposed=await business.invoke('save_recipe',{...params,derive:true},context) as {actionId:string};
  const card=await business.confirm(scope,proposed.actionId,['recipe']);
  assert.equal(card.status,'recorded',card.blocked??'未返回配方写入回执');
  assert.equal(card.receipt?.id,'child-recipe');
  assert.equal((await db.get('templates','child-recipe'))?.instruction,text);
  assert.deepEqual(await db.get('templates',source.id),source);
 }finally{await db.close();}
});
