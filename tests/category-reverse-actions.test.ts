import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assertCategoryMaterialSend,canViewCategoryMaterialAsset,CategoryReverseActions,categoryCatalogPrefix,categoryGrantId,categoryMaterialTrace,type CategoryGrantScope,type CategoryImageMeta,type CategoryMaterial,type CategoryOutput} from '../src/background/category-reverse-actions';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate';
import {blank} from '../src/shared/configurator';
import {LookDraft,lookDraftId,type Ledger} from '../src/background/look-draft';
import {Store} from '../src/background/store';
import type {Asset,AssetMeta} from '../src/shared/types';
import {digest} from '../src/background/look-owners';
import {categoryIdentity} from '../src/shared/category-reverse-actions';
import type {CategoryActionRow,CategoryActionSelections} from '../src/shared/category-reverse-actions';

const scope='isolated-actions-ui';
const picture=new Blob(['isolated synthetic image'],{type:'image/png'});
const grants:CategoryGrantScope[]=['localPreview','catalogSave','currentReference','parameterAdopt','archiveExport'];
const allFalse={saveAsset:false,referenceImage:false,adoptParameters:false};
const source:AssetMeta={id:'source-fixture',kind:'source',name:'合成样片',createdAt:100,mime:'image/png',width:1,height:1,
 size:picture.size,favorite:false,tags:[],collection:''};
const foundation=(id:string):CategoryOutput=>({outputId:id,outputRevision:1,outputSetId:'same-set',track:'image',
 categoryId:'white',sourceId:source.id,sourceRevision:source.createdAt,sourceName:'合成样片',callId:'image-call',
 attemptId:'image-attempt',attemptSource:'offline-synthetic',grantRevision:1,grants:[...grants],image:picture});
function observed(value='深棕柔化眼线'){
 return {id:'o1',group:'makeup',target:'单人眼线',evidence:'上眼睑有一条细线',interpretation:'妆容观察',
  certainty:'observed',candidate:{libraryId:'makeup_styling',variableId:'eyeliner',value}};
}
function textOutput(id:string,value?:string):CategoryOutput{
 return {...foundation(id),track:'text',categoryId:'makeup',callId:'text-call',attemptId:'text-attempt',
  image:undefined,text:'合成样片可见细眼线。',observations:[observed(value)]};
}
async function harness(context:{existing?:boolean;isOfflineFixture?:boolean}={}){
 const db=new Store(crypto.randomUUID());
 const memory:Record<string,unknown>={draft:{sourceId:source.id,prompt:'手写原配方不变',
  inputs:{source:false,recipe:true,identity:false,decompose:false,white:!!context.existing,
   ...(context.existing?{whiteId:'old-white'}:{})}}};
 const workbench=new LookDraft(db,{get:async keys=>Object.fromEntries((typeof keys==='string'?[keys]:keys).map(k=>[k,memory[k]])),
  set:async values=>Object.assign(memory,values)});
 await db.saveAsset({...source,blob:picture,thumb:picture});
 await workbench.start();
 const outputs=new Map([['image1',foundation('image1')],['text1',textOutput('text1')],['text2',textOutput('text2')]]);
 const make=()=>new CategoryReverseActions(workbench,async id=>outputs.get(id),{isOfflineFixture:context.isOfflineFixture??true,
  prepareImage:async (blob,name)=>({
   ...source,id:'normalized-picture',name,blob,thumb:picture,size:blob.size} satisfies Asset)});
 return {db,workbench,outputs,actions:make(),make};
}
function row(o:CategoryOutput,selections:Partial<CategoryActionSelections>,revision=1):CategoryActionRow{
 return {sourceId:o.sourceId,sourceRevision:o.sourceRevision,callId:o.callId,attemptId:o.attemptId,outputId:o.outputId,outputRevision:o.outputRevision,outputSetId:o.outputSetId,track:o.track,
  selections:{...allFalse,...selections},...(selections.referenceImage?{referenceTarget:{targetId:'white',targetRevision:revision}}:{}),
  ...(selections.adoptParameters?{parameterTarget:{targetId:'makeup_styling',targetRevision:revision,keys:['eyeliner']}}:{})};
}
const req=(p:{previewId?:string;previewDigest?:string},operationId:string)=>({operationId,previewId:p.previewId!,previewDigest:p.previewDigest!});

test('discovery and selection previews are zero-write, isolated from stale/send-active slots',async t=>{
 const {db,workbench,outputs,actions}=await harness({existing:true});t.after(()=>db.close());
 const original=await workbench.current(),snapshot=await db.all('meta');
 const input=outputs.get('image1')!;
 const found=await actions.discover(input.outputId,1);
 assert.deepEqual(found.referenceTargets,[{targetId:'white',targetRevision:1,label:'白模参考',selectedForSending:true}]);
 assert.equal((await actions.preview([row(input,{})],scope)).canConfirm,false);
 const denied=await actions.preview([row(input,{saveAsset:true,referenceImage:true})],scope);
 assert.equal(denied.canConfirm,false);
 assert.match(denied.issues.join(' '),/取消发送/);
 assert.deepEqual(await workbench.current(),original);
 assert.deepEqual(await db.all('meta'),snapshot);
 const unverified=await harness({isOfflineFixture:false});t.after(()=>unverified.db.close());
 await assert.rejects(unverified.actions.discover('image1',1),/无权/);
});

test('an approved batch materializes separate image/text and uses original owner once, without enabling sending',async t=>{
 const {db,workbench,outputs,actions,make}=await harness();t.after(()=>db.close());
 const original=(await workbench.current())!.draft;
 const image=outputs.get('image1')!,text=outputs.get('text1')!;
 const found=await actions.discover('text1',1);
 assert.equal(found.parameterTargets[0]?.keys[0]?.optionId,'MU_LINER_SOFT');
 const p=await actions.preview([row(image,{saveAsset:true,referenceImage:true}),row(text,{saveAsset:true,adoptParameters:true})],scope);
 assert.equal(p.canConfirm,true,JSON.stringify(p.issues));
 await assert.rejects(actions.confirm(req(p,'approve-attempt'),scope,false),/明确确认/);
 const receipt=await actions.confirm(req(p,'combined'),scope,true);
 assert.equal(receipt!.rows.length,4);
 const draft=(await workbench.current())!.draft;
 assert.equal(draft.prompt,original.prompt);
 assert.equal(draft.inputs?.white,false);
 assert.match(draft.inputs?.whiteId??'',/^classified-/);
 assert.deepEqual(draft.inputs?.parameters?.flatMap(block=>block.optionIds??[]),['MU_LINER_SOFT']);
 assert.equal(draft.inputs?.parameters?.[0].id,'makeup_styling');
 const history=await make().query('combined',scope);
 assert.deepEqual(history,receipt);
 assert.deepEqual(await make().confirm(req(p,'combined'),scope,false),receipt);
 assert.equal(await make().query('combined','another-client'),null);
 assert.equal((await db.all('meta')).filter(m=>m.id.startsWith(categoryCatalogPrefix)).length,2);
 await assert.rejects(actions.confirm(req(p,'extra-consumption'),scope,true),/失效/);
});

test('a shared change cannot be undone through one source, and existing values have no undo ownership',async t=>{
 const {db,workbench,outputs,actions}=await harness();t.after(()=>db.close());
 const before=structuredClone((await workbench.current())!.draft);
 const a=outputs.get('text1')!,b=outputs.get('text2')!;
 const p=await actions.preview([row(a,{adoptParameters:true}),row(b,{adoptParameters:true})],scope);
 assert.equal(p.canConfirm,true,JSON.stringify(p.issues));
 const receipt=(await actions.confirm(req(p,'shared-owner'),scope,true))!;
 assert.equal(receipt.rows[0].mutationGroupId,receipt.rows[1].mutationGroupId);
 const generation=(await workbench.current())!.revision;
 const partial=await actions.previewUndo(receipt.receiptId,[receipt.rows[0].actionId],scope);
 assert.equal(partial.canConfirm,false);
 assert.match(partial.issues.join(' '),/全部贡献/);
 assert.equal((await workbench.current())!.revision,generation);
 const existing=await actions.preview([row(a,{adoptParameters:true},generation+1)],scope);
 const already=(await actions.confirm(req(existing,'existing'),scope,true))!;
 assert.equal(already.rows[0].status,'already-present');
 assert.equal((await actions.previewUndo(already.receiptId,[already.rows[0].actionId],scope)).canConfirm,false);
 const undo=await actions.previewUndo(receipt.receiptId,receipt.rows.map(r=>r.actionId),scope);
 assert.equal(undo.canConfirm,true,JSON.stringify(undo.issues));
 await actions.undo({...req(undo,'shared-undo'),receiptId:receipt.receiptId},scope,true);
 assert.deepEqual((await workbench.current())!.draft,before);
});

test('changed locks, permissions and stale approvals cannot leave partial assets or replace a later draft',async t=>{
 const h=await harness();t.after(()=>h.db.close());
 const {db,workbench,outputs,actions}=h;
 const image=outputs.get('image1')!;
 const p=await actions.preview([row(image,{saveAsset:true,referenceImage:true})],scope);
 assert.equal(p.canConfirm,true);
 await db.put('meta',{id:categoryGrantId(image.outputId),value:{outputId:image.outputId,outputRevision:1,sourceId:source.id,
  sourceRevision:source.createdAt,grantRevision:2,scopes:['localPreview','catalogSave']}});
 await assert.rejects(actions.confirm(req(p,'withdrawn'),scope,true),/预览已失效/);
 assert.equal((await db.all('assets')).length,1);
 assert.equal((await workbench.current())!.draft.inputs?.whiteId,undefined);
 const text=outputs.get('text1')!;
 const tp=await actions.preview([row(text,{adoptParameters:true})],scope);
 const receipt=(await actions.confirm(req(tp,'text-apply'),scope,true))!;
 const s=(await workbench.current())!;
 await workbench.set({draft:{...s.draft,prompt:'后写内容'}});
 await workbench.set({draft:s.draft});
 const old=await actions.previewUndo(receipt.receiptId,[receipt.rows[0].actionId],scope);
 assert.equal(old.canConfirm,false);
 assert.match(old.issues.join(' '),/代次/);
});

test('white and sketch targets use independent slots, and conflicting or locked keys write neither track',async t=>{
 const {db,workbench,outputs,actions}=await harness();t.after(()=>db.close());
 const white=outputs.get('image1')!,sketch={...foundation('sketch1'),categoryId:'sketch'};
 outputs.set(sketch.outputId,sketch);
 const first=await actions.preview([row(white,{saveAsset:true,referenceImage:true}),{
  ...row(sketch,{saveAsset:true,referenceImage:true}),referenceTarget:{targetId:'sketch',targetRevision:1}}],scope);
 assert.equal(first.canConfirm,true);
 await actions.confirm(req(first,'both-slots'),scope,true);
 const saved=(await workbench.current())!;
 assert(saved.draft.inputs?.whiteId&&saved.draft.inputs.sketchId);
 assert.notEqual(saved.draft.inputs.whiteId,saved.draft.inputs.sketchId);
 assert.equal(saved.draft.inputs.white,false);
 assert.notEqual(saved.draft.inputs.sketch,true);
 const a=outputs.get('text1')!,b=textOutput('text2','短上扬眼尾');
 outputs.set(b.outputId,b);
 const revision=saved.revision+1,baseline=await db.all('meta');
 const attempt=await actions.preview([row(a,{saveAsset:true,adoptParameters:true},revision),row(b,{adoptParameters:true},revision)],scope);
 assert.equal(attempt.canConfirm,false);
 assert.equal(attempt.rows.filter(item=>item.status==='conflict').length,2);
 assert.deepEqual(await db.all('meta'),baseline);
 await db.put('meta',{id:'parameter-library:makeup_styling',value:{id:'makeup_styling',version:1,config:{
  choice:blank(),favorites:[],compact:false,cards:false,preset:'',lockedVariables:['eyeliner']}}});
 const locked=await actions.preview([row(a,{saveAsset:true,adoptParameters:true},revision)],scope);
 assert.equal(locked.canConfirm,false);
 assert.match(locked.issues.join(' '),/已锁定/);
 assert.equal((await db.all('meta')).filter(item=>item.id.startsWith(categoryCatalogPrefix)).length,2);
});

test('asset trace discloses only saved and still permitted segments and does not recreate missing records',async t=>{
 const {db,outputs,actions}=await harness();t.after(()=>db.close());
 const image=outputs.get('image1')!;
 image.trace={outputId:image.outputId,outputRevision:image.outputRevision,attemptId:image.attemptId,parts:{
  originalInstruction:{attemptId:image.attemptId,status:'available',disclosed:{view:'已批准查看原始指令','save-with-asset':'准入原始指令'}},
  submittedPrompt:{attemptId:image.attemptId,status:'available',disclosed:{view:'私有片段','save-with-asset':'禁止保存片段'}}
 }};
 const grant={outputId:image.outputId,outputRevision:1,sourceId:source.id,sourceRevision:source.createdAt,grantRevision:2,
  scopes:grants,traceRights:{originalInstruction:['view','save-with-asset'],submittedPrompt:['view']}};
 await db.put('meta',{id:categoryGrantId(image.outputId),value:grant});
 const approval=await actions.preview([row(image,{saveAsset:true})],scope);
 await actions.confirm(req(approval,'trace-asset'),scope,true);
 const item=(await db.get('meta',categoryCatalogPrefix+'image1:1'))!.value as CategoryMaterial;
 assert.deepEqual(item.trace,{originalInstruction:'准入原始指令'});
 assert.deepEqual(await categoryMaterialTrace(db,item,'view'),item.trace);
 assert.deepEqual(await categoryMaterialTrace(db,item,'copy'),{});
 await db.put('meta',{id:categoryGrantId(image.outputId),value:{...grant,grantRevision:3,traceRights:{}}});
 assert.deepEqual(await categoryMaterialTrace(db,item,'view'),{});
 const zipped=await readBackup(await exportBackup(db,DEFAULT_PREFS));
 assert.equal(zipped.manifest.categoryMaterials?.materials[0].trace,undefined);
});

test('reference permissions never grant model sending, and revocation redacts persisted history',async t=>{
 const {db,workbench,outputs,actions,make}=await harness();t.after(()=>db.close());
 const input=outputs.get('image1')!;
 const found=await actions.discover(input.outputId,1);
 assert.equal(found.actions.referenceImage.requiresSave,true);
 const only=await actions.preview([row(input,{referenceImage:true})],scope);
 assert.equal(only.canConfirm,false);
 const p=await actions.preview([row(input,{saveAsset:true,referenceImage:true})],scope);
 await actions.confirm(req(p,'local-reference'),scope,true);
 const id=(await workbench.current())!.draft.inputs!.whiteId!;
 const asset=(await db.get('assets',id))!;
 const grant={outputId:input.outputId,outputRevision:input.outputRevision,sourceId:input.sourceId,sourceRevision:input.sourceRevision,grantRevision:2};
 assert.equal(await canViewCategoryMaterialAsset(db,asset,true),true);
 await assert.rejects(assertCategoryMaterialSend(db,[id],true),/发送授权/);
 await db.put('meta',{id:categoryGrantId(input.outputId),value:{...grant,scopes:['localPreview','modelSend']}});
 await assertCategoryMaterialSend(db,[source.id,id]);
 await db.put('meta',{id:categoryGrantId(input.outputId),value:{...grant,grantRevision:3,revoked:true,scopes:['localPreview','modelSend']}});
 await assert.rejects(assertCategoryMaterialSend(db,[id],true),/发送授权/);
 assert.equal(await canViewCategoryMaterialAsset(db,asset,true),false);
 const history=(await make().query('local-reference',scope))!;
 assert(history.rows.every(item=>item.after===undefined&&item.targetId===undefined));
 await db.put('meta',{id:categoryGrantId(input.outputId),value:{...grant,grantRevision:4,scopes:grants}});
 await db.mutate('assets',id,current=>({...current!,deletedAt:10}));
 await assert.rejects(actions.discover(input.outputId,1),/已存分类图片/);
});

test('classified ZIP checks source closure and restores only archival relationships with remapped copies',async t=>{
 const {db,workbench,outputs,actions}=await harness();t.after(()=>db.close());
 const target=new Store(crypto.randomUUID());t.after(()=>target.close());
 const image=outputs.get('image1')!,text=outputs.get('text1')!;
 const p=await actions.preview([row(image,{saveAsset:true,referenceImage:true}),row(text,{saveAsset:true})],scope);
 await actions.confirm(req(p,'zip-provenance'),scope,true);
 const savedDraft=(await workbench.current())!.draft,assetId=savedDraft.inputs!.whiteId!;
 await assert.rejects(exportBackup(db,DEFAULT_PREFS),/缺少导出授权/);
 for(const result of [image,text])await db.put('meta',{id:categoryGrantId(result.outputId),value:{
  bodyRights:result.text?{identity:categoryIdentity(result),digest:await digest(result.text),purposes:['save-with-asset']}:undefined,
  outputId:result.outputId,outputRevision:1,sourceId:source.id,sourceRevision:source.createdAt,grantRevision:2,scopes:[...grants,'modelSend']}});
 const bytes=await exportBackup(db,DEFAULT_PREFS);
 const archive=await readBackup(bytes);
 assert.equal(archive.manifest.schema,2);
 assert.equal(archive.manifest.categoryMaterials!.materials.length,2);
 assert(archive.manifest.categoryMaterials!.materials.every(entry=>!('fixtureGrants' in entry)));
 const broken=unzipSync(bytes);
 const manifest=JSON.parse(strFromU8(broken['manifest.json']));
 manifest.categoryMaterials.materials.find((item:CategoryMaterial)=>item.track==='text').originalText='篡改文字';
 broken['manifest.json']=strToU8(JSON.stringify(manifest));
 await assert.rejects(importBackup(target,zipSync(broken),'keep'),/文字校验失败/);
 assert.deepEqual(await target.all('assets'),[]);
 await importBackup(target,bytes,'keep',true);
 const restored=(await target.get('meta',lookDraftId))?.value as Ledger|undefined;
 assert.equal(restored?.draft.inputs?.whiteId,assetId);
 assert.equal((await target.get('assets',assetId))?.id,assetId);
 const first=(await target.get('meta',categoryCatalogPrefix+'image1:1'))!.value as CategoryMaterial;
 assert.deepEqual(first.archiveOrigin,{outputId:'image1',sourceId:source.id,assetId});
 assert.equal(await target.get('meta',categoryGrantId('image1')),undefined);
 await assert.rejects(assertCategoryMaterialSend(target,[assetId],true),/发送授权/);
 await importBackup(target,bytes,'keep');
 await importBackup(target,bytes,'copy');
 const catalog=(await target.all('meta')).filter(v=>v.id.startsWith(categoryCatalogPrefix));
 assert.equal(catalog.length,4);
 const copy=catalog.find(entry=>(entry.value as CategoryMaterial).track==='image'&&entry.id!==categoryCatalogPrefix+'image1:1')!;
 const copyRow=copy.value as CategoryMaterial;
 assert.notEqual(copyRow.sourceId,source.id);
 assert.notEqual(copyRow.assetId,assetId);
 const copiedAsset=await target.get('assets',copyRow.assetId!) as CategoryImageMeta;
 assert.equal(copiedAsset.categoryReverseMaterial?.key,copy.id);
 assert.deepEqual(copyRow.archiveOrigin,first.archiveOrigin);
 assert.deepEqual((await target.get('meta',lookDraftId))?.value,restored);
});

test('处置只接受同一结果的八项身份，取消和跨窗口旧票均零写',async t=>{
 const {db,outputs,actions}=await harness();t.after(()=>db.close());
 const raw=outputs.get('image1')!,candidate=row(raw,{saveAsset:true});
 const before=await db.all('meta');
 for(const [key,value] of Object.entries(categoryIdentity(raw))){
  const changed={...candidate,[key]:typeof value==='number'?value+1:key==='track'?'text':'different'};
  await assert.rejects(actions.preview([changed],scope));
 }
 const intent=String(Date.now());
 const preview=await actions.preview([candidate],scope,'window-a',intent);
 await assert.rejects(actions.confirm(req(preview,'wrong-window'),scope,true,'window-b'),/失效/);
 actions.invalidate('window-a',intent);
 await assert.rejects(actions.confirm(req(preview,'cancelled'),scope,true,'window-a'),/失效/);
 assert.deepEqual(await db.all('meta'),before);
});
