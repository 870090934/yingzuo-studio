import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {makeSnapshot,snapshotReferences,generationPrompt,jobFingerprint} from '../src/shared/domain';
import {DraftStore} from '../src/background/draft';
import {cleanPrefs} from '../src/background/backup';
import {preparationPlan} from '../src/shared/preparation-snapshot';
import {compileQuickCombination,mergeQuickCombination} from '../src/background/professional-combo';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {appliedConfigurationPrompt} from '../src/shared/generation-configuration-prompt';
import {bodyConfigurationReadback,bodyPresetOrigin} from '../src/shared/body-configuration';
import {fromPreset,preview} from '../src/shared/configurator';
import {parameterBlocks} from '../src/shared/parameter-blocks';

const inputs={source:false,recipe:false,identity:false,decompose:true,white:true,decomposeId:'board',whiteId:'white'};
test('one named recipe replaces the previous entire prompt and leaves the reverse scheme and manual draft independent',()=>{
 const a={...DEFAULT_TEMPLATES[0],kind:'generation' as const,id:'set-a',name:'整套甲',instruction:'甲的完整第一段\n甲的完整第二段',version:2};
 const b={...a,id:'set-b',name:'整套乙',instruction:'乙的完整第一段\n乙的完整第二段',version:3};
 const templates=[...DEFAULT_TEMPLATES,a,b],prefs={...DEFAULT_PREFS,generationExtraPrompt:'固定的附加要求'};
 const request={kind:'generate' as const,sourceId:'s',prompt:'手写草稿',inputs:{source:false,recipe:true,identity:false,decompose:false,white:false,generationRecipeId:a.id,useExtraPrompt:true}};
 const saved=makeSnapshot(request,[],templates,prefs,[]);
 assert.deepEqual(saved.generationRecipe,{id:a.id,name:a.name,version:2});assert.equal(saved.prompt,a.instruction);
 request.inputs.generationRecipeId=b.id;
 const next=makeSnapshot(request,[],templates,prefs,[]);assert.equal(next.prompt,b.instruction);
 const text=generationPrompt(next);assert.ok(text.includes(b.instruction));assert.match(text,/固定的附加要求/);assert.doesNotMatch(text,/手写草稿|甲的完整/);
 assert.notEqual(jobFingerprint('generate',saved),jobFingerprint('generate',next));
 const attach={...request,inputs:{...request.inputs,includePanelPrompt:true}};
 const combined=makeSnapshot(attach,[],templates,prefs,[]);
 assert.equal(combined.panelPrompt,'手写草稿');
 assert.notEqual(jobFingerprint('generate',combined),jobFingerprint('generate',{...combined,panelPrompt:'另一段草稿'}));
 const same=makeSnapshot({...attach,prompt:b.instruction},[],templates,prefs,[]);
 assert.equal(generationPrompt(same).split(b.instruction).length,2);
 const prep=preparationPlan(attach,['reverse','white','decompose'],false,[],templates,prefs,[]);
 for(const {snapshot} of prep.preparations){
  assert.equal(snapshot.inputs?.generationRecipeId,undefined);assert.equal(snapshot.generationExtraPrompt,undefined);
  assert.doesNotMatch(snapshot.preparation!.instruction,/甲的完整|乙的完整|固定的附加要求|手写草稿/);
 }
 assert.equal(makeSnapshot({...request,inputs:{...request.inputs,generationRecipeId:undefined}},[],templates,prefs,[]).prompt,'手写草稿');
 assert.throws(()=>makeSnapshot(request,[],[a,{...b,deletedAt:1}],prefs,[]),/生图配方已不可用/);
 const unchecked=makeSnapshot({...request,inputs:{...request.inputs,recipe:false}},[],templates,prefs,[]);
 assert.equal(unchecked.generationRecipe,undefined);assert.equal(unchecked.inputs?.generationRecipeId,undefined);assert.doesNotMatch(generationPrompt(unchecked),/乙的完整/);
});
test('the fixed generation prompt is opt-in, independent of the reverse recipe and frozen for each task',()=>{
 const prefs={...DEFAULT_PREFS,generationExtraPrompt:'  逆光拍摄\n保留细小纹理  '};
 const selection={source:false,recipe:false,identity:false,decompose:false,white:false};
 const request={kind:'generate' as const,inputs:{...selection,useExtraPrompt:true},prompt:'没有勾选的文字'};
 const saved=makeSnapshot(request,[],DEFAULT_TEMPLATES,prefs,[]);
 const body='逆光拍摄\n保留细小纹理';
 assert.equal(saved.generationExtraPrompt,body);
 assert.deepEqual(snapshotReferences(saved),[]);
 assert.equal(generationPrompt(saved).split(body).length,2);
 assert.doesNotMatch(generationPrompt(saved),/没有勾选的文字/);
 prefs.generationExtraPrompt='另一种布光';
 const next=makeSnapshot(request,[],DEFAULT_TEMPLATES,prefs,[]);
 assert.notEqual(jobFingerprint('generate',saved),jobFingerprint('generate',next));
 assert.ok(generationPrompt(saved).includes(body));
 const withBoth={...request,inputs:{...request.inputs,recipe:true},prompt:'一只蓝色茶杯'};
 const combined=makeSnapshot(withBoth,[],DEFAULT_TEMPLATES,prefs,[]);
 assert.match(generationPrompt(combined),/一只蓝色茶杯[\s\S]*另一种布光/);
 const off=makeSnapshot({...withBoth,inputs:{...selection,recipe:true}},[],DEFAULT_TEMPLATES,prefs,[]);
 assert.equal(off.generationExtraPrompt,undefined);
 assert.doesNotMatch(generationPrompt(off),/另一种布光/);
 assert.throws(()=>makeSnapshot(request,[],DEFAULT_TEMPLATES,{...prefs,generationExtraPrompt:'  '},[]),/生图附加提示词/);
});
test('the editor combination counts the same professional sections as the real generation compiler',async()=>{
 const picks=[['lighting','LIGHT01'],['photographic_color','PC_PRE_PHOTO_001']].map(([owner,presetId])=>({
  library:{owner,ownerRevision:0,libraryVersion:workspaceParameterLibraries[owner].version},presetId,
 }));
 const {blocks}=await compileQuickCombination({get:async()=>undefined},picks);
 assert.deepEqual(blocks.map(block=>block.presetOrigin?.id),['LIGHT01','PC_PRE_PHOTO_001']);
 const inputs={source:false,recipe:true,identity:false,decompose:false,white:false};
 const request={kind:'generate' as const,mode:'prompt' as const,prompt:'雨夜玻璃窗旁，暖色点缀。',inputs};
 const baseline=makeSnapshot(request,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const snapshot=makeSnapshot({...request,inputs:{...inputs,parameters:blocks}},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const prompt=generationPrompt(snapshot),section=appliedConfigurationPrompt(blocks);
 assert.ok(section.length>0);
 assert.ok(prompt.includes(section));
 assert.equal(prompt.length-generationPrompt(baseline).length,section.length);
 assert.equal(snapshot.prompt,request.prompt);
 await assert.rejects(()=>compileQuickCombination({get:async()=>undefined},[picks[0],picks[0]]),/每个专业库/);
 await assert.rejects(()=>compileQuickCombination({get:async()=>undefined},[{...picks[0],library:{...picks[0].library,ownerRevision:1}}]),/版本已变化/);
});

test('successive single quick applications keep unrelated settings and replace only a preset from the same library',async()=>{
 const store={get:async()=>undefined};
 async function compile(owner:string,presetId:string){
  const library={owner,ownerRevision:0,libraryVersion:workspaceParameterLibraries[owner].version};
  return (await compileQuickCombination(store,[{library,presetId}])).blocks;
 }
 const initial=[{id:'color_grading',name:'调色',text:'保留调色要求'}];
 const skin=await compile('skin_surface','SKIN18');
 const face=await compile('face_morphology','FACE_DEFINED');
 const refreshedSkin=await compile('skin_surface','SKIN01');
 const combined=mergeQuickCombination(mergeQuickCombination(initial,skin),face);
 assert.deepEqual(combined,[...initial,...skin,...face]);
 assert.ok(face[0].faceAdjustment);
 assert.deepEqual(mergeQuickCombination(combined,refreshedSkin),[...initial,...face,...refreshedSkin]);
});

test('applied body presets retain their true branch and exact prompt, including older draft blocks',()=>{
 const library=workspaceParameterLibraries.female_body;
 const preset=library.presets.find(item=>item.id==='BODY01')!;
 const choice=fromPreset(preset);
 const text=preview(library,choice).text;
 const old={id:library.library_id,name:library.name,text,lookChoice:choice};
 const withOrigin={...old,presetOrigin:bodyPresetOrigin(library,choice,preset)};
 const blocks=parameterBlocks([withOrigin])!;
 assert.equal(blocks[0].presetOrigin?.id,'BODY01');
 assert.equal(bodyConfigurationReadback(old)?.matched?.id,'BODY01');
 const adjusted={...choice,supplement:'手写局部补充'};
 assert.equal(bodyPresetOrigin(library,adjusted,preset),undefined);
 assert.equal(bodyConfigurationReadback({...old,lookChoice:adjusted})?.matched,undefined);
 const request={kind:'generate' as const,mode:'prompt' as const,prompt:'蓝色衣服人物肖像',
  inputs:{source:false,recipe:true,identity:false,decompose:false,white:false}};
 const baseline=makeSnapshot(request,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const result=makeSnapshot({...request,inputs:{...request.inputs,parameters:blocks}},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const shown=appliedConfigurationPrompt([old]);
 assert.ok(shown.includes(text)&&generationPrompt(result).includes(shown));
 assert.equal(generationPrompt(result).length-generationPrompt(baseline).length,shown.length);
});
test('the summary includes manually applied image quality alongside a body preset',()=>{
 const bodyLibrary=workspaceParameterLibraries.female_body;
 const bodyPreset=bodyLibrary.presets.find(item=>item.id==='BODY01')!;
 const bodyChoice=fromPreset(bodyPreset);
 const blocks=[{id:bodyLibrary.library_id,name:bodyLibrary.name,text:preview(bodyLibrary,bodyChoice).text,
  presetOrigin:bodyPresetOrigin(bodyLibrary,bodyChoice,bodyPreset)},
 {id:'image_quality',name:'相机成像与画质参数库',text:'感光度设为 ISO 400，暗部保留自然层次。'}];
 const request={kind:'generate' as const,prompt:'窗边的静物',inputs:{source:false,recipe:true,identity:false,decompose:false,white:false,parameters:blocks}};
 const compiled=generationPrompt(makeSnapshot(request,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]));
 const shown=appliedConfigurationPrompt(blocks);
 assert.ok(compiled.includes(blocks[1].text));
 assert.ok(shown.includes(blocks[1].text));
 assert.ok(compiled.includes(shown));
 assert.ok(shown.length>appliedConfigurationPrompt(blocks.slice(0,1)).length);
});
test('automatic fixed instructions persist for new generations and can be cleared without rewriting any draft',()=>{
 const fixed='保持冷色背景和细小纹理';
 const prefs=cleanPrefs({...DEFAULT_PREFS,generationExtraPrompt:fixed,generationExtraPromptAutomatic:true});
 const request={kind:'generate' as const,mode:'prompt' as const,prompt:'画一只蓝色茶杯'};
 const legacy=makeSnapshot(request,[],DEFAULT_TEMPLATES,prefs,[]);
 assert.equal(legacy.inputs,undefined);
 assert.equal(generationPrompt(legacy).split(fixed).length,2);
 const manual={...request,inputs:{source:false,recipe:true,identity:false,decompose:false,white:false,useExtraPrompt:false}};
 const enabled=makeSnapshot(manual,[],DEFAULT_TEMPLATES,prefs,[]);
 assert.equal(enabled.inputs?.useExtraPrompt,true);
 assert.equal(generationPrompt(enabled).split(fixed).length,2);
 const pipeline=preparationPlan({...manual,sourceId:'a'},['reverse','white'],true,[],DEFAULT_TEMPLATES,prefs,[]);
 assert.equal(pipeline.generation?.generationExtraPrompt,fixed);
 assert.ok(pipeline.preparations.every(preparation=>!preparation.snapshot.generationExtraPrompt&&!preparation.snapshot.preparation?.instruction.includes(fixed)));
 const disabled=makeSnapshot({...manual,inputs:{...manual.inputs,useExtraPrompt:true}},[],DEFAULT_TEMPLATES,
  cleanPrefs({...prefs,generationExtraPrompt:''}),[]);
 assert.equal(disabled.inputs?.useExtraPrompt,undefined);
 assert.doesNotMatch(generationPrompt(disabled),/保持冷色背景和细小纹理/);
 assert.equal(generationPrompt(enabled).split(fixed).length,2);
});
test('the fixed prompt and the current selection survive preference normalization without enabling it for old data',()=>{
 const saved=cleanPrefs({...DEFAULT_PREFS,generationExtraPrompt:'  柔和侧光  ',quick:{...DEFAULT_PREFS.quick,inputs:{...inputs,useExtraPrompt:true}}});
 assert.equal(saved.generationExtraPrompt,'柔和侧光');
 assert.equal(saved.quick.inputs?.useExtraPrompt,true);
 assert.equal(cleanPrefs(DEFAULT_PREFS).quick.inputs?.useExtraPrompt,undefined);
 assert.throws(()=>cleanPrefs({...DEFAULT_PREFS,generationExtraPrompt:42 as any}),/生图附加提示词/);
 assert.throws(()=>cleanPrefs({...DEFAULT_PREFS,quick:{...DEFAULT_PREFS.quick,inputs:{...inputs,useExtraPrompt:'yes' as any}}}),/选择无效/);
});
const card={id:'card',name:'SECRET IDENTITY',description:'PRIVATE DESCRIPTION',tags:[],sourceIds:['face'],mainSourceId:'face',referenceAssetIds:[],versions:[],createdAt:1,updatedAt:1};
test('explicit references work without recipe, source or selected identity, with stable role order',()=>{
 const s=makeSnapshot({kind:'generate',sourceId:'unused',prompt:'UNSELECTED RECIPE',characterId:'card',inputs} as any,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.deepEqual(snapshotReferences(s),['board','white']);assert.equal(s.identity,undefined);
 const prompt=generationPrompt(s);assert.doesNotMatch(prompt,/UNSELECTED RECIPE|PRIVATE DESCRIPTION|SECRET IDENTITY/);assert.match(prompt,/第1张.*拆解/);assert.match(prompt,/第2张.*白模/);assert.match(prompt,/不.*(白色皮肤|白模皮肤|无五官)/);assert.match(prompt,/不.*(分区|拆解板)/);assert.match(prompt,/白模.*(空间|姿态).*拆解.*(设计|装扮|细节)/);
});
test('explicit selected refs override legacy mode and preserve source, decompose, white, identity, mods order',()=>{
 const s=makeSnapshot({kind:'generate',mode:'prompt',sourceId:'source',prompt:'recipe',characterId:'card',inputs:{...inputs,source:true,recipe:true,identity:true},modificationReferences:[{assetId:'glasses',instruction:'眼镜'}]} as any,[{...card,referenceAssetIds:['face']}],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.deepEqual(snapshotReferences(s),['source','board','white','face','glasses']);assert.match(generationPrompt(s),/第4张.*人物原照/);
});
test('selected missing derived inputs reject but inactive character preservation does not require a card',()=>{
 assert.throws(()=>makeSnapshot({kind:'generate',prompt:'x',inputs:{...inputs,whiteId:undefined}} as any,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/白模/);
 const s=makeSnapshot({kind:'generate',sourceId:'s',inputs:{...inputs,identity:false},preserveFrom:{identity:['发型'],reference:[]}},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.deepEqual(s.preserveFrom,{identity:[],reference:[]});assert.equal(s.identity,undefined);
});

test('optional character uses only selected prompt or image inputs and never leaks inactive identity',()=>{
 for(const kind of ['prompt','source','decompose','white'] as const){
  const chosen={source:kind==='source',recipe:kind==='prompt',identity:false,decompose:kind==='decompose',white:kind==='white',decomposeId:'board',whiteId:'white'};
  const from={identity:['人物','发色'],reference:['画风']};const before=structuredClone(from);
  const s=makeSnapshot({kind:'generate',sourceId:'sample',prompt:'蓝色方块在灰色桌上',characterId:'card',inputs:chosen,preserveFrom:from},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
  assert.equal(s.identity,undefined);assert.deepEqual(s.preserveFrom,{identity:[],reference:['画风']});assert.deepEqual(from,before);
  assert.deepEqual(snapshotReferences(s),kind==='prompt'?[]:[kind==='source'?'sample':kind==='decompose'?'board':'white']);
  const text=generationPrompt(s);assert.match(text,/本次不使用人物卡/);assert.doesNotMatch(text,/PRIVATE DESCRIPTION|SECRET IDENTITY|人物卡身份优先|身份以之后的人物参考|严格取自第\d+张人物参考/);
 }
});

test('optional character is carried into reverse preparation as well as the final oneclick snapshot',()=>{
 const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='card';prefs.quick.preserveFrom={identity:['人物','发色'],reference:['服装']};
 const templates=structuredClone(DEFAULT_TEMPLATES);templates[0].instruction='只分析本次样片的可见造型';prefs.quick.reverseTemplateId=templates[0].id;
 const plan=preparationPlan({kind:'generate',sourceId:'sample',characterId:'card',inputs:{...inputs,decompose:false,white:false,recipe:true}},['reverse','white'],true,[card],templates,prefs,[]);
 assert.equal(plan.generation?.identity,undefined);assert.deepEqual(plan.generation?.preserveFrom?.identity,[]);
 const reverse=plan.preparations.find(p=>p.kind==='reverse')!.snapshot;
 assert.match(reverse.preparation!.instruction,/本次不使用人物卡/);assert.doesNotMatch(reverse.preparation!.instruction,/人物卡待选择|以人物卡为准|已选人物卡/);
 assert.deepEqual(reverse.preserveFrom?.identity,[]);assert.deepEqual(prefs.quick.preserveFrom.identity,['人物','发色']);
});
test('fingerprints include masks and chosen derived images',()=>{
 const s=makeSnapshot({kind:'generate',sourceId:'source',prompt:'recipe'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.notEqual(jobFingerprint('generate',s),jobFingerprint('generate',{...s,inputs} as any));
 assert.notEqual(jobFingerprint('generate',{...s,inputs} as any),jobFingerprint('generate',{...s,inputs:{...inputs,whiteId:'other'}} as any));
});
test('default preparation prompts preserve both supplied bodies verbatim and normalize masks and output order',async()=>{
 const p:any=await import('../src/shared/preparation').catch(()=>({}));assert.equal(typeof p.defaultGenerationInputs,'function');
 const spec=(await readFile(new URL('../docs/superpowers/specs/2026-11-01-拆解与白模默认提示词.md',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
 assert.equal(p.DEFAULT_PREPARATION_PROMPTS.white,spec.split('## 白模默认正文\n\n')[1].split('\n\n## 拆解默认正文')[0].trim());
 assert.equal(p.DEFAULT_PREPARATION_PROMPTS.decompose,spec.split('## 拆解默认正文\n\n')[1].trim());
 assert.deepEqual(p.normalizeOutputs(['white','reverse','white','decompose']),['reverse','decompose','white']);
 assert.equal(p.defaultGenerationInputs('prompt').source,false);assert.equal(p.defaultGenerationInputs('reference').source,true);
 assert.throws(()=>p.normalizeOutputs(['unknown']),/加工/);
});
test('draft CAS detects changed masks and switching source clears old derived assets',async()=>{
 let data:any=structuredClone({draft:{sourceId:'source',prompt:'recipe',inputs,outputs:['white']}});
 const store=new DraftStore({get:async()=>structuredClone(data),set:async v=>{data=structuredClone(v);}});
 const old=structuredClone(data.draft);data.draft.inputs.recipe=true;
 assert.equal((await store.save({...old,prompt:'stale'},old)).saved,false);
 const changed=await store.save({sourceId:'new',inputs,outputs:['white']} as any);
 assert.equal((changed.draft as any).inputs.decomposeId,undefined);assert.equal((changed.draft as any).inputs.whiteId,undefined);
 assert.equal((changed.draft as any).inputs.decompose,false);assert.equal((changed.draft as any).inputs.white,false);
});
test('old absent and blank draft text remain equivalent during compare-and-save',async()=>{
 let data:any={draft:{sourceId:'s'}};const store=new DraftStore({get:async()=>structuredClone(data),set:async v=>{data=structuredClone(v);}});
 assert.equal((await store.save({sourceId:'s',prompt:'new'},{sourceId:'s',prompt:''})).saved,true);
});
test('empty selected recipe still rejects without selected prepared images, and missing identity rejects',()=>{
 assert.throws(()=>makeSnapshot({kind:'generate',sourceId:'source',inputs:{...inputs,recipe:true,decompose:false,white:false}} as any,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/配方/);
 assert.throws(()=>makeSnapshot({kind:'generate',sourceId:'source',inputs:{...inputs,identity:true}} as any,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/人物卡/);
});

for(const selection of ['white','decompose','both'] as const)test(`selected ${selection} images generate with an empty checked recipe and role-specific final instructions`,()=>{
 const selected={...inputs,recipe:true,identity:true,decompose:selection!=='white',white:selection!=='decompose'};
 const selectedCard={...card,referenceAssetIds:['face']};
 const s=makeSnapshot({kind:'generate',sourceId:'unused',prompt:'   ',characterId:'card',inputs:selected,preserveFrom:{identity:['人物','发色'],reference:[]}},[selectedCard],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.equal(s.prompt.trim(),'');assert.deepEqual(snapshotReferences(s),[...(selected.decompose?['board']:[]),...(selected.white?['white']:[]),'face']);
 const prompt=generationPrompt(s);assert.match(prompt,/成片要求：[\s\S]*单张真人摄影/);assert.doesNotMatch(prompt,/画面配方：/);assert.match(prompt,/人物卡.*身份/);assert.match(prompt,/保留人物卡：人物、发色/);
 if(selected.white)assert.match(prompt,/自然肤色和完整五官/);
 if(selected.decompose)assert.match(prompt,/不得把拆解板、分区、文字标签/);
 if(selection==='decompose')assert.match(prompt,/未提供的姿态与场景.*自然.*简洁/);
 if(selection==='both')assert.match(prompt,/白模优先.*拆解图优先/);
 const written=makeSnapshot({kind:'generate',prompt:'用户要求的场景与画风',characterId:'card',inputs:selected},[selectedCard],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.match(generationPrompt(written),/画面配方：\n用户要求的场景与画风/);assert.doesNotMatch(generationPrompt(written),/成片要求：/);
});
test('explicitly deselecting identity cannot silently redirect legacy preservation to the sample',()=>{
 const snapshot=makeSnapshot({kind:'generate',sourceId:'source',inputs,preserve:['人物']},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.equal(snapshot.identity,undefined);assert.deepEqual(snapshot.preserveFrom?.identity,[]);assert.ok(!snapshot.preserveFrom?.reference.includes('人物'));assert.ok(!snapshot.preserve.includes('人物'));
});
test('preferences keep output selection and editable prompts but never retain hover derived IDs',()=>{
 const p:any=cleanPrefs({quick:{...DEFAULT_PREFS.quick,inputs,outputs:['white']},preparationPrompts:{white:'white custom',decompose:'board custom'}} as any);
 assert.deepEqual(p.quick.outputs,['white']);assert.equal(p.quick.inputs.whiteId,undefined);assert.equal(p.quick.inputs.white,true);assert.equal(p.preparationPrompts.white,'white custom');
});
test('changing source preserves manual recipe but clears tagged automatic recipe and all old derived references',async()=>{
 for(const automatic of [false,true]){
  let data:any={draft:{sourceId:'old',prompt:'written recipe',...(automatic?{promptSourceId:'old'}:{}),inputs:structuredClone(inputs),outputs:['white']}};
  const store=new DraftStore({get:async()=>structuredClone(data),set:async v=>{data=structuredClone(v);}});const changed=await store.save({sourceId:'new'});
  assert.equal(changed.draft.prompt,automatic?undefined:'written recipe');assert.equal((changed.draft as any).promptSourceId,undefined);assert.equal(changed.draft.inputs?.white,false);assert.equal(changed.draft.inputs?.whiteId,undefined);assert.deepEqual(changed.draft.outputs,['white']);
 }
});
test('draft CAS includes automatic recipe source and rejects carrying that text to another source',async()=>{
 let data:any={draft:{sourceId:'old',prompt:'recipe',promptSourceId:'old'}};const store=new DraftStore({get:async()=>structuredClone(data),set:async v=>{data=structuredClone(v);}});
 assert.equal((await store.save({sourceId:'old',prompt:'overwrite'},{sourceId:'old',prompt:'recipe'})).saved,false);
 const changed=await store.save({sourceId:'new',prompt:'recipe',promptSourceId:'old'} as any);assert.equal(changed.draft.prompt,undefined);assert.equal((changed.draft as any).promptSourceId,undefined);
});
test('draft CAS includes exact preparation task bindings and source changes clear them',async()=>{
 let data:any={draft:{sourceId:'sample',prompt:'manual',preparationJobs:{white:'white-old'}}};const store=new DraftStore({get:async()=>structuredClone(data),set:async v=>{data=structuredClone(v);}});
 const expected=structuredClone(data.draft);data.draft.preparationJobs.white='white-new';assert.equal((await store.save({...expected,prompt:'stale'},expected)).saved,false);
 const changed=await store.save({sourceId:'other'});assert.equal((changed.draft as any).preparationJobs,undefined);assert.equal(changed.draft.prompt,'manual');
});
test('new preparation job bindings preserve frozen draft fields and cannot overwrite edits while preparing',async()=>{
 let data:any={draft:{sourceId:'sample',prompt:'manual',inputs:structuredClone(inputs),outputs:['white']}};const store:any=new DraftStore({get:async()=>structuredClone(data),set:async(v:any)=>{data=structuredClone(v);}});assert.equal(typeof store.bindPreparationJobs,'function');
 const expected=structuredClone(data.draft),jobs=[{id:'new-white',kind:'white',snapshot:{sourceId:'sample'}},{id:'ignore',kind:'generate',snapshot:{sourceId:'sample'}}];
 assert.equal(await store.bindPreparationJobs('sample',jobs,expected),true);assert.equal(data.draft.preparationJobs.white,'new-white');assert.equal(data.draft.prompt,'manual');assert.deepEqual(data.draft.inputs,inputs);
 const before=structuredClone(data.draft);data.draft.prompt='edited while running';assert.equal(await store.bindPreparationJobs('sample',[{...jobs[0],id:'newer'}],before),false);assert.equal(data.draft.preparationJobs.white,'new-white');assert.equal(data.draft.prompt,'edited while running');
 assert.equal(await store.bindPreparationJobs('different',jobs,structuredClone(data.draft)),false);
 await assert.rejects(()=>store.save({sourceId:'sample',preparationJobs:{white:'../invalid'}}),/加工.*绑定/);
});
test('recipe-disabled series keeps independent shot directions while excluding all recipe text',()=>{
 const s=makeSnapshot({kind:'generate',sourceId:'sample',prompt:'PRIVATE RECIPE',inputs:{source:true,recipe:false,identity:false,decompose:false,white:false},batch:'series',count:3},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const first=(generationPrompt as any)(s,'PRIVATE RECIPE',0),second=(generationPrompt as any)(s,'PRIVATE RECIPE',1);assert.doesNotMatch(first,/PRIVATE RECIPE/);assert.match(first,/组照第1\/3张/);assert.match(second,/组照第2\/3张/);assert.notEqual(first,second);
});
test('an already applied normalized draft succeeds without writing despite an older CAS baseline',async()=>{
 const current:any={sourceId:'sample',prompt:'manual',inputs:structuredClone(inputs),outputs:['decompose','white'],preparationJobs:{decompose:'board-job',white:'white-job'}};let writes=0;
 const store=new DraftStore({get:async()=>({draft:structuredClone(current)}),set:async()=>{writes++;}});
 const desired={...structuredClone(current),outputs:['white','decompose','white'],preparationJobs:{white:'white-job',decompose:'board-job'}},previous={...structuredClone(current),preparationJobs:{}};
 const accepted=await store.save(desired,previous);assert.equal(accepted.saved,true);assert.equal(writes,0);assert.deepEqual(accepted.draft,current);
 const conflict=await store.save({...desired,prompt:'stale edit'},previous);assert.equal(conflict.saved,false);assert.equal(writes,0);assert.equal(conflict.draft.prompt,'manual');
});
test('capturing the same source again preserves its inputs and other explicit preparation bindings',async()=>{
 let data:any={draft:{sourceId:'same',prompt:'manual',inputs:structuredClone(inputs),outputs:['white'],preparationJobs:{decompose:'keep-board'}}};const before=structuredClone(data.draft);const store=new DraftStore({get:async()=>structuredClone(data),set:async v=>{data=structuredClone(v);}});
 const saved=await store.save({sourceId:'same'});assert.deepEqual(saved.draft,before);
});

test('palette ignores transparent padding and retains dominant area; unselected palette never reaches the generation prompt',async()=>{
 const {samplePalette}=await import('../src/shared/palette');
 const {generationPrompt}=await import('../src/shared/domain');
 const pixels=new Uint8ClampedArray([20,40,80,255,20,40,80,255,240,160,20,255,255,255,255,0]);
 const palette=samplePalette(pixels);assert.equal(palette.length,2);assert.equal(palette[0].percent,66.7);
 const s={...makeSnapshot({kind:'generate',prompt:'静物',inputs:{source:false,identity:false,recipe:true,decompose:false,white:false}},[],[],DEFAULT_PREFS,[]),palette};
 assert.doesNotMatch(generationPrompt(s),/#142850/);s.inputs!.usePalette=true;assert.match(generationPrompt(s),/#142850/);
});

test('反推模型独立保存，确认输出与一键生成分别冻结文字和图片通道',()=>{
 for(const [image,reverse] of [['codex','evolink'],['evolink','chatgpt'],['chatgpt','codex']] as const){
  const prefs=cleanPrefs({...DEFAULT_PREFS,quick:{...DEFAULT_PREFS.quick,provider:image,reverseProvider:reverse}});
  const plan=preparationPlan({kind:'generate',sourceId:'s',inputs:{source:true,identity:false,recipe:true,decompose:false,white:false}},['reverse','white'],true,[],DEFAULT_TEMPLATES,prefs,[]);
  assert.equal(plan.preparations[0].snapshot.provider,reverse);
  assert.equal(plan.preparations[0].snapshot.reverseModel,reverse==='evolink'?'gemini-4-neon':undefined);
  assert.equal(plan.preparations[1].snapshot.provider,image);
  assert.equal(plan.generation?.provider,image);
 }
});

test('sample aliases match attachment order and are excluded when that reference group is unchecked',()=>{
 const req={kind:'generate' as const,sourceId:'b',prompt:'参考图片2的灯光',inputs:{source:true,recipe:true,identity:false,decompose:false,white:false,extraSourceIds:['a','c']}};
 const make=()=>makeSnapshot(req,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const snapshot=make();assert.deepEqual(snapshotReferences(snapshot),['b','a','c']);
 for(const n of [1,2,3])assert.ok(generationPrompt(snapshot).includes('参考图片'+n+'：第'+n+'张图'));
 req.inputs.source=false;assert.deepEqual(snapshotReferences(make()),[]);assert.doesNotMatch(generationPrompt(make()),/参考图片\d+：/);
});
