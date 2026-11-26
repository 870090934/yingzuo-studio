const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {strict: assert} = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../../..');
const source = '1fb343f3b7f1e7a120f19ea91281453c54169df5';
const packageSha = '397caba527ed6292c025d077a9ddbbd24eac5792';
const styleSha = '01da7c7efb63e892bb26aae012ffdea54a67e7a9';
const stylePath = 'collaboration/specifications/s03-art-direction/portrait-first/portrait-library-v1/catalog.json';
const bundle = 'collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126/09_E_EXPLANATION_EDITOR';
const git = args => execFileSync('git', args, {cwd:root, encoding:'utf8', maxBuffer:16*1024*1024});
const pinned = (sha, file) => JSON.parse(git(['show', sha+':'+file]));
const local = file => require(path.join(root, file));
const json = (name, value) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2)+'\n');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const keys = ['control_content','core_combination','description','recommended_usage','technical_notes','usage_tips','visual_effect'];
const expected = {
  variable: ['control_content','description','technical_notes','usage_tips'],
  option: ['description','visual_effect','recommended_usage','technical_notes'],
  preset: ['core_combination','description','visual_effect','recommended_usage','technical_notes'],
};
const owners = {
  lighting:['E1','灯光','lighting'],
  skin_surface:['E1','肤质','skin'],
  female_body:['E1','身材','female-body'],
  camera_variation:['E1','镜头','camera'],
  image_quality:['E1','画质','image-quality'],
  photographic_color:['E1','摄影色彩','photographic-color'],
  makeup_styling:['E2','妆发','makeup-styling'],
  pose_expression:['E2','姿态','pose-expression'],
  face_morphology:['E2','面部','face-morphology'],
  wardrobe_styling:['E2','服装','wardrobe-styling'],
  scene_styling:['E3','场景','scene-styling'],
  visual_effects:['E3','视觉效果','visual-effects'],
};
const kind = 'CANDIDATE_COPY_NOT_APPLIED';
const rows = [];
const baseObjects = new Map();
const locator = (library, type, parent, id) => [library,type,parent,id].join('/');
function add({batch, owner, file, pointer, scope, type, parent='', id, label, item={}, fields=keys, entry, revision='', sha=source}) {
  const key = locator(scope,type,parent,id);
  assert(!baseObjects.has(key), '重复对象 '+key);
  const present = fields.filter(k => typeof item[k]==='string' && item[k].trim());
  const flags = [];
  if (item.prompt && ['description','visual_effect'].some(k => item[k]===item.prompt)) flags.push('PROMPT_DUPLICATE');
  if (/^(?:适用于)?需要.+效果的摄影配置[。.]?$|^适用于.+(?:方向的摄影|表现的摄影配置)[。.]?$/.test(item.recommended_usage ?? '')) flags.push('CIRCULAR_USAGE');
  if (item.core_combination && item.core_combination===item.visual_effect) flags.push('COMBINATION_REPEATED_AS_EFFECT');
  const row = {
    batch, source_sha:sha, owner, source_path:file, source_pointer:pointer, library_id:scope, object_type:type,
    parent_id:parent, stable_id:id, name:label, revision, current_help_fields:present.join('|'),
    missing_fields:(expected[type]??[]).filter(k => !present.includes(k)).join('|'),
    entrypoint_evidence:entry, automatic_flags:flags.join('|'), quality_before:'', review_status:'NOT_STARTED',
    patch_ref:'', source_evidence:'', quality_after:'', owner_review:'PENDING', verification_status:'INVENTORY_ONLY',
    next_action:'逐条阅读源码、帮助及邻项，按五项量表审阅',
  };
  rows.push(row);
  baseObjects.set(key,{row,item});
  return row;
}

assert.equal(git(['diff', '--name-only', source, '--', 'src', 'native', 'tests', 'scripts', 'package.json', 'package-lock.json']).trim(), '');
const {workspaceParameterLibraries:libraries} = local('src/shared/parameter-catalog.ts');
const {fromPreset, initialConfig, preview, readLibrary} = local('src/shared/configurator.ts');
const {matchesHelp} = local('src/shared/parameter-help.ts');
const {sceneObjects} = local('src/shared/parameter-libraries/scene-styling.ts');
const sharedEntry = 'src/ui/VerticalConfigurator.tsx; src/ui/ParameterHelp.tsx';
for (const [scope, lib] of Object.entries(libraries)) {
  const [batch,owner,basename] = owners[scope];
  const file = 'src/shared/parameter-libraries/'+basename+(scope==='scene_styling'?'.ts':'.json');
  const opts = {batch,owner,file,scope,entry:sharedEntry,revision:lib.version};
  add({...opts, type:'library_guide',id:scope,label:lib.name,pointer:'parameter_guide',item:lib,fields:['parameter_guide']});
  const raw = scope==='scene_styling' ? lib : pinned(source,file);
  for (const [i,v] of lib.variables.entries()) {
    assert.equal(v.id,raw.variables[i].id);
    const prefix = scope==='scene_styling' ? 'sceneLibrary.variables' : '/variables';
    add({...opts,type:'variable',id:v.id,label:v.name,pointer:prefix+'/'+i,item:raw.variables[i]});
    for (const [j,o] of v.options.entries()) {
      const item=raw.variables[i].options[j];
      assert.equal(o.id,item.id);
      add({...opts,type:'option',parent:v.id,id:o.id,label:o.name,pointer:prefix+'/'+i+'/options/'+j,item});
    }
  }
  for (const [i,p] of lib.presets.entries()) {
    assert.equal(p.id,raw.presets[i].id);
    add({...opts,type:'preset',id:p.id,label:p.name,pointer:(scope==='scene_styling'?'sceneLibrary.presets':'/presets')+'/'+i,item:raw.presets[i]});
  }
}
for (const item of sceneObjects.values()) add({batch:'E3',owner:'场景',file:'src/shared/parameter-libraries/scene-styling.ts',
  scope:'scene_styling',type:'scene_anchor',parent:item.field,id:item.id,label:item.name,pointer:'sceneObjects/'+item.id,item,
  fields:['position','point'],entry:'src/ui/SceneControls.tsx',revision:libraries.scene_styling.version});

const {artVariables,artPresets,artOptions,artModes,artFusions,artFamilies,ART_STYLE_VERSION} = local('src/shared/art-style/catalog.ts');
const art = {batch:'E3',owner:'艺术技法',file:'src/shared/art-style/catalog.ts',scope:'art_style',entry:'src/ui/ArtStyleEditor.tsx',revision:ART_STYLE_VERSION};
for (const [exportName, map] of Object.entries({artVariables,artModes,artFusions,artFamilies})) {
  for (const [id,label] of Object.entries(map)) add({...art,type:exportName,id,label,pointer:exportName+'/'+id});
}
for (const [id, options] of Object.entries(artOptions)) {
  for (const [code,label] of Object.entries(options)) add({...art,type:'artOption',parent:id,id:code,label,pointer:'artOptions/'+id+'/'+code});
}
for (const p of artPresets) add({...art,type:'artPreset',id:p.id,label:p.name,pointer:'artPresets/'+p.id,item:p,fields:['observation']});

const lookSources = ['portrait-look-content','portrait-look-photography','portrait-look-catalog'];
const lookUi = 'src/ui/portrait-look/PortraitLookReadOnly.tsx; src/background/look-owners.ts';
const photo = pinned(source,'src/shared/portrait-look-photography.json');
const styleCodes = new Map();
for (const set of lookSources) {
  const file = 'src/shared/'+set+'.json';
  const data = pinned(source,file);
  for (const [i,item] of (data.cards??data).entries()) {
    const coord=item.researchCoordinate??photo.aliases[item.id]?.researchCoordinate??'';
    const archived=set==='portrait-look-catalog';
    if (coord) {
      assert(!styleCodes.has(coord),coord);
      styleCodes.set(coord,item.id);
    }
    add({batch:'E3',owner:'人像风格',file,pointer:(data.cards?'/cards':'')+'/'+i,scope:'portrait_look',
      type:archived?'archived_look':item.category==='layout'?'layout_reference':'portrait_look',id:item.id,
      parent:coord,label:item.name??item.title,item,fields:['description','limitation','scene'],entry:lookUi,revision:item.revision});
  }
}
const research = pinned(styleSha,stylePath);
assert.deepEqual([...styleCodes.keys()].sort(), research.entries.map(item=>item.researchCoordinate).sort());
for (const [i,item] of research.entries.entries()) add({batch:'E3',owner:'艺术研究',file:stylePath,pointer:'/entries/'+i,
  scope:'portrait_style_research',type:'research_reference',id:item.researchCoordinate,
  parent:styleCodes.get(item.researchCoordinate),label:item.title,item,fields:['intent'],entry:'历史定位，关联上面的运行条目',sha:styleSha});

const {storyboardPresets} = local('src/shared/storyboard-presets.ts');
const story = {batch:'E4',owner:'分镜',file:'src/shared/storyboard-presets.ts',scope:'storyboard',entry:'src/ui/Storyboard.tsx'};
for (const p of storyboardPresets) {
  add({...story,type:'storyboard_preset',id:p.id,label:p.brief.name,pointer:'storyboardPresets/'+p.id,item:p.brief,fields:['theme']});
  for (const [i,s] of p.shots.entries()) {
    const row=add({...story,type:'storyboard_seed_shot',parent:p.id,id:String(i+1),label:s.purpose,pointer:'storyboardPresets/'+p.id+'/shots/'+i});
    row.next_action='按方案 ID 和种子序号核对。运行镜头 UUID 为随机，种子正文参与生成，整段排除在补丁外';
  }
}
const paletteFile = 'src/shared/color/palettes.json';
for (const [i,p] of pinned(source,paletteFile).entries()) add({batch:'E4',owner:'色彩工作室',file:paletteFile,pointer:'/'+i,
  scope:'color_studio',type:'color_seed',id:p.id,label:p.name,entry:'src/ui/color-studio/Designer.tsx',revision:p.version});

for (const feature of require('./entrypoints.json')) add(feature);
for (const r of rows) {
  if (r.object_type==='research_reference' || r.object_type==='archived_look') {
    r.review_status='NOT_APPLICABLE';
    r.owner_review='N/A';
    r.next_action='供定位和兼容追溯，当前说明审阅对应运行条目';
  }
}

const contract = pinned(packageSha,bundle+'/content_patch_contract.json');
const configured = require('./copy-review.json');
const candidateLibraries = new Map();
const patches = [];
function score(parts) {
  assert(parts.length===5 && parts.every(n=>Number.isInteger(n)&&n>=0&&n<=2));
  return parts.join('/')+' = '+parts.reduce((a,b)=>a+b,0)+'/10';
}
for (const edit of configured) {
  const [scope,type,parent,id,before,after,changes,evidence] = edit;
  const key=locator(scope,type,parent,id);
  const {row,item}=baseObjects.get(key);
  assert.equal(row.review_status,'NOT_STARTED',key);
  const changeKeys=keys.filter(k=>Object.hasOwn(changes,k));
  assert(changeKeys.length && changeKeys.length===Object.keys(changes).length,key);
  assert(changeKeys.every(k=>contract.allowedFields.includes(k) && Object.hasOwn(item,k) &&
    typeof item[k]==='string' && typeof changes[k]==='string' && changes[k].trim() && changes[k]!==item[k]),key);
  assert(after[0]===2 && after.reduce((a,b)=>a+b,0)>=9,key);
  const original = Object.fromEntries(changeKeys.map(k=>[k,item[k]]));
  const hash = digest(original);
  const patch = {kind,sourceSha:source,path:row.source_path,owner:row.owner,objectType:type,
    stableId:id,parentIdIfNeeded:parent,sourcePointer:row.source_pointer,beforeHash:hash,
    fieldChanges:Object.fromEntries(changeKeys.map(k=>[k,{before:item[k],after:changes[k]}])),
    evidence,reviewStatus:'OWNER_REVIEW'};
  assert(contract.required.every(k=>Object.hasOwn(patch,k)));
  patches.push(patch);
  row.quality_before=score(before);
  row.quality_after=score(after);
  row.review_status='DRAFTED';
  row.patch_ref='candidate-patches.json#'+patches.length;
  row.source_evidence=evidence;
  row.verification_status='HASH_AND_WHITELIST_VERIFIED';
  row.next_action='专业负责人复核后，若获采用授权再按固定路径和原文散列搬运';
  if (row.source_path.includes('/parameter-libraries/') && row.source_path.endsWith('.json')) {
    if (!candidateLibraries.has(scope)) candidateLibraries.set(scope,{raw:pinned(source,row.source_path),file:row.source_path,located:[]});
    const entry=candidateLibraries.get(scope);
    const target=row.source_pointer.split('/').slice(1).reduce((value,k)=>value[k],entry.raw);
    assert.equal(target.id,id);
    assert.equal(digest(Object.fromEntries(changeKeys.map(k=>[k,target[k]]))),hash);
    Object.assign(target,changes);
    entry.located.push({target,original});
  }
}
const proofs = {};
const {draftSignature} = local('src/shared/draft-comparison.ts');
for (const [id, entry] of candidateLibraries) {
  const base = libraries[id];
  const staged = structuredClone(base);
  for (const {target,original} of entry.located) {
    const v=staged.variables.find(v=>v.id===target.id);
    const dest=v??staged.variables.flatMap(v=>v.options).find(o=>o.id===target.id)??staged.presets.find(p=>p.id===target.id);
    assert(dest);
    for (const k of Object.keys(original)) dest[k]=target[k];
  }
  const oldRaw=pinned(source,entry.file);
  const inverse=structuredClone(entry.raw);
  for (const patch of patches.filter(p=>p.path===entry.file)) {
    const target=patch.sourcePointer.split('/').slice(1).reduce((value,k)=>value[k],inverse);
    for (const [k,values] of Object.entries(patch.fieldChanges)) target[k]=values.before;
  }
  assert.deepEqual(inverse,oldRaw);
  const checked=readLibrary(staged);
  const before=[initialConfig(base).choice,...base.presets.map(fromPreset)];
  const after=[initialConfig(checked).choice,...checked.presets.map(fromPreset)];
  const syntheticOptions=base.variables.flatMap(v=>v.options.map(o=>({selections:{[v.id]:[o.id]},custom_values:{}})));
  assert.deepEqual(after,before);
  const comparisons=[...before,...syntheticOptions].flatMap(c=>[false,true].map(compact=>{
    const old=preview(base,c,compact), updated=preview(checked,c,compact);
    assert.deepEqual(updated,old);
    return [compact,old];
  }));
  const libraryDigest = lib=>createHash('sha256').update(draftSignature(lib)).digest('hex');
  const originalLibraryDigest=libraryDigest(base);
  const candidateLibraryDigest=libraryDigest(checked);
  assert.notEqual(candidateLibraryDigest,originalLibraryDigest);
  proofs[id]={choices:before.length+syntheticOptions.length,comparisons:comparisons.length,previewHash:digest(comparisons),
    nonHelpStructureIdentical:true,originalLibraryDigest,candidateLibraryDigest};
}
const lookProofs={};
for (const file of lookSources.map(x=>'src/shared/'+x+'.json')) {
  const base=pinned(source,file);
  const copy=structuredClone(base);
  const sameFile=patches.filter(p=>p.path===file);
  for (const patch of sameFile) {
    const item=patch.sourcePointer.split('/').slice(1).reduce((value,k)=>value[k],copy);
    assert.equal(item.id,patch.stableId);
    assert.deepEqual(Object.keys(patch.fieldChanges),['description']);
    assert.equal(digest({description:item.description}),patch.beforeHash);
    item.description=patch.fieldChanges.description.after;
  }
  const inverse=structuredClone(copy);
  for (const patch of sameFile) {
    const item=patch.sourcePointer.split('/').slice(1).reduce((value,k)=>value[k],inverse);
    item.description=patch.fieldChanges.description.before;
  }
  assert.deepEqual(inverse,base);
  lookProofs[file]={patchCount:sameFile.length,modulesExpressionAvailabilityAndOtherFieldsIdentical:true};
}
const searchExample=patches.find(p=>p.stableId==='F17');
if (searchExample) {
  const probe='投影弯曲';
  const before=libraries.camera_variation.variables.find(v=>v.id==='focal_length').options.find(o=>o.id==='F17');
  const after={...before, ...Object.fromEntries(Object.entries(searchExample.fieldChanges).map(([key,value])=>[key,value.after]))};
  assert(!matchesHelp(before,probe) && matchesHelp(after,probe));
  proofs.search={probe,before:false,candidate:true,scope:'实际 matchesHelp 函数，界面未运行'};
}
const {blockRatio}=local('src/shared/camera-ratio.ts');
const camera=libraries.camera_variation;
const ratioOptions=camera.variables.find(v=>v.id==='aspect_ratio').options;
const ratioObserved=Object.fromEntries(ratioOptions.map(o=>[o.id,blockRatio(camera,{selections:{aspect_ratio:[o.id]},custom_values:{}})]));
assert.deepEqual(ratioObserved,{R01:'1:1',R02:'3:4',R03:'auto',R04:'auto',R05:'9:16',R06:'4:3',
  R07:'auto',R08:'16:9',R09:'auto',R10:'auto',R11:'auto'});
const cameraRows=rows.filter(r=>r.library_id==='camera_variation'&&['variable','option','preset'].includes(r.object_type));
assert(cameraRows.every(r=>r.review_status==='DRAFTED'));
const byType=Object.fromEntries([...new Set(rows.map(r=>r.object_type))].sort().map(t=>[t,rows.filter(r=>r.object_type===t).length]));
const byStatus=Object.fromEntries([...new Set(rows.map(r=>r.review_status))].sort().map(s=>[s,rows.filter(r=>r.review_status===s).length]));
const byLibrary=Object.fromEntries(Object.entries(libraries).map(([k,l])=>[k,{
  variables:l.variables.length,options:l.variables.flatMap(v=>v.options).length,presets:l.presets.length,
}]));
const fixtures=pinned(packageSha,bundle+'/review_fixtures.json').cases.map(f=>({
  id:f.id,scenario:f.scenario,expected:f.expected,actualStatus:'NOT_RUN',
  notes:'此交付只运行 evidence/static-checks.json 中的实测断言。夹具未逐项执行。',
}));
json('candidate-patches.json',{kind,sourceSha:source,sourceHelpHash:'SHA-256 of UTF-8 JSON.stringify over changed original fields, sorted by field name',patches});
json('evidence/static-checks.json',{sourceSha:source,packageSha,styleSha,total:rows.length,byType,byStatus,byLibrary,
  staticAssertions:{productionPathsUnchanged:true,styleCoordinates48To48:styleCodes.size,patchCount:patches.length,proofs,lookProofs,ratioObserved,
    availableStyles:lookSources.slice(0,2).flatMap(set=>{const x=pinned(source,'src/shared/'+set+'.json');return x.cards??x;})
      .reduce((counts,x)=>({...counts,[x.availability]:(counts[x.availability]??0)+1}),{})},
  comparedToLiveInstall:false,realBrowserUi:'NOT_RUN',remoteModel:'NOT_RUN',fixtureResults:fixtures});
const heading=Object.keys(rows[0]);
const csv=cell=>'"'+String(cell).replaceAll('"','""')+'"';
fs.writeFileSync(path.join(__dirname,'coverage-ledger.csv'),'\ufeff'+[heading.join(','),...rows.map(row=>heading.map(k=>csv(row[k])).join(','))].join('\r\n')+'\r\n');
console.log(JSON.stringify({total:rows.length, byType, byStatus, byLibrary, proofs},null,2));
