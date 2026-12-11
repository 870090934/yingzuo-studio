
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {directorImageIntent,directorReferenceIntent} from '../src/shared/director-image';
import {createDirectorImages} from '../src/background/director-images';
import {createDirectorChat} from '../src/background/director-chat';
import {DraftStore} from '../src/background/draft';
import {Store} from '../src/background/store';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {WorkbenchDraft} from '../src/shared/types';
import type {DirectorChatRead,DirectorChatStart} from '../src/shared/director-chat';

test('explicit one-image requests and reference commands route independently from chat and workbench execution',()=>{
 assert.deepEqual(directorImageIntent('给我出一张 3:4 白底黑线的半身构图参考图，身体微侧，脸朝镜头'),{ratio:'3:4'});
 assert.deepEqual(directorImageIntent('请生成一张１６：９ 的风景海报'),{ratio:'16:9'});
 for(const text of ['你能不能出图？','怎么画一张线稿','请给我写一张图的提示词','生成一张图时，工作台的快速配置会参与吗？',
  '用大雷V1，提交时把它的提示词补进去，不切换快速配置','先聊聊线稿，不要出图'])
  assert.equal(directorImageIntent(text),undefined,text);
 assert.deepEqual(directorReferenceIntent('这张图作为线稿'),{target:{slot:'sketch'},place:true,save:false});
 assert.deepEqual(directorReferenceIntent('把线稿存到资产库'),{target:{slot:'sketch'},place:false,save:true});
 assert.deepEqual(directorReferenceIntent('这张设为线稿，并存到资产库'),{target:{slot:'sketch'},place:true,save:true});
 assert.deepEqual(directorReferenceIntent('这张图作为服装参考'),{target:{slot:'other',group:'服装'},place:true,save:false});
 assert.deepEqual(directorReferenceIntent('这张图作为白模'),{target:{slot:'white'},place:true,save:false});
 assert.deepEqual(directorReferenceIntent('把这张图输出到工作台的服装参考'),{target:{slot:'other',group:'服装'},place:true,save:false});
 assert.deepEqual(directorReferenceIntent('把这张图放到工作台的参考素材区'),{target:{slot:'source'},place:true,save:false});
 assert.deepEqual(directorReferenceIntent('把选中的图片放到灯光2参考'),{target:{slot:'other',group:'灯光2'},place:true,save:false});
 assert.equal(directorReferenceIntent('这张图可以作为线稿吗？'),undefined);
 assert.equal(directorReferenceIntent('把这段提示词写入创作编辑'),undefined);
});

test('chat applies the exact attachment or selected image through the normal draft route without invoking a model',async()=>{
 const db=new Store('director-media-transfer-'+crypto.randomUUID());
 try{
  const prefs=structuredClone(DEFAULT_PREFS);
  prefs.referenceLibraries=['材质效果参考'];
  const keep={name:'服装参考',enabled:true,assetIds:['first']};
  let draft:WorkbenchDraft={prompt:'原工作台正文',inputs:{source:false,identity:false,recipe:true,decompose:false,
   white:false,sketch:true,sketchId:'first',otherReferences:[keep]}};
  const read=async()=>({draft,prefs});
  const drafts=new DraftStore({get:read,set:async patch=>{draft=patch.draft??draft;}});
  const unexpected=async()=>{throw Error('不应发送模型任务');};
  const bridge:JobBridge={upload:unexpected,download:unexpected,cancel:unexpected,query:unexpected,submit:unexpected};
  const media=createDirectorImages(db,new JobManager(db,bridge,async()=>prefs,undefined,undefined),drafts,read,async()=>{});
  const chat=createDirectorChat(db,read,{request:unexpected,upload:unexpected},undefined,media);
  for(const id of ['first','second','unrelated']){
   const blob=new Blob([id],{type:'image/png'});
   await db.saveAsset({id,kind:'source',name:id,width:3,height:4,mime:blob.type,size:blob.size,createdAt:1,
    tags:[],collection:'导演对话图片',favorite:false,blob,thumb:blob});
  }
  const bind=(id:string)=>({id,kind:'asset',revision:'1'});
  let view:DirectorChatRead|undefined;
  async function send(text:string,extra:Partial<DirectorChatStart>={}){
   view=await chat({op:'send',operationId:crypto.randomUUID(),text,references:[],images:[],sendImages:false,
    ...(view?{target:{projectId:null,conversationId:view.conversation.id,expectedRevision:view.conversation.revision}}:{}),...extra}) as DirectorChatRead;
   return view.messages.at(-1)!;
  }
  assert.match((await send('把这张图输出到工作台的服装参考',{images:[bind('second')]})).text,/已将/);
  assert.deepEqual(draft.inputs?.otherReferences,[{...keep,assetIds:['first','second']}]);
  assert.equal((await db.get('assets','second'))?.directorReferenceCollections,undefined);
  assert.match((await send('把这张图放进工作台的材质效果参考，并存到资产库',{references:[bind('first')]})).text,/已保存到.*材质效果参考/);
  assert.deepEqual((await db.get('assets','first'))?.directorReferenceCollections,['材质效果参考']);
  assert.match((await send('把这张图放到白模',{mediaAssetId:'unrelated'})).error??'',/本对话中的图片/);
  assert.match((await send('把这张图放到工作台',{images:[bind('first'),bind('second')]})).error??'',/多张图片/);
  const placement=await send('把选中的图片输出到工作台的线稿',{mediaAssetId:'second'});
  assert.equal(placement.imagePlacement?.currentId,'first');
  assert.equal(draft.inputs?.sketchId,'first');
  await chat({op:'image-replace',projectId:null,conversationId:view!.conversation.id,messageId:placement.id});
  assert.equal(draft.inputs?.sketchId,'second');
  assert.equal(await (await db.get('images','second'))?.blob.text(),'second');
  assert.equal(draft.prompt,'原工作台正文');
  assert.equal((await db.all('jobs')).length,0);
 }finally{await db.close();}
});

test('placing a temporary image is reversible independently of retaining the asset and an explicit retry retains its ID and bytes',async()=>{
 const db=new Store('director-media-'+crypto.randomUUID());
 try{
  const prefs=structuredClone(DEFAULT_PREFS);
  let draft:WorkbenchDraft={prompt:'当前原稿',inputs:{source:false,identity:false,recipe:true,decompose:false,white:false,sketch:true,sketchId:'old-sketch'}};
  const read=async()=>({draft:structuredClone(draft),prefs});
  const drafts=new DraftStore({get:read,set:async patch=>{if(patch.draft)draft=structuredClone(patch.draft as WorkbenchDraft);}});
  const guard=async()=>{throw Error('此测试不应执行模型任务');};
  const bridge:JobBridge={upload:guard,download:guard,cancel:guard,query:guard,submit:guard};
  const media=createDirectorImages(db,new JobManager(db,bridge,async()=>prefs,undefined,undefined),drafts,read,async()=>{});
  const blob=new Blob(['synthetic picture'],{type:'image/png'});
  for(const id of ['old-sketch','rendered']){
   await db.saveAsset({id,kind:'source',name:id,width:3,height:4,mime:blob.type,size:blob.size,createdAt:1,
    tags:[],collection:id==='old-sketch'?'线稿参考':'',favorite:false,directorDraftImage:id==='rendered'?true:undefined,blob,thumb:blob});
  }
  const target={slot:'sketch'} as const;
  const review=await media.place('rendered',target,true);
  assert.equal(review.placement?.currentId,'old-sketch');
  assert.equal((await read()).draft.inputs?.sketchId,'old-sketch');
  assert.equal((await db.get('assets','rendered'))?.directorDraftImage,true);
  const write=db.write.bind(db);
  db.write=async(ops,evidence)=>{
   if(ops.some(row=>row.table==='assets'&&row.id==='rendered'))throw Error('临时入库故障');
   return write(ops,evidence);
  };
  assert.match((await media.place('rendered',target,true,'old-sketch')).text,/已将这张图设为线稿参考.*入库失败/s);
  assert.equal((await read()).draft.inputs?.sketchId,'rendered');
  assert.equal((await read()).draft.prompt,'当前原稿');
  assert.equal((await db.get('assets','rendered'))?.directorDraftImage,true);
  db.write=write;
  assert.match(await media.saveCurrent(target),/已保存/);
  assert.match(await media.saveCurrent(target),/已复用/);
  await media.place('rendered',{slot:'white'},false);
  assert.match(await media.saveCurrent({slot:'white'}),/白模参考/);
  const saved=await db.get('assets','rendered');
  assert.equal(saved?.collection,'线稿参考');
  assert.deepEqual(saved?.directorReferenceCollections,['线稿参考','白模参考']);
  await media.place('rendered',{slot:'source'},false);
  const withSample=(await read()).draft;
  assert.equal(withSample.sourceId,'rendered');
  assert.equal(withSample.inputs?.sketchId,'rendered');
  assert.equal(withSample.inputs?.whiteId,'rendered');
  assert.equal(await (await db.get('images','rendered'))?.blob.text(),await blob.text());
  assert.equal((await db.all('assets')).length,2);
  assert.equal((await db.all('jobs')).length,0);
 }finally{await db.close();}
});
