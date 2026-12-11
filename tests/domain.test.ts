import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectReferences,renderTemplate,identitySnapshot,makeSnapshot,generationPrompt,reversePrompt,seriesPrompt,jobFingerprint,snapshotReferences} from '../src/shared/domain';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {CharacterCard,Creation} from '../src/shared/types';
const card:CharacterCard={id:'c1',name:'人物一',tags:[],description:'原人物',sourceIds:['face','extra'],mainSourceId:'face',versions:[{id:'v1',assetId:'triptych',createdAt:1,confirmed:true}],activeVersionId:'v1',referenceAssetIds:['face','triptych'],createdAt:1,updatedAt:1};
test('two generation modes have different actual visual inputs',()=>{
 assert.deepEqual(selectReferences({mode:'prompt',sourceId:'sample',identityIds:['face','triptych']}),['face','triptych']);
 assert.deepEqual(selectReferences({mode:'reference',sourceId:'sample',identityIds:['face','triptych']}),['sample','face','triptych']);
});
test('identity snapshots do not mutate with live card',()=>{const copy=structuredClone(card);const s=identitySnapshot(copy);copy.mainSourceId='other';copy.versions[0].assetId='new';assert.deepEqual(s.referenceIds,['face','triptych']);});
test('character references use only selected images and default to the confirmed triptych',()=>{const c=structuredClone(card);delete c.referenceAssetIds;assert.deepEqual(identitySnapshot(c).referenceIds,['triptych']);c.referenceAssetIds=['extra'];assert.deepEqual(identitySnapshot(c).referenceIds,['extra']);assert.equal(identitySnapshot(c).versionId,undefined);c.referenceAssetIds=['triptych'];assert.deepEqual(identitySnapshot(c).referenceIds,['triptych']);c.referenceAssetIds=[];assert.throws(()=>identitySnapshot(c),/至少选择一张/);c.referenceAssetIds=['unconfirmed'];assert.throws(()=>identitySnapshot(c),/参考|确认/);});
test('the sole selected triptych is labelled as the primary identity reference',()=>{const c={...card,referenceAssetIds:['triptych']};const s=makeSnapshot({kind:'generate',characterId:'c1',mode:'prompt',prompt:'portrait',preserveFrom:{identity:['发型'],reference:[]}},[c],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);assert.match(generationPrompt(s),/第1张图是已确认人物三视图/);assert.match(generationPrompt(s),/严格取自第1张人物参考/);});
test('element boards do not acquire implied pose and scene instructions in either channel or generation entry',()=>{
 const recipe='图1是服装与发型的元素拆解板，仅参考款式，不提供统一姿势或场景；人物身份以图2的人物卡为准。';
 for(const provider of ['codex','chatgpt'] as const)for(const kind of ['generate','quick'] as const){
  const s=makeSnapshot({kind,provider,mode:'reference',sourceId:'board',characterId:'c1',prompt:recipe,preserveFrom:{identity:['人物'],reference:['服装']}},[{...card,referenceAssetIds:['triptych']}],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
  const instructions=generationPrompt(s,recipe);
  assert(instructions.includes(`画面配方：\n${recipe}\n`));
  assert.doesNotMatch(instructions,/参考其构图、姿态、服装与场景/);
  assert.match(instructions,/不要把元素拆解板.*推定为统一的构图、姿态与场景/);
  assert.match(instructions,/保留人物卡：人物。严格取自第2张人物参考/);
  assert.match(instructions,/保留参考图：服装/);
  assert.deepEqual(selectReferences({mode:s.mode,sourceId:s.sourceId,identityIds:s.identity?.referenceIds}),['board','triptych']);
 }
});
test('template variables are inert text and required before submission',()=>{const t=DEFAULT_TEMPLATES.find(t=>t.id==='continue-scene')!;assert.throws(()=>renderTemplate(t,{}),/场景/);assert.match(renderTemplate(t,{场景:'${process.exit()}' as string}),/\$\{process.exit\(\)\}/);});
test('conflicting preserve and change requirements are rejected',()=>{assert.throws(()=>renderTemplate({...DEFAULT_TEMPLATES[2],change:['人物']},{}),/冲突/);});
test('continuation inherits historical identity instead of selected global person',()=>{
 const old=makeSnapshot({kind:'generate',sourceId:'sample',characterId:'c1',prompt:'原始配方'},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const parent:Creation={id:'parent',assetId:'result',jobId:'old',createdAt:1,snapshot:old,prompt:'原始配方',actualReferenceIds:[]};
 const s=makeSnapshot({kind:'generate',parentCreationId:'parent',characterId:'other',templateId:'continue-camera'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]);
 assert.equal(s.identity?.cardId,'c1');assert.equal(s.sourceId,'result');assert.equal(s.initialSourceId,'sample');
 assert.match(generationPrompt(s),/参考/);
});
test('quick action requires chosen character and reference mode requires sample',()=>{
 assert.throws(()=>makeSnapshot({kind:'quick',sourceId:'sample'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/人物/);
 assert.throws(()=>makeSnapshot({kind:'generate',mode:'reference',prompt:'hello'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/样片/);
});
test('shooting a series gives distinct planned prompts',()=>{assert.notEqual(seriesPrompt('主题',0,3),seriesPrompt('主题',1,3));});
test('deduplication distinguishes preserve requirements',()=>{const s=makeSnapshot({kind:'generate',mode:'prompt',prompt:'photo'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);assert.notEqual(jobFingerprint('generate',s),jobFingerprint('generate',{...s,preserve:['服装']}));});
test('custom reverse requirements and saved quick variables reach the actual prompt',()=>{
 const t={...DEFAULT_TEMPLATES[0],instruction:'重点分析{{重点}}',preserve:['银色耳环'],change:['机位'],variables:[{key:'重点',required:true,defaultValue:''}]};const p=structuredClone(DEFAULT_PREFS);p.quick.characterId=card.id;
 assert.throws(()=>makeSnapshot({kind:'quick',sourceId:'s'},[card],[t],p,[]),/重点/);p.quick.variables={重点:'服装'};const s=makeSnapshot({kind:'quick',sourceId:'s'},[card],[t],p,[]);
 assert.match(reversePrompt(s),/重点分析服装/);assert.match(reversePrompt(s),/银色耳环/);assert.match(reversePrompt(s),/允许变化：机位/);p.quick.variables.重点='光线';assert.equal(s.variables.重点,'服装');
});
test('copied series templates retain their batch behavior',()=>{const t={...DEFAULT_TEMPLATES[2],id:'custom-series'};const s=makeSnapshot({kind:'generate',sourceId:'s',templateId:t.id},[],[t],DEFAULT_PREFS,[]);assert.equal(s.batch,'series');});
test('final protocol prompt limits are checked before accepting a task',()=>{assert.throws(()=>makeSnapshot({kind:'generate',mode:'prompt',prompt:'字'.repeat(40000)},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/32768/);});

test('preserve sources and modifications reach both generation modes with precise image roles',()=>{
 for(const mode of ['prompt','reference'] as const){const s=makeSnapshot({kind:'generate',mode,sourceId:'sample',characterId:'c1',prompt:'样片有金色长卷发',preserveFrom:{identity:['发型'],reference:['服装']},modifications:'发色改成粉红色，添加黑框眼镜',modificationReferences:[{assetId:'glasses',instruction:'只使用这副黑框眼镜'}]} as any,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]) as any;
  assert.deepEqual(s.preserveFrom,{identity:['发型'],reference:['服装']});const text=generationPrompt(s);assert.match(text,/保留人物卡.*发型/);assert.match(text,/保留参考图.*服装/);assert.match(text,/已确认.*三视图/);assert.match(text,/发色改成粉红色，添加黑框眼镜/);assert.match(text,/只使用这副黑框眼镜/);assert.match(text,/修改要求优先/);assert.match(text,/发长.*刘海.*分缝/);
  assert.deepEqual(selectReferences({mode,sourceId:s.sourceId,identityIds:s.identity.referenceIds,modificationIds:s.modificationReferences.map((r:any)=>r.assetId)} as any),mode==='prompt'?['face','triptych','glasses']:['sample','face','triptych','glasses']);
 }
});
test('the same preservation attribute cannot come from two different images',()=>{assert.throws(()=>makeSnapshot({kind:'generate',sourceId:'sample',characterId:'c1',prompt:'photo',preserveFrom:{identity:['发型'],reference:['发型']}} as any,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/来源冲突/);});
test('identity preservation requires a character card and attachment purposes cannot be blank',()=>{
 assert.throws(()=>makeSnapshot({kind:'generate',mode:'prompt',prompt:'photo',preserveFrom:{identity:['发型'],reference:[]}} as any,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/人物卡/);
 assert.throws(()=>makeSnapshot({kind:'generate',mode:'prompt',prompt:'photo',modificationReferences:[{assetId:'g',instruction:' '}] } as any,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/用途/);
});
test('quick generation freezes saved source choices and modification attachments',()=>{
 const prefs:any=structuredClone(DEFAULT_PREFS);prefs.quick.characterId=card.id;prefs.quick.preserveFrom={identity:['发型'],reference:['姿势']};prefs.quick.modifications='粉红色头发';prefs.quick.modificationReferences=[{assetId:'shirt',instruction:'换成此衬衫'}];
 const s:any=makeSnapshot({kind:'quick',sourceId:'sample'},[card],DEFAULT_TEMPLATES,prefs,[]);prefs.quick.preserveFrom.identity=[];prefs.quick.modificationReferences[0].assetId='other';assert.deepEqual(s.preserveFrom.identity,['发型']);assert.equal(s.modificationReferences[0].assetId,'shirt');assert.match(generationPrompt(s,'新反推配方'),/粉红色头发/);assert.match(reversePrompt(s),/人物卡.*发型/);
});
test('continuation keeps prior appearance as context without replaying its old edit commands',()=>{
 const s:any=makeSnapshot({kind:'generate',sourceId:'sample',characterId:'c1',prompt:'photo',preserveFrom:{identity:['发型'],reference:['服装']},modifications:'添加眼镜',modificationReferences:[{assetId:'glasses',instruction:'眼镜款式'}]} as any,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 const parent:Creation={id:'parent',assetId:'result',jobId:'old',createdAt:1,snapshot:s,prompt:'photo',actualReferenceIds:[]};const prefs:any=structuredClone(DEFAULT_PREFS);prefs.quick.modifications='不应继承';
 const next:any=makeSnapshot({kind:'generate',parentCreationId:'parent',templateId:'continue-camera'},[],DEFAULT_TEMPLATES,prefs,[parent]);assert.equal(next.modifications,'');assert.deepEqual(next.modificationReferences,[]);assert.match(next.prompt,/添加眼镜/);assert(next.preserveFrom.identity.includes('发型'));
});
test('reference budget is checked before enqueueing without silently dropping images',()=>{assert.throws(()=>makeSnapshot({kind:'generate',sourceId:'sample',characterId:'c1',prompt:'photo',modificationReferences:Array.from({length:97},(_,i)=>({assetId:'edit'+i,instruction:'服装细节'+i}))} as any,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]),/最多.*99.*参考/);});
test('enabled other-reference groups freeze in order independently from modification attachments',()=>{
 const request={kind:'generate' as const,mode:'reference' as const,sourceId:'sample',prompt:'人像',
  inputs:{source:true,recipe:true,identity:false,decompose:false,white:false,otherReferences:[
   {name:'妆造',assetIds:['makeup','hair'],enabled:true},{name:'光影',assetIds:['hidden'],enabled:false},{name:'服装',assetIds:[],enabled:true}]},
  modificationReferences:[{assetId:'glasses',instruction:'更换镜框'}]};
 const snapshot=makeSnapshot(request,[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.deepEqual(snapshotReferences(snapshot),['sample','makeup','hair','glasses']);
 assert.match(generationPrompt(snapshot),/第2张图仅用于参考「妆造」/);
 assert.match(generationPrompt(snapshot),/第4张图是修改参考，用途：更换镜框/);
 const reverse=makeSnapshot({...request,kind:'reverse'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.equal(reverse.inputs?.otherReferences,undefined);
});
test('different modification requests and sources get different deduplication fingerprints',()=>{const s=makeSnapshot({kind:'generate',mode:'prompt',prompt:'photo'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);assert.notEqual(jobFingerprint('generate',s),jobFingerprint('generate',{...s,modifications:'粉红头发'} as any));assert.notEqual(jobFingerprint('generate',{...s,preserveFrom:{identity:['发型'],reference:[]}} as any),jobFingerprint('generate',{...s,preserveFrom:{identity:[],reference:['发型']}} as any));});
test('modify-this edits the current image without replaying the full recipe or old edits',()=>{
 const parent:Creation={id:'parent',assetId:'current-result',jobId:'old',createdAt:1,snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'旧配方：金色头发，左手举起',identity:identitySnapshot(card),sourceId:'sample',initialSourceId:'sample',variables:{},preserve:['人物'],modifications:'之前加的红色帽子',modificationReferences:[{assetId:'old-hat',instruction:'红色帽子'}]} as any,prompt:'旧配方：金色头发，左手举起',actualReferenceIds:[]};
 const s:any=makeSnapshot({kind:'generate',operation:'edit',parentCreationId:'parent',mode:'reference',prompt:'',modifications:'仅把发色改成粉红色'} as any,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]);assert.equal(s.operation,'edit');assert.equal(s.sourceId,'current-result');assert.equal(s.identity.cardId,card.id);assert.deepEqual(s.modificationReferences,[]);
 const text=generationPrompt(s);assert.match(text,/编辑底图/);assert.match(text,/仅把发色改成粉红色/);assert.match(text,/表情.*姿势.*手势/);assert.doesNotMatch(text,/旧配方：|金色头发|之前加的红色帽子/);
 assert.deepEqual(selectReferences({mode:s.mode,operation:s.operation,sourceId:s.sourceId,identityIds:s.identity.referenceIds,modificationIds:[]} as any),['current-result']);
});
test('prompt-only continuation after local edits retains the original scene recipe',()=>{const parent:Creation={id:'edited',assetId:'pink-result',jobId:'old',createdAt:1,prompt:'仅改粉红色头发',continuationPrompt:'海边，黑色西装，全身照片。已完成调整：头发改为粉红色。',snapshot:{mode:'reference',ratio:'3:4',count:1,batch:'variants',prompt:'',operation:'edit',identity:identitySnapshot(card),variables:{},preserve:[],modifications:'头发改为粉红色'},actualReferenceIds:[]};const s=makeSnapshot({kind:'generate',mode:'prompt',parentCreationId:'edited',templateId:'continue-camera'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]);assert.match(s.prompt,/海边，黑色西装，全身照片/);assert.match(generationPrompt(s),/头发改为粉红色/);});
test('explicit template preservation cannot silently switch a character attribute to the sample',()=>{const template={...DEFAULT_TEMPLATES[2],id:'hair',preserve:['发型'],preserveFrom:{identity:['发型'],reference:[]}};assert.throws(()=>makeSnapshot({kind:'generate',sourceId:'sample',templateId:'hair'},[],[template],DEFAULT_PREFS,[]),/人物卡/);});
test('new template changes take priority over completed outfit changes',()=>{const s=makeSnapshot({kind:'generate',sourceId:'sample',characterId:'c1',prompt:'海边',modifications:'换成蓝色衬衫',modificationReferences:[{assetId:'blue',instruction:'蓝色衬衫'}]},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);const parent:Creation={id:'p',assetId:'out',jobId:'j',createdAt:1,snapshot:s,prompt:'海边',actualReferenceIds:[]};const next=makeSnapshot({kind:'generate',parentCreationId:'p',templateId:'continue-outfit',variables:{穿搭:'红色连衣裙'}},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[parent]);assert.equal(next.modifications,'');assert.deepEqual(next.modificationReferences,[]);assert.match(next.prompt,/红色连衣裙/);assert.match(generationPrompt(next),/本次创作方案.*优先/);});
test('explicit template source fields are authoritative over stale legacy preservation',()=>{const t={...DEFAULT_TEMPLATES[2],preserve:['服装'],preserveFrom:{identity:['发型'],reference:[]},change:['服装']};assert.doesNotThrow(()=>renderTemplate(t,{}));assert.doesNotThrow(()=>makeSnapshot({kind:'generate',templateOverride:t,sourceId:'s',characterId:'c1'},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]));});
