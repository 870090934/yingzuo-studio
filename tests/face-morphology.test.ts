import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {exportBackup,importBackup,readBackup} from '../src/background/backup';
import {blank,fromPreset,initialConfig,preview,validateChoice,type Values} from '../src/shared/configurator';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {generationPrompt,identitySnapshot,jobFingerprint,makeSnapshot,snapshotReferences} from '../src/shared/domain';
import {applySuggestedFields,combineMakeupBlocks,compileFaceAdjustment,FACE_ID,faceCandidateBlock,faceDesignSource,faceStylingSuggestions,KEEP_FACE,readFaceEdit,type FaceEdit} from '../src/shared/face-morphology';
import {draftConfigurationPrompt} from '../src/shared/generation-configuration-prompt';
import {builtinLibraries,photographyConfiguratorIds,workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import type {ParameterBlock} from '../src/shared/parameter-blocks';
import type {CharacterCard,CreateRequest,Creation,Snapshot} from '../src/shared/types';

const face=workspaceParameterLibraries.face_morphology;
const makeup=workspaceParameterLibraries.makeup_styling;
const oldCard:CharacterCard={id:'original',name:'既有人物',tags:[],description:'',mainSourceId:'original-source',sourceIds:['original-source'],
 versions:[{id:'v1',assetId:'confirmed-view',createdAt:1,confirmed:true},{id:'v2',assetId:'pending-view',createdAt:2,confirmed:false}],activeVersionId:'v1',createdAt:1,updatedAt:2};
const prefs=structuredClone(DEFAULT_PREFS);
prefs.quick.characterId=oldCard.id;
prefs.quick.count=3;
prefs.quick.modifications='旧画面修改';
prefs.quick.modificationReferences=[{assetId:'old-attachment',instruction:'旧附图用途'}];
const source='work-result';
const inputs={identity:false,source:false,recipe:true,decompose:false,white:false};
const block=(id:string,name:string,text:string):ParameterBlock=>({id,name,text});
const design=(selections:Values,compact=false)=>preview(face,{selections,custom_values:{}},compact);
const designBlock=(selections:Values)=>block(FACE_ID,face.name,design(selections).text);
const request=(parameters:ParameterBlock[]=[]):CreateRequest=>({kind:'generate',mode:'prompt',batch:'variants',prompt:'当次拍摄',inputs:{...inputs,parameters},
 preserveFrom:{identity:[],reference:[]},modifications:'',modificationReferences:[]});
const candidate=(parameters:ParameterBlock[]=[]):CreateRequest=>({...request([faceCandidateBlock,...parameters]),prompt:'',ratio:'3:4'});
const snapshot=(r:CreateRequest,parents:Creation[]=[]):Snapshot=>makeSnapshot(r,[oldCard],[],prefs,parents);
const parent:Creation={id:'work',assetId:source,jobId:'job',createdAt:1,
 snapshot:snapshot({...request(),inputs:{...inputs,identity:true}}),prompt:'前作完整旧配方',actualReferenceIds:['confirmed-view','old-attachment']};
const edit=(faceEdit?:FaceEdit):CreateRequest=>({kind:'generate',operation:'edit',parentCreationId:parent.id,mode:'reference',modifications:'',faceEdit});
const alar:FaceEdit={subject:'画面中唯一人物',changes:[{field:'alar_width',direction:'less',strength:'light'}]};

test('T01 新身份仅采用选中的眼裂和鼻尖并防止继承工作台附件',()=>{
 const selections={FM_EYE_CONTOUR:['FM_EYE_CONTOUR_02'],nose_tip:['FM_TIP_ROUND']};
 const full=design(selections),short=design(selections,true);
 assert.notEqual(full.text,short.text);
 assert.match(full.text,/眼裂中段较舒展/);assert.match(full.text,/鼻尖.*圆/);
 assert.deepEqual(full.codes,['FM_EYE_CONTOUR_02','FM_TIP_ROUND']);
 const s=snapshot({...candidate([designBlock(selections)]),modifications:undefined,modificationReferences:undefined});
 assert.equal(s.count,1);assert.equal(s.ratio,'3:4');assert.equal(s.identity,undefined);
 assert.deepEqual(snapshotReferences(s),[]);
 assert.match(generationPrompt(s),/成年虚构人物/);assert.doesNotMatch(generationPrompt(s),/旧附图用途/);
 assert.throws(()=>snapshot({...candidate(),inputs:{...candidate().inputs!,identity:true}}),/候选/);
 assert.throws(()=>snapshot({...candidate(),modificationReferences:[{assetId:'unspecified',instruction:''}]}),/用途/);
});

test('T02 实际选中身份保护替换绝对面部块，关闭身份可恢复独立面部设计',()=>{
 const faceBlock=designBlock(face.presets.find(p=>p.id==='FACE_DEFINED')!.selections);
 const r=request([faceBlock,block('makeup_styling','妆造','局部眼妆采用短上扬眼尾')]);
 const protectedSnap=snapshot({...r,inputs:{...r.inputs!,identity:true}});
 assert.equal(protectedSnap.faceIdentityProtected,true);
 assert.deepEqual(snapshotReferences(protectedSnap),['confirmed-view']);
 assert.ok(!generationPrompt(protectedSnap).includes(faceBlock.text));
 assert.match(generationPrompt(protectedSnap),/脸型、五官几何和稳定识别细节/);
 assert.match(generationPrompt(protectedSnap),/局部眼妆采用短上扬眼尾/);
 assert.ok(generationPrompt(snapshot(r)).includes(faceBlock.text));
 assert.equal(protectedSnap.inputs!.parameters![0].optionIds,undefined);
});

test('已选人物卡时，预检和生成采用同一份指定五官与妆发，其他人物的身份各自保留',()=>{
 const choice={selections:{eye_length:['FM_EYE_LONG'],nose_tip:['@original']},custom_values:{FM_IDENTITY_MARKS:'右眼外侧一处细小可见痣'}};
 const compiled=preview(face,choice);
 const adjustment=compileFaceAdjustment(face,choice);
 const faceBlock={...block(FACE_ID,face.name,compiled.text),lookChoice:choice,faceAdjustment:adjustment,optionIds:['FM_EYE_LONG']};
 const makeupBlock=block(makeup.library_id,makeup.name,'眼线：短上扬眼尾');
 const r=request([faceBlock,makeupBlock]);
 const secondCard={...oldCard,id:'secondary',name:'第二人',referenceAssetIds:['second-photo'],versions:[],sourceIds:['second-photo'],mainSourceId:'second-photo'};
 const preserveFrom={identity:['人物','五官'],reference:[]};
 const selected={...r,inputs:{...r.inputs!,identity:true,additionalCardIds:[secondCard.id]},preserveFrom};
 const initial=structuredClone(selected);
 const frozen=makeSnapshot(selected,[oldCard,secondCard],[],prefs,[]);
 const prompt=generationPrompt(frozen);
 assert.deepEqual(selected,initial);
 assert.equal(frozen.identityConfigurationScoped,true);
 assert.deepEqual(snapshotReferences(frozen),['confirmed-view','second-photo']);
 assert.match(prompt,/眼裂横向长度/);
 assert.match(prompt,/右眼外侧一处细小可见痣/);
 assert.match(prompt,/眼线：短上扬眼尾/);
 assert.match(prompt,/这些面部调整只用于人物1/);
 assert.match(prompt,/其他人物的脸仍分别以各自人物卡为准/);
 assert.match(prompt,/“保留人物”或“保留五官”适用于未指定的结构和整体身份/);
 assert.doesNotMatch(prompt,/鼻尖：沿用原设定|未选部位的独立设定/);
 assert.ok(prompt.includes(draftConfigurationPrompt([faceBlock,makeupBlock],undefined,preserveFrom,true)));
 assert.ok(generationPrompt(snapshot(r)).includes(compiled.text));
 const replay={...frozen,identityConfigurationScoped:undefined};
 assert.ok(generationPrompt(replay).includes(KEEP_FACE));
 assert.doesNotMatch(generationPrompt(replay),/眼裂横向长度|右眼外侧一处细小可见痣/);
 assert.notEqual(jobFingerprint('generate',frozen),jobFingerprint('generate',replay));
 const legacyFace={...faceBlock,faceAdjustment:undefined,lookChoice:undefined};
 const legacy=snapshot({...selected,inputs:{...selected.inputs,additionalCardIds:[],parameters:[legacyFace]}});
 assert.match(generationPrompt(legacy),/眼裂横向长度/);
 assert.doesNotMatch(generationPrompt(legacy),/右眼外侧一处细小可见痣/);
});

test('T03 仅鼻翼相对收窄采用唯一底图、当次附件与历史身份快照',()=>{
 const s=snapshot({...edit(alar),modificationReferences:[{assetId:'new-attach',instruction:'仅取眼镜'}]},[parent]);
 assert.deepEqual(snapshotReferences(s),[source,'new-attach']);
 assert.deepEqual(s.identity,parent.snapshot.identity);
 assert.deepEqual(s.faceEdit,alar);assert.notEqual(s.faceEdit,alar);
 const text=generationPrompt(s);
 assert.match(text,/轻微收窄鼻翼外缘/);assert.match(text,/保留鼻根、鼻梁、鼻尖/);
 assert.match(text,/人物身份与未指定的脸型和五官/);
 assert.doesNotMatch(text,/前作完整旧配方|旧附图用途|成年虚构人物|旧画面修改/);
 assert.match(generationPrompt(snapshot({...edit(),modifications:'戴眼镜'},[parent])),/保留人物五官|不美化重塑面部/);
 assert.throws(()=>snapshot({...request(),faceEdit:alar}),/仅适用于/);
 assert.notEqual(jobFingerprint('generate',s),jobFingerprint('generate',{...s,faceEdit:undefined}));
});

test('T04 妆发实际编号与锁定只影响选择的字段',()=>{
 const previous={selections:{hair_part:['HA_PART_CENTER'],hair_color:['HA_COLOR_DARK'],eyeliner:['MU_LINER_TIGHT']},custom_values:{}};
 const desired={hair_part:['HA_PART_WISPY'],hair_color:['HA_COLOR_SILVER']};
 const next=applySuggestedFields(makeup,previous,desired,['hair_color']);
 assert.deepEqual(next.selections,{hair_part:['HA_PART_WISPY'],hair_color:['HA_COLOR_DARK'],eyeliner:['MU_LINER_TIGHT']});
 assert.deepEqual(previous.selections.hair_part,['HA_PART_CENTER']);
 assert.deepEqual(applySuggestedFields(makeup,previous,desired,['hair_color','hair_part']).selections,previous.selections);
});

test('T05 八组建议均引用真实字段，建议在独立采用之前保持候选快照为空',()=>{
 assert.equal(faceStylingSuggestions.length,8);
 for(const suggestion of faceStylingSuggestions){
  assert.ok(face.presets.some(p=>p.id===suggestion.presetId));
  for(const group of ['makeup','hair'] as const){
   const entries=Object.entries(suggestion[group]).filter((entry):entry is [string,string[]]=>Array.isArray(entry[1]));
   const selections=Object.fromEntries(entries);
   const choice=applySuggestedFields(makeup,blank(),selections);
   validateChoice(makeup,choice);
   assert.ok(preview(makeup,choice).text);
   assert.ok(Object.keys(choice.selections).every(key=>key.startsWith('hair_')===(group==='hair')));
  }
 }
 assert.deepEqual(snapshot(candidate()).inputs?.parameters,[faceCandidateBlock]);
 assert.equal(preview(face,initialConfig(face).choice).text,'');
 assert.equal(photographyConfiguratorIds.has(FACE_ID),false);
 assert.equal(FACE_ID in builtinLibraries,false);
});

test('T06 矛盾轮廓保留两项供调整并显示下颌冲突',()=>{
 const result=design({outline:['FM_OUTLINE_TAPER'],FM_JAW_WIDTH:['FM_JAW_WIDTH_03']});
 assert.deepEqual(result.codes,['FM_OUTLINE_TAPER','FM_JAW_WIDTH_03']);
 assert.match(result.issues.join(' '),/方向相反/);
 for(const p of face.presets){assert.ok(preview(face,fromPreset(p)).text);assert.deepEqual(preview(face,fromPreset(p)).missing,[]);}
});

test('T07 T08 未采用候选只保留作品，来源保留真实选定资产和独立参数',()=>{
 const snapshotBefore=snapshot(candidate([designBlock({chin_length:['FM_CHIN_LONG']})]));
 const completed={...parent,snapshot:snapshotBefore};
 assert.deepEqual(identitySnapshot(oldCard).referenceIds,['confirmed-view']);
 assert.equal(completed.snapshot.identity,undefined);
 assert.deepEqual(faceDesignSource(completed),{assetId:source,creationId:'work',parameters:[snapshotBefore.inputs!.parameters![1]]});
 assert.equal(oldCard.faceDesign,undefined);
});

test('T09 唇峰类别需要显式方向，且保留其他指定结构',()=>{
 const change:FaceEdit={subject:'站在左边的人',changes:[{field:'cupid_bow',direction:'soften',strength:'medium'}]};
 const s=snapshot(edit(change),[parent]),text=generationPrompt(s);
 assert.match(text,/站在左边的人/);assert.match(text,/适度柔化上唇中央双峰/);
 assert.match(text,/保留口宽、唇体量、嘴角表情/);
 assert.throws(()=>readFaceEdit({...change,changes:[{field:'cupid_bow',direction:'reshape_explicit',strength:'medium'}]}),/方向/);
 assert.throws(()=>readFaceEdit({...change,changes:[...change.changes,...change.changes]}),/部位/);
});

test('T10 自定义稳定标记只能来自非空文字',()=>{
 assert.equal(design({}).text,'');
 const selected={selections:{},custom_values:{FM_IDENTITY_MARKS:'右眼外侧一处细小可见痣'}};
 validateChoice(face,selected);
 assert.match(preview(face,selected).text,/右眼外侧一处细小可见痣/);
 assert.equal(preview(face,{selections:{},custom_values:{FM_IDENTITY_MARKS:'   '}}).text,'');
 assert.throws(()=>validateChoice(face,{selections:{FM_IDENTITY_MARKS:['FM_IDENTITY_MARKS_02']},custom_values:{}}),/选项/);
});

test('T11 眼线、刘海和眼裂三者各自变化，清除妆面从生成中移除旧眼线',()=>{
 const faceBlock=designBlock({eye_length:['FM_EYE_LONG']});
 const line=block(makeup.library_id,makeup.name,'眼线：棕色内收细线');
 const hair=block(makeup.library_id,makeup.name,'分缝与刘海：柔中分');
 const changedLine={...line,text:'眼线：短上扬眼尾'};
 const changedHair={...hair,text:'分缝与刘海：疏薄刘海'};
 const compiled=(blocks:ParameterBlock[])=>generationPrompt(snapshot(candidate([faceBlock,combineMakeupBlocks(blocks)!])));
 assert.equal(compiled([line,changedHair]).replace(changedHair.text,hair.text),compiled([line,hair]));
 assert.equal(compiled([changedLine,hair]).replace(changedLine.text,line.text),compiled([line,hair]));
 assert.doesNotMatch(compiled([hair]),/棕色内收细线|短上扬眼尾/);
 assert.match(compiled([hair]),/眼裂横向长度/);
});

test('T12 旧卡无迁移，单卡备份保留选定作品来源，局改快照完整往返',async()=>{
 const a=new Store('face-a-'+crypto.randomUUID()),b=new Store('face-b-'+crypto.randomUUID());
 try{
  await a.seed();
  for(const id of [source,'original-source','confirmed-view','pending-view']){
   await a.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['x'],{type:'image/png'}),thumb:new Blob(['t'],{type:'image/webp'})});
  }
  const candidateSnapshot=snapshot(candidate());
  const origin=faceDesignSource({...parent,snapshot:candidateSnapshot});
  const chosen={...oldCard,id:'new-card',sourceIds:[source],mainSourceId:source,referenceAssetIds:[source],versions:[],activeVersionId:undefined,faceDesign:origin};
  await a.put('cards',oldCard);await a.put('cards',chosen);
  await a.put('jobs',{id:'localized',groupId:'group',kind:'generate',status:'failed',stage:'示例',snapshot:snapshot(edit(alar),[parent]),index:0,createdAt:1,updatedAt:1,resultIds:[]});
  const full=await exportBackup(a,DEFAULT_PREFS);
  await importBackup(b,full,'copy');
  assert.deepEqual(identitySnapshot((await b.get('cards',oldCard.id))!).referenceIds,['confirmed-view']);
  assert.deepEqual((await b.get('jobs','localized'))?.snapshot.faceEdit,alar);
  const single=await exportBackup(a,DEFAULT_PREFS,{type:'card',id:chosen.id});
  assert.ok(await readBackup(single));await importBackup(b,single,'copy');
  const copied=(await b.all('cards')).find(c=>c.id!==chosen.id&&c.faceDesign)!;
  assert.notEqual(copied.mainSourceId,source);assert.equal(copied.faceDesign!.assetId,copied.mainSourceId);
  assert.equal(copied.faceDesign!.creationId,origin.creationId);
  assert.deepEqual(identitySnapshot(copied).referenceIds,[copied.mainSourceId]);
 }finally{await a.close();await b.close();}
});
