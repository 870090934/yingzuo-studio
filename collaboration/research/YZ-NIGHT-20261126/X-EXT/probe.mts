import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blank,fromPreset,initialConfig,preview,readLibrary,validateChoice,type Choice,type Library} from '../../../../src/shared/configurator';
import {builtinLibraries,photographyLibraries,workspaceParameterLibraries,validateSavedParameters} from '../../../../src/shared/parameter-catalog';
import {checkModule,validatePhotography} from '../../../../src/shared/photography-registry';
import {retainLockedFields} from '../../../../src/shared/parameter-locks';
import {chooseMakeupPreset} from '../../../../src/shared/makeup-styling';
import {pickPosePreset,previewPose} from '../../../../src/shared/pose-expression';
import {ART_STYLE_ID} from '../../../../src/shared/art-style/catalog';
import {digest,owners,readOwners} from '../../../../src/background/look-owners';
import {exportBackup,importBackup,readBackup} from '../../../../src/background/backup';
import {Store} from '../../../../src/background/store';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../../../../src/shared/defaults';
import {generationPrompt,makeSnapshot} from '../../../../src/shared/domain';
import type {GenerationInputs,Job,Template} from '../../../../src/shared/types';

const fixtures=JSON.parse(readFileSync(new URL('./fixtures/samples.synthetic.json',import.meta.url),'utf8'));
const [photo,makeup,pose]=fixtures.samples;
const {camera_variation:camera,image_quality:quality,makeup_styling:beauty,pose_expression:posture,lighting}=workspaceParameterLibraries;
const choose=(selections:Choice['selections'],custom_values:Choice['custom_values']={}):Choice=>({selections,custom_values});
const definitions=new Map(await Promise.all(Object.values(workspaceParameterLibraries).map(async lib=>[
 lib.library_id,{ownerId:lib.library_id,definitionVersion:lib.version,definitionDigest:await digest(lib)}
] as const)));
const schemaCases:{id:string;label:string;expected:boolean;value:unknown}[]=[];
const shape=(id:string,label:string,expected:boolean,value:unknown)=>schemaCases.push({id,label,expected,value});
const libraryInventory=(libraries:Record<string,Library>)=>Object.values(libraries).map(lib=>({
 id:lib.library_id,version:lib.version,digest:definitions.get(lib.library_id)!.definitionDigest,
 fieldCount:lib.variables.length,presetCount:lib.presets.length,repeat:lib.repeat?.kind??null
}));
function packageEntry(id:string,title:string,lib:Library,choice:Choice){
 return {kind:'owner-preset',entryId:id,title,definition:definitions.get(lib.library_id)!,
  choices:[
   ...Object.entries(choice.selections).map(([variableId,optionIds])=>({kind:'options',variableId,optionIds})),
   ...Object.entries(choice.custom_values).map(([variableId,value])=>({kind:'custom-text',variableId,value}))
  ]};
}
function content(libraries:Library[],entries:unknown[],dependencies:unknown[]=[]){
 return {schemaVersion:'yz-x-content-proposal-1',packageId:'user.x-ext-fixture',packageVersion:'1.0.0',
  title:'X-EXT 研究合成包',origin:{sourceKind:'user',issuerId:'yingzuo-research',licenseNote:'合成数据，仅映作私库研究'},
  compatibility:{minimumAppVersion:'0.1.67',definitions:libraries.map(lib=>definitions.get(lib.library_id))},
  dependencies,entries,exportScope:'text-and-references'};
}
function localLibraryOption(lib:Library,key:string,option:Library['variables'][number]['options'][number]){
 const draft=structuredClone(lib);
 draft.variables.find(v=>v.id===key)!.options.push(option);
 return readLibrary(draft);
}
function namedPreset(id:string,name:string,choice:Choice){return {id,name,...choice,custom:true as const};}
function record(lib:Library){
 return {id:lib.library_id,version:1,config:{...initialConfig(lib),library:lib}};
}
const cases:Record<string,unknown>={};

const photoModules=(photo.modules as {owner:string;choices:Choice['selections']}[]).map(({owner,choices})=>{
 const lib=photographyLibraries[owner],choice=choose(choices);
 return {id:owner,libraryVersion:lib.version,preset:'',choice,full:preview(lib,choice),short:preview(lib,choice,true)};
});
const paired={schema:1 as const,modules:photoModules.map(({full,short,...module}:typeof photoModules[number])=>({...module,text:full.text}))};
validatePhotography(paired);
assert.ok(photoModules.every(({full,short}:typeof photoModules[number])=>full.text&&short.text&&!full.missing.length&&!full.issues.length&&!short.issues.length));
const lockedCamera=retainLockedFields(camera,choose({focal_length:['F10']}),photoModules[0].choice,['focal_length']);
assert.deepEqual(lockedCamera.selections,{focal_length:['F10'],shot_size:['S11'],height:['H07']});
const stale=structuredClone(paired);
stale.modules[0].libraryVersion='0.1.0';
assert.throws(()=>validatePhotography(stale),/版本已变化/);
const schemeRef={schemeId:'xext-photo-fixture',revision:1,digest:await digest(paired)};
const photoEntry={kind:'composition-ref',entryId:'photo-composition',title:photo.title,schemeRef,
 requestedOwners:photoModules.map((m:{id:string})=>m.id)};
shape('XEXT01','真实双库方案的原始库版本不适配旧 schema',false,content([camera,quality],[photoEntry]));
shape('XEXT01','同一合成方案只请求可无损表示的镜头库',true,
 content([camera],[{...photoEntry,requestedOwners:[camera.library_id]}]));
const oldLamps={...blank(),layers:[
 {...blank(),enabled:true,instanceId:'fixture-lamp-a',selections:{LC:['LC01']}},
 {...blank(),enabled:true,instanceId:'fixture-lamp-b',selections:{LC:['LC02']}}
]};
const movedLamps={...blank(),layers:[
 {...blank(),enabled:true,instanceId:'fixture-lamp-b',selections:{LC:['LC01']}},
 {...blank(),enabled:true,instanceId:'fixture-lamp-a',selections:{LC:['LC02']}}
]};
validateChoice(lighting,oldLamps);
const lockedLamps=retainLockedFields(lighting,oldLamps,movedLamps,['LC']);
const removedLamp={...movedLamps,layers:movedLamps.layers.slice(0,1)};
assert.throws(()=>retainLockedFields(lighting,oldLamps,removedLamp,['LC']),/缺少当前已锁定灯层/);
const duplicateLamp={...movedLamps,layers:[movedLamps.layers[0],movedLamps.layers[0]]};
assert.throws(()=>retainLockedFields(lighting,oldLamps,duplicateLamp,['LC']),/实例 ID 重复/);
assert.deepEqual(lockedLamps.layers?.map(l=>[l.instanceId,l.selections.LC]),[
 ['fixture-lamp-b',['LC02']],['fixture-lamp-a',['LC01']]
]);
cases.XEXT01={photoModules,lockedFocalLength:lockedCamera.selections.focal_length,stableLampLocks:lockedLamps.layers,removedLockedLampRejected:true,duplicateInstanceRejected:true,
 packageBoundary:'2.0 非三段，绝不改写为 2.0.0；镜头单 owner 的结构通过仍需宿主授权'};

const {field:linerField,...liner}=makeup.localOption;
const localMakeup=localLibraryOption(beauty,linerField,liner);
const beautyPreset=namedPreset('xext_fixture_makeup',makeup.title,choose(makeup.choices));
localMakeup.presets.push(beautyPreset);
const localBeauty=readLibrary(localMakeup);
validateSavedParameters(record(localBeauty));
const currentBeauty=choose({hair_part:['HA_PART_CENTER'],hair_color:['HA_COLOR_DARK']});
const makeupOnly=chooseMakeupPreset(localBeauty,currentBeauty,beautyPreset,'makeup');
const lockedBeauty=retainLockedFields(localBeauty,currentBeauty,fromPreset(beautyPreset),['hair_color']);
assert.deepEqual(makeupOnly.selections.hair_part,['HA_PART_CENTER']);
assert.deepEqual(lockedBeauty.selections.hair_color,['HA_COLOR_DARK']);
const beautyTexts={full:preview(localBeauty,lockedBeauty),short:preview(localBeauty,lockedBeauty,true)};
assert.ok(beautyTexts.full.codes.includes(liner.id)&&beautyTexts.short.codes.includes(liner.id));
assert.match(beautyTexts.full.text,/不改眼型/);
assert.match(beautyTexts.short.text,/保原眼型/);
assert.throws(()=>validateChoice(beauty,beautyPreset),/无效的变量或选项/);
const makeupEntry=packageEntry('makeup-registered',makeup.title,beauty,choose(makeup.packageExistingChoice));
shape('XEXT02','引用已注册眼线与分缝',true,content([beauty],[makeupEntry]));
shape('XEXT02','引用仅本地存在的选项，形状通过但注册查找失败',true,
 content([beauty],[packageEntry('makeup-local-only',makeup.title,beauty,beautyPreset)]));
cases.XEXT02={declaredLocalOption:liner.id,isolatedDefinitionDigest:await digest(localBeauty),
 full:beautyTexts.full,short:beautyTexts.short,makeupOnlyHair:makeupOnly.selections.hair_part,
 lockedHairColor:lockedBeauty.selections.hair_color,canonicalOwnerRejectsLocalOption:true};

const poseChoice=choose(pose.choices,pose.custom);
const posePreset=namedPreset('xext_fixture_pose',pose.title,poseChoice);
readLibrary({...posture,presets:[...posture.presets,posePreset]});
const poseInputs:GenerationInputs={source:false,recipe:true,identity:false,decompose:false,white:false};
const poseContext={inputs:poseInputs,hasRecipe:true};
const currentPose=choose({head_turn:['PE_HEAD_ALIGNED']});
const lockedPose=pickPosePreset(posture,currentPose,posePreset,['head_turn']);
assert.deepEqual(lockedPose.selections.head_turn,['PE_HEAD_ALIGNED']);
const poseTexts={full:previewPose(posture,lockedPose,false,poseContext),short:previewPose(posture,lockedPose,true,poseContext)};
assert.deepEqual(poseTexts.full.missing,[]);
assert.deepEqual(poseTexts.short.missing,[]);
assert.match(poseTexts.full.text,/画面配方已确认的稳固矮凳坐面/);
const absentSeat=previewPose(posture,choose(pose.choices),false,poseContext).missing;
const absentRecipe=previewPose(posture,poseChoice,false,{inputs:{...poseInputs,recipe:false},hasRecipe:false}).missing;
const originalPoseLock=previewPose(posture,poseChoice,false,{
 ...poseContext,preserve:{reference:['姿势'],identity:[]}
}).missing;
assert.ok(absentSeat.some(message=>message.includes('支撑物')));
assert.ok(absentRecipe.some(message=>message.includes('画面配方')));
assert.ok(originalPoseLock.some(message=>message.includes('保留了原姿势')));
const poseEntry=packageEntry('pose-sitting',pose.title,posture,poseChoice);
shape('XEXT03','已注册坐姿及文本支撑用途',true,content([posture],[poseEntry]));
cases.XEXT03={full:poseTexts.full,short:poseTexts.short,lockedHead:lockedPose.selections.head_turn,
 missingSupport:absentSeat,missingRecipe:absentRecipe,referenceLock:originalPoseLock,
 targetType:'text only in this fixture; no registered physical instance bound'};

const validPackage=content([beauty,posture],[makeupEntry,poseEntry]);
const unknown={...makeupEntry.definition,ownerId:'research_unknown_owner'};
assert.equal(Object.hasOwn(workspaceParameterLibraries,unknown.ownerId),false);
const unknownField='research_unknown_field';
assert.throws(()=>validateChoice(beauty,choose({[unknownField]:['MU_LINER_SOFT']})),/无效的变量或选项/);
shape('XEXT04','未知 owner 结构可读',true,{
 ...validPackage,compatibility:{minimumAppVersion:'0.1.67',definitions:[unknown]},entries:[{...makeupEntry,definition:unknown}]
});
shape('XEXT04','未知字段结构可读但宿主拒绝',true,{
 ...validPackage,entries:[{...makeupEntry,choices:[{...makeupEntry.choices[0],variableId:unknownField}]}]
});
cases.XEXT04={unknownOwner:'BLOCKED_MAPPING',unknownField:'REJECTED_BY_ACTUAL_VALIDATE_CHOICE',automaticRegistration:false};

const entryCollision={...makeupEntry,title:'同 ID 但内容不同'};
const dep={packageId:'user.fixture-missing',packageVersion:'1.0.0',packageDigest:await digest({fixture:'missing-dependency'})};
shape('XEXT05','同条目 ID 不同内容绕过结构 uniqueItems',true,{...validPackage,entries:[makeupEntry,entryCollision]});
shape('XEXT05','合法形状中的缺失依赖',true,{...validPackage,dependencies:[dep]});
const entryIds=[makeupEntry,entryCollision].map(x=>x.entryId);
assert.notEqual(new Set(entryIds).size,entryIds.length);
const fixtureDependencyIndex=new Set([validPackage.packageId+'@'+validPackage.packageVersion]);
assert.equal(fixtureDependencyIndex.has(dep.packageId+'@'+dep.packageVersion),false);
assert.throws(()=>localLibraryOption(beauty,'eyeliner',beauty.variables.find(v=>v.id==='eyeliner')!.options[0]),/选项编号重复/);
assert.throws(()=>validatePhotography({schema:1,modules:[paired.modules[0],paired.modules[0]]}),/重复模块/);
cases.XEXT05={sameIdEntries:'CANDIDATE_ID_CHECK_REQUIRED',dependency:'CANDIDATE_CLOSURE_CHECK_REQUIRED',
 existingDuplicateOption:'REJECTED',existingDuplicatePhotographyModule:'REJECTED',simulatedWrites:0};

const archiveSource=new Store('xext-source-'+process.pid),archiveTarget=new Store('xext-target-'+process.pid),
 helpTarget=new Store('xext-help-'+process.pid),rollbackTarget=new Store('xext-rollback-'+process.pid);
try{
 await Promise.all([archiveSource,archiveTarget,helpTarget,rollbackTarget].map(db=>db.seed()));
 const oldOpt={id:'XEXT_FIX_ARCHIVED_85',name:'历史合成镜头',prompt:'历史合成镜头 85mm'};
 const oldCamera=localLibraryOption(camera,'focal_length',oldOpt);
 const oldChoice=choose({focal_length:[oldOpt.id]});
 const oldModule={id:camera.library_id,libraryVersion:oldCamera.version,preset:'',choice:oldChoice,text:preview(oldCamera,oldChoice).text};
 checkModule(oldModule,oldCamera);
 const oldTemplate:Template={...DEFAULT_TEMPLATES[0],id:'xext-archived-scheme',kind:'generation',version:1,name:'历史合成方案',
  mode:'prompt',instruction:'历史合成配方内容',variables:[],preserve:[],change:[],isDefault:false,preserveFrom:{identity:[],reference:[]},
  photography:{schema:1,modules:[oldModule]}};
 const frozen=makeSnapshot({kind:'generate',mode:'prompt',count:1,prompt:'',inputs:{
  ...poseInputs,generationRecipeId:oldTemplate.id
 }},[],[oldTemplate],DEFAULT_PREFS,[]);
 const frozenText=generationPrompt(frozen);
 const job:Job={id:'xext-archived-job',groupId:'xext-old-group',kind:'generate',status:'failed',stage:'fixture archive',
  createdAt:1,updatedAt:1,index:0,snapshot:frozen,resultIds:[],effectivePrompt:frozenText};
 const latestTemplate={...oldTemplate,version:2,instruction:'新的可编辑方案正文',photography:paired};
 await archiveSource.put('templates',latestTemplate);
 await archiveSource.put('jobs',job);
 const archive=await exportBackup(archiveSource,DEFAULT_PREFS);
 await importBackup(archiveTarget,archive,'keep');
 const historical=await archiveTarget.get('jobs',job.id);
 assert.ok(historical);
 assert.equal(historical?.snapshot.generationRecipe?.version,1);
 assert.equal(historical?.snapshot.generationRecipe?.id,oldTemplate.id);
 assert.equal(historical?.effectivePrompt,frozenText);
 assert.equal(generationPrompt(historical!.snapshot),frozenText);
 assert.equal((await archiveTarget.get('templates',oldTemplate.id))?.version,2);
 assert.throws(()=>checkModule(oldModule,camera),/无效的变量或选项/);
 assert.throws(()=>checkModule({...paired.modules[0],libraryVersion:'0.1.0'},camera),/版本已变化/);
 const closure=new Map([[oldTemplate.id+'@1',[job.id]]]);
 assert.deepEqual(closure.get(oldTemplate.id+'@1'),[job.id]);
 cases.XEXT06={archivedJobRecipe:historical.snapshot.generationRecipe,latestTemplateVersion:2,
  frozenBodyExact:true,removedOptionRejectedForFreshChoice:true,oldLibraryVersionRejectedForFreshChoice:true,
  candidateDelete:{result:'PROTECT_REFERENCED_REVISION',references:closure.get(oldTemplate.id+'@1'),runtimePackageDeletion:'NOT_RUN'}};

 const helpOnly=readLibrary({...camera,documentation_version:'xext-study-copy',parameter_guide:'合成说明对照'});
 const choice=photoModules[0].choice;
 const key='parameter-library:'+camera.library_id;
 const original=record(camera),described=record(helpOnly);
 const beforeRef=(await readOwners(async id=>id===camera.library_id?original:undefined)).camera_variation.ref;
 const afterRef=(await readOwners(async id=>id===camera.library_id?described:undefined)).camera_variation.ref;
 assert.equal(beforeRef.libraryVersion,afterRef.libraryVersion);
 assert.notEqual(beforeRef.libraryDigest,afterRef.libraryDigest);
 for(const compact of [false,true])assert.equal(preview(camera,choice,compact).text,preview(helpOnly,choice,compact).text);
 await archiveSource.put('meta',{id:key,value:described});
 const templateArchive=await exportBackup(archiveSource,DEFAULT_PREFS,{type:'template',id:latestTemplate.id});
 const {manifest}=await readBackup(templateArchive);
 assert.deepEqual(manifest.templates.map(t=>t.id),[latestTemplate.id]);
 assert.equal(manifest.parameterLibraries?.some(rec=>rec.id===camera.library_id)??false,false);
 const definitionsArchive=await exportBackup(archiveSource,DEFAULT_PREFS);
 await helpTarget.put('meta',{id:key,value:original});
 await importBackup(helpTarget,definitionsArchive,'copy');
 assert.deepEqual((await helpTarget.get('meta',key))!.value,original);
 const copies=(await helpTarget.all('meta')).filter(row=>row.id.startsWith('parameter-library:lib-'));
 assert.equal(copies.length,1);
 assert.equal((copies[0].value as typeof described).config.library.source_library_id,camera.library_id);
 const incompatible=structuredClone(camera);
 incompatible.variables.find(v=>v.id==='focal_length')!.options.find(o=>o.id==='F13')!.prompt+=' 合成执行语义变化';
 await rollbackTarget.put('meta',{id:key,value:record(readLibrary(incompatible))});
 const beforeRollback={meta:await rollbackTarget.all('meta'),templates:await rollbackTarget.all('templates'),jobs:await rollbackTarget.all('jobs')};
 await assert.rejects(importBackup(rollbackTarget,templateArchive,'copy'),/无法绑定到副本/);
 assert.deepEqual({meta:await rollbackTarget.all('meta'),templates:await rollbackTarget.all('templates'),jobs:await rollbackTarget.all('jobs')},beforeRollback);
 cases.XEXT08={compiledFullAndShortUnchanged:true,beforeRef,afterRef,
  portableTemplateExcludesHelpOnlyDependency:true,copyKeptRegisteredRecord:true,isolatedLibraryCopy:true,
  incompatibleRestore:'REJECTED_WITH_ZERO_WRITES',p08:'PENDING'};
}finally{
 await Promise.all([archiveSource,archiveTarget,helpTarget,rollbackTarget].map(db=>db.close()));
}

shape('XEXT07','已知声明式合成包正对照',true,validPackage);
shape('XEXT07','条目执行字段超出白名单',false,{...validPackage,entries:[{...makeupEntry,execution:'INERT_NEGATIVE_FIXTURE'}]});
shape('XEXT07','外部路径字段超出白名单',false,{...validPackage,artifactPath:'INERT_PATH_FIXTURE'});
shape('XEXT07','凭据字段超出白名单',false,{...validPackage,accessToken:'INERT_TOKEN_FIXTURE'});
cases.XEXT07={schemaFieldsOnly:true,execution:false,externalFetch:false};

const ordered=Object.fromEntries(Object.entries(cases).sort());
console.log(JSON.stringify({
 baseline:fixtures.baseline,engine:process.version,productStatus:'NOT_RUN',
 inventory:{photography:libraryInventory(photographyLibraries),builtins:Object.keys(builtinLibraries),
  workspace:libraryInventory(workspaceParameterLibraries),lookOwners:owners,separateArtStyle:ART_STYLE_ID},
 cases:ordered,schemaCases
}));
