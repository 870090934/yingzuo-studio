const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const [root, output]=process.argv.slice(2);
const load=(target)=>require(path.resolve(root,target));
const {projectProfessionalBlock,resolveProfessionalClaims}=load('src/background/p06-professional.ts');
const {workspaceParameterLibraries:libs}=load('src/shared/parameter-catalog.ts');
const {fromPreset,initialConfig,preview}=load('src/shared/configurator.ts');
const {blockRatio}=load('src/shared/camera-ratio.ts');
const {draftSignature}=load('src/shared/draft-comparison.ts');
const scopes=[{kind:'single'},{kind:'seriesGlobal',planId:'audit-plan',planRevision:3},
 {kind:'seriesShot',planId:'audit-plan',planRevision:3,shotId:'audit-shot-c'},
 {kind:'localEdit',creationId:'audit-creation',baseAssetId:'audit-image'}];
const result={revision:'36fbeecb3044d684cf7665bbd939158f51ff5f3d',owners:{},failures:[],projectionOnly:true};
for(const owner of ['camera_variation','photographic_color','makeup_styling','face_morphology']){
 const lib=libs[owner];
 const keys=new Set(lib.variables.flatMap(v=>v.options.map(o=>o.id)));
 const stat={evaluated:0,skippedDisabled:0,mapped:0,opaque:0,staleTextRefused:0,localExcluded:0,opaqueExamples:[]};
 for(const preset of lib.presets){
  const choice=fromPreset(preset);
  for(const compact of [false,true]){
   const rendered=preview(lib,choice,compact,[]);
   if(rendered.missing.length||!rendered.text){++stat.skippedDisabled;continue;}
   const optionIds=[...new Set(rendered.codes.map(code=>code.split('·').at(-1)).filter(code=>keys.has(code)))];
   // Current VerticalConfigurator shape for these four owners does not include lookChoice.
   const block={id:owner,name:lib.name,text:rendered.text,
    ...(owner==='photographic_color'?{libraryVersion:lib.version,presetId:preset.id}:{}),
    ...(choice.adoptedPalette?{adoptedPalette:choice.adoptedPalette}:{}),
    ...(choice.gradingRecipe?{gradingRecipe:choice.gradingRecipe}:{}),optionIds,ratio:blockRatio(lib,choice)};
   const saved={id:owner,version:7,config:{...initialConfig(lib),choice,compact,preset:preset.id}};
   const [single,global,shot,edit]=scopes.map(scope=>projectProfessionalBlock(block,scope,saved));
   ++stat.evaluated;
   for(const alternate of [global,shot])assert.equal(draftSignature(alternate),draftSignature(single));
   assert.equal(single.text,rendered.text);
   assert.equal(edit.status,'omitted');
   assert.equal(edit.fields.length,0);
   ++stat.localExcluded;
   const wrong=projectProfessionalBlock({...block,text:block.text+' 独审改文'},scopes[0],saved);
   assert.equal(wrong.status,'opaque');assert.equal(wrong.fields.length,0);
   ++stat.staleTextRefused;
   if(single.status==='mapped')++stat.mapped;
   else {++stat.opaque;if(stat.opaqueExamples.length<5)stat.opaqueExamples.push({preset:preset.id,compact,reason:single.reason,optionIds});}
  }
 }
 result.owners[owner]=stat;
}
const draftId='audit-draft';
let events=0;
for(const scope of scopes){
 const target={draftId,scope};
 const claim=(objectId,extra={})=>({target,owner:'lighting',field:'CR',purpose:'parameterSection',
  valueKey:'CR02',level:'professional-or-manual',source:{kind:'professional',owner:'lighting',objectId,version:3,contributionKey:'lighting.CR'},...extra});
 const a=claim('light-adopted'),b=claim('independent-equivalent');
 const stage=claims=>resolveProfessionalClaims(target,claims).map(x=>[x.decision.state,x.effectiveSources.length]);
 assert.deepEqual(stage([a,a,b]),[['selected',2]]);
 assert.deepEqual(stage([b]),[['selected',1]]);
 assert.deepEqual(stage([]),[]);
 assert.deepEqual(stage([a,{...b,valueKey:'CR03'}]),[['choose',0]]);
 assert.deepEqual(stage([a,{...b,purpose:'explanation'}]),[['selected',1],['selected',1]]);
 assert.throws(()=>stage([a,{...b,target:{...target,draftId:'another-draft'}}]),/SCOPE_MISMATCH/);
 events+=6;
}
result.resolverChecks=events;
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
