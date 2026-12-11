import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readAssetRelations} from '../src/background/asset-relations';
import {DraftStore,historicalVisualJob} from '../src/background/draft';
import {Store} from '../src/background/store';
import {startStructureAnalysis} from '../src/background/structure-analysis';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {reversePrompt,snapshotReferences} from '../src/shared/domain';
import {mergeStructurePrompt} from '../src/shared/structure-analysis';
import type {Asset,Job,Snapshot,Template} from '../src/shared/types';
import {applyReverseResult,parseVisualResult} from '../src/shared/visual-analysis';

const base=DEFAULT_TEMPLATES.find(row=>row.kind==='reverse')!;
const recipe:Template={...base,id:'saved-viko',name:'VIKO版本',version:4,updatedAt:18,instruction:'VIKO 本机分析正文',
 variables:[],preserve:[],change:[]};
const png=new Blob(['fixture'],{type:'image/png'});
const asset:Asset={id:'source',kind:'source',name:'原图',mime:png.type,width:1,height:1,size:png.size,
 createdAt:1,favorite:false,tags:[],collection:'',blob:png,thumb:png};
const request={sourceId:asset.id,recipeId:recipe.id,version:recipe.version};
const parsed=JSON.stringify({prompt:'窗前半身像',sections:[{label:'构图',value:'人物位于画面左侧'}]});
function resultJob(snapshot:Snapshot,id='analysis'):Job{
 return {id,groupId:id,kind:'reverse',snapshot,status:'queued',stage:'等待',index:0,createdAt:3,updatedAt:4,resultIds:[]};
}

test('structure output freezes the exact saved VIKO revision and the single selected source',async context=>{
 const db=new Store(crypto.randomUUID());context.after(()=>db.close());
 await db.saveAsset(asset);
 await db.put('templates',recipe);
 const prefs=structuredClone(DEFAULT_PREFS);
 prefs.quick.reverseTemplateId=base.id;
 const receipt=await startStructureAnalysis(db,{async create(req,snapshot,guards){
  assert.equal(req.reverseTemplateId,recipe.id);
  assert.ok(snapshot);
  assert.equal(snapshot.structureAnalysis,true);
  assert.equal(snapshot.reverseModel,'gemini-4-neon');
  assert.equal(snapshot.reverseTemplate?.version,4);
  assert.deepEqual(snapshotReferences(snapshot),[asset.id]);
  assert.match(reversePrompt(snapshot),/VIKO 本机分析正文/);
  assert.match(reversePrompt(snapshot),/sections/);
  const job=resultJob(snapshot);
  assert.throws(()=>applyReverseResult(job,'普通文本'),/结构化反推缺少/);
  applyReverseResult(job,parsed);
  job.status='done';
  await db.write([...guards??[],{table:'jobs',value:job}]);
  return [job];
 }},prefs,{...request,textModel:'gemini-4-neon'});
 assert.equal(receipt.id,'analysis');
 assert.equal(prefs.quick.reverseTemplateId,base.id);
 const [relation]=await readAssetRelations(db,asset.id);
 assert.deepEqual(relation.related,{id:receipt.id,kind:'structureAnalysis',title:'画面结构分析',sourceId:asset.id});
 assert.match(relation.detail??'',/VIKO版本 · v4/);
 assert.deepEqual((await db.get('jobs',receipt.id))?.analysis?.sections,[{label:'构图',value:'人物位于画面左侧'}]);
});

test('missing, duplicate and stale VIKO recipes and a recycled source cannot queue output',async context=>{
 const db=new Store(crypto.randomUUID());context.after(()=>db.close());
 const jobs={create:async()=>{throw Error('unexpected dispatch');}};
 await db.saveAsset(asset);
 await assert.rejects(startStructureAnalysis(db,jobs,DEFAULT_PREFS,request),/暂未找到/);
 await db.put('templates',recipe);
 await assert.rejects(startStructureAnalysis(db,jobs,DEFAULT_PREFS,{...request,version:3}),/配方已更新/);
 await db.put('templates',{...recipe,id:'duplicate'});
 await assert.rejects(startStructureAnalysis(db,jobs,DEFAULT_PREFS,request),/多份同名/);
 await db.remove('templates','duplicate');
 await db.mutate('assets',asset.id,row=>({...row!,deletedAt:10}));
 await assert.rejects(startStructureAnalysis(db,jobs,DEFAULT_PREFS,request),/图片已不可用/);
 assert.deepEqual(await db.all('jobs'),[]);
});

test('structure relation is exact to the source and requires a completed structured result',async context=>{
 const db=new Store(crypto.randomUUID());context.after(()=>db.close());
 await db.saveAsset(asset);
 const other={...asset,id:'other'};
 await db.saveAsset(other);
 await db.put('templates',recipe);
 await startStructureAnalysis(db,{async create(_req,snapshot){
  assert.ok(snapshot);
  const finished=resultJob(snapshot,'finished'),pending=resultJob(snapshot,'pending');
  const foreign=resultJob({...snapshot,sourceId:other.id},'foreign');
  for(const job of [finished,foreign]){applyReverseResult(job,parsed);job.status='done';}
  for(const job of [finished,pending,foreign])await db.put('jobs',job);
  return [finished];
 }},DEFAULT_PREFS,request);
 assert.deepEqual((await readAssetRelations(db,asset.id)).map(row=>row.related.id),['finished']);
 assert.deepEqual((await readAssetRelations(db,other.id)).map(row=>row.related.id),['foreign']);
});

test('parses 12-item structured result, legacy VIKO variantPrompt, missing items, and same-name different-content sections',async context=>{
 // 1. New 12-item format + variant
 const twelveSections=[
  {label:'图像类型',value:'商业写实人像摄影'},
  {label:'构图与画幅',value:'3:4 竖幅中景坐姿构图'},
  {label:'可见人物与造型',value:'年轻东亚女性，侧坐于白色雕花椅'},
  {label:'身形与轮廓',value:'纤细修长，双腿交叠斜伸'},
  {label:'动作与视线',value:'右手上扬轻展，左手自然垂落，微抬下巴斜视镜头'},
  {label:'微表情与五官可见性',value:'清冷平视，唇微闭，五官清晰完整'},
  {label:'发型妆容与配饰',value:'黑色长直发垂落，白蓝金花朵头饰与耳坠'},
  {label:'服装结构与贴合',value:'改良黑金刺绣高开衩旗袍礼服，配白色过膝袜与黑金腿环'},
  {label:'服装材质',value:'哑光提花织锦、金线刺绣、半透明蕾丝与微光丝袜'},
  {label:'场景与道具',value:'极简纯白影棚、白色雕花木椅、巨型金色月牙雕塑'},
  {label:'光线与色彩',value:'大面积棚拍柔光，黑、白、金三色高雅对比'},
  {label:'表面质感与清晰度',value:'细腻皮肤纹理，主体锐利，发丝与刺绣边缘清晰'},
 ];
 const newPayload=JSON.stringify({
  prompt:'画幅比例：3:4。棚拍商业人像，黑金改良旗袍坐姿。',
  sections:twelveSections,
  variant:'画幅比例：3:4。保持黑金改良旗袍与纯白影棚柔光，改为站姿轻扶金色月牙。',
 });
 const parsedNew=parseVisualResult(newPayload)!;
 assert.equal(parsedNew.analysis.sections.length,12);
 assert.equal(parsedNew.analysis.variant,'画幅比例：3:4。保持黑金改良旗袍与纯白影棚柔光，改为站姿轻扶金色月牙。');

 // 2. Legacy VIKO format with imageType + breakdown + variantPrompt + missing items + duplicate labels with different values
 const legacyViko=JSON.stringify({
  imageType:{key:'photographic_portrait',label:'写实棚拍人像',reason:'自然皮肤肌理与棚拍柔光'},
  breakdown:[
   {key:'composition_space',label:'构图与画幅',value:'3:4 竖幅全身坐姿'},
   {key:'clothing_fit',label:'服装结构与贴合',value:'高开衩黑金旗袍'},
   {key:'clothing_fit',label:'服装结构与贴合',value:'白色过膝袜配黑金刺绣腿环'},
  ],
  prompt:'画幅比例：3:4。写实棚拍黑金旗袍人像。',
  variantPrompt:'画幅比例：3:4。同风格回眸半身变体。',
 });
 const parsedLegacy=parseVisualResult(legacyViko)!;
 assert.equal(parsedLegacy.prompt,'画幅比例：3:4。写实棚拍黑金旗袍人像。');
 assert.equal(parsedLegacy.analysis.variant,'画幅比例：3:4。同风格回眸半身变体。');
 assert.equal(parsedLegacy.analysis.sections.length,4); // 1 imageType + 3 breakdown (including missing items as-is & duplicate label)
 assert.equal(parsedLegacy.analysis.sections[0].label,'图像类型');
 assert.equal(parsedLegacy.analysis.sections[2].label,'服装结构与贴合');
 assert.equal(parsedLegacy.analysis.sections[3].label,'服装结构与贴合');
 assert.notEqual(parsedLegacy.analysis.sections[2].value,parsedLegacy.analysis.sections[3].value);

 // 3. Read-only legacy projection in Store without mutating archived DB record (zero model calls)
 const db=new Store(crypto.randomUUID());context.after(()=>db.close());
 const archived={id:'legacy-viko-job',snapshot:{sourceId:asset.id},reversePrompt:legacyViko} as Job;
 await db.put('jobs',archived);
 const projected=historicalVisualJob((await db.get('jobs','legacy-viko-job'))!);
 assert.equal(projected.analysis?.variant,'画幅比例：3:4。同风格回眸半身变体。');
 assert.equal(projected.analysis?.sections.length,4);
 assert.deepEqual(await db.get('jobs','legacy-viko-job'),archived);
});

test('mergeStructurePrompt deduplicates even when not at end of draft, and DraftStore rejects cross-window CAS conflict',async context=>{
 const snippet='画幅比例：3:4。棚拍商业人像，黑金改良旗袍坐姿。';
 // First apply onto existing prompt preserves existing text
 const first=mergeStructurePrompt('原有开头描述',snippet);
 assert.equal(first.duplicate,false);
 assert.equal(first.merged,`原有开头描述\n\n${snippet}`);

 // User adds more text after it; re-applying same structure result must detect duplicate even when not at end
 const withTail=`${first.merged}\n\n后续追加的镜头说明`;
 const second=mergeStructurePrompt(withTail,snippet);
 assert.equal(second.duplicate,true);
 assert.equal(second.merged,withTail);

 // Multi-paragraph contiguous block sequence dedup & non-false-positive substring check
 const multiIncoming='段甲：3:4 棚拍柔光\n\n段乙：黑金改良旗袍坐姿';
 const multiDraft=`旧开头\n\n${multiIncoming}\n\n后记`;
 const multiDup=mergeStructurePrompt(multiDraft,multiIncoming);
 assert.equal(multiDup.duplicate,true);
 assert.equal(multiDup.merged,multiDraft);
 const subOnly=mergeStructurePrompt('原有段落包含棚拍柔光字样','棚拍柔光');
 assert.equal(subOnly.duplicate,false);

 // DraftStore CAS conflict detection
 const backing:Record<string,unknown>={draft:{prompt:'原有开头描述'}};
 const drafts=new DraftStore({
  async get(key){return {[key]:backing[key]};},
  async set(patch){Object.assign(backing,patch);},
 });
 const initial=backing.draft as {prompt:string};
 const savedA=await drafts.save({...initial,prompt:'窗口 A 修改后的正文',promptEdited:true},initial);
 assert.equal(savedA.saved,true);
 // Stale window B tries to apply using old expectedDraft -> must fail CAS without overwriting A
 const conflictB=await drafts.save({...initial,prompt:snippet,promptEdited:true},initial);
 assert.equal(conflictB.saved,false);
 assert.equal((backing.draft as {prompt?:string}).prompt,'窗口 A 修改后的正文');
});

test('structure snippet collection deduplicates identical items while keeping same-name different-content snippets',()=>{
 // Mirrors background structure.collect reducer contract
 type Note={label:string;value:string};
 const collect=(notes:Note[],label:string,value:string,enabled:boolean):Note[]=>{
  const others=notes.filter(item=>item.label!==label||item.value!==value);
  return enabled?[...others,{label,value}]:others;
 };
 let notes:Note[]=[];
 // Collect whole item
 notes=collect(notes,'光线与色彩','大面积棚拍柔光，黑、白、金三色高雅对比',true);
 // Duplicate whole item -> count remains 1
 notes=collect(notes,'光线与色彩','大面积棚拍柔光，黑、白、金三色高雅对比',true);
 assert.equal(notes.length,1);
 // Collect selected text snippet under same label -> both preserved
 notes=collect(notes,'光线与色彩','黑、白、金三色高雅对比',true);
 assert.equal(notes.length,2);
 // Remove only the snippet -> whole item remains
 notes=collect(notes,'光线与色彩','黑、白、金三色高雅对比',false);
 assert.equal(notes.length,1);
 assert.equal(notes[0].value,'大面积棚拍柔光，黑、白、金三色高雅对比');
});
