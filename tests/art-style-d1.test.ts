import test,{after} from 'node:test';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import samples from '../src/shared/art-style/samples.json';
import {resolve} from '../src/shared/art-style/resolve';
import {keyFor,type Library,type Choice,type Context,type Target,type Entry,type Override} from '../src/shared/art-style/contract';
const lib=samples as Library;
const ref=(id:string,region='*'):Target=>({id,revision:'1',region});
const entry=(preset:string,bindings:Record<string,Target>,id=preset):Entry=>({id,preset,revision:1,bindings});
const choice=(primary:Entry,...auxiliaries:Entry[]):Choice=>({libraryVersion:lib.libraryVersion,primary,auxiliaries});
const observed=entry('AS01',{subject:ref('A')});
const silk=entry('AS07',{background:ref('B')});
function context():Context{return {draft:'d',shot:'01',instances:[
 {id:'A',revision:'1',kind:'person',characterRevision:'card1',label:'人物 A',leaves:{face:'面部',eyes:'眼部'}},
 {id:'B',revision:'1',kind:'background',label:'背景',leaves:{surface:'底面'}},
 {id:'X',revision:'1',kind:'object',label:'物件 X',leaves:{surface:'表面'}},
 {id:'F',revision:'1',kind:'frame',label:'边框',leaves:{border:'框边'}},
 {id:'P',revision:'1',kind:'page',label:'海报',leaves:{left:'左格',right:'右格'}}],
 locks:[{target:ref('B'),variable:'backgroundColor',value:'cyan-gray',revision:'palette.3'}],grants:[],
 references:[{id:'sample',revision:'1',role:'source',selected:true,allowed:true},{id:'technique',revision:'1',role:'style',selected:false,allowed:true}]};}
const set=(target:Target,variable:string,value:string):Override=>({target,variable,value,op:'set'});
function confirm(c:Choice,ctx:Context){return {...c,excluded:resolve(lib,c,ctx).exclusions.map(e=>e.token)};}
const evidence:{choice:Choice;context:Context;result:ReturnType<typeof resolve>}[]=[];
after(()=>{if(process.env.ART_STYLE_EVIDENCE)writeFileSync(process.env.ART_STYLE_EVIDENCE,JSON.stringify(evidence,null,2)+'\n');});
function replay(c:Choice,ctx:Context){
 const out=resolve(lib,c,ctx);
 assert.deepEqual(resolve(JSON.parse(JSON.stringify(lib)),JSON.parse(JSON.stringify(c)),JSON.parse(JSON.stringify(ctx))),out);
 if(process.env.ART_STYLE_EVIDENCE)evidence.push(structuredClone({choice:c,context:ctx,result:out}));
 return out;
}
test('T01 写实人物与背景丝印：锁色、排除、改密度、撤回扩区与重放',()=>{
 const ctx=context(),base=choice(observed,silk),before=JSON.stringify({ctx,base});
 const preview=resolve(lib,base,ctx);assert.equal(preview.full,'');assert.equal(preview.exclusions[0].reason,'锁定值冲突');
 const accepted=confirm(base,ctx),r=replay(accepted,ctx);assert.ok(r.applicable);
 for(const text of [r.full,r.short]){assert.match(text,/写实摄影/);assert.match(text,/背景：.*丝印/);assert.doesNotMatch(text,/暖红/);assert.match(text,/妆/);}
 assert.deepEqual(r.references.map(r=>r.id),['sample']);
 const alt={...accepted,manual:[set(ref('B'),'V25','fine')]};
 assert.match(replay(alt,ctx).short,/均匀细/);assert.doesNotMatch(replay(alt,ctx).full,/疏密/);assert.deepEqual(replay(accepted,ctx),r);
 const expanded={...alt,manual:[...alt.manual,set(ref('A'),'V25','fine')]};
 assert.equal(resolve(lib,expanded,ctx).applicable,false);
 assert.equal(JSON.stringify({ctx,base}),before);
});

const cut=entry('AS43',{background:ref('B')});
function both(result:ReturnType<typeof resolve>,match:RegExp,absent?:RegExp){
 assert.ok(result.applicable,result.errors.join('; '));
 for(const t of [result.full,result.short]){assert.match(t,match);if(absent)assert.doesNotMatch(t,absent);}
}
test('T02 观察式摄影可逐属性借用与移除背景剪纸',()=>{
 const ctx=context(),primary=choice(observed);
 both(replay(choice(observed,{...cut,borrow:['V20']}),ctx),/背景：.*裁片/,/硬边/);
 both(replay(primary,ctx),/写实摄影/,/纸片|裁片|网点/);
});
test('T03 装饰框的母题不能越界到人物妆服',()=>{
 const ctx=context(),frame=entry('AS13',{rim:ref('F')});
 const c=choice(frame,entry('AS13',{rim:ref('A')},'figure'));
 const a=replay(c,ctx);assert.equal(a.full,'');assert.equal(a.exclusions.length,2);
 const r=replay(confirm(c,ctx),ctx);both(r,/边框：.*曲线/);assert.doesNotMatch(r.full,/人物 A的.*曲线/);
});
test('T04 透明水彩按物件换边；失去绑定阻止输出',()=>{
 const ctx=context(),c=choice(entry('AS19',{object:ref('X')}));
 both(replay(c,ctx),/物件 X：.*透明水彩/);
 both(replay({...c,manual:[set(ref('X'),'V13','dry')]},ctx),/干边|干笔/,/渗散|水痕/);
 ctx.instances=ctx.instances.filter(i=>i.id!=='X');assert.equal(replay(c,ctx).applicable,false);
});
test('T05 保留原摄影色板，背景刀纹独立改粗细，重复应用替换同一块',()=>{
 const ctx=context(),c=choice(observed,entry('AS25',{background:ref('B')}));
 const r=replay(confirm(c,ctx),ctx);both(r,/背景：.*粗.*刀痕/,/黑白二阶/);
 const fine=replay({...confirm(c,ctx),shot:[set(ref('B'),'V25','thin')]},ctx);both(fine,/背景：.*细.*刀痕/,/粗刀|粗宽|黑白二阶/);
 const draft={handwritten:'原始文案',color:ctx.locks[0].value,style:r.full};
 const apply=(value:typeof draft)=>({...value,style:fine.full});
 assert.deepEqual(apply(apply(draft)),apply(draft));assert.equal(apply(draft).color,'cyan-gray');
});
test('T06 人物石墨转译的授权精确到逐镜、对象、叶区、变量和值',()=>{
 const ctx=context(),face=ref('A','face'),c=choice(entry('AS31',{person:face}));
 assert.equal(replay(c,ctx).applicable,false);
 ctx.grants=[{id:'g1',characterRevision:'card1',draft:ctx.draft,shot:ctx.shot,target:face,variable:'V23',value:'graphite'}];
 both(replay(c,ctx),/人物 A的面部：.*石墨排线/);
 assert.equal(replay(c,{...ctx,shot:'02'}).applicable,false);
 const all=choice(entry('AS31',{person:ref('A')}));assert.equal(replay(all,ctx).applicable,false);
 ctx.instances.push({...ctx.instances[0],id:'other',label:'人物 B'});
 assert.equal(replay(choice(entry('AS31',{person:ref('other','face')})),ctx).applicable,false);
 assert.equal(replay(c,{...ctx,grants:[]}).applicable,false);
});
test('T07 网格无字与指定文案切换，移格后只在新格输出获准文案',()=>{
 const ctx=context();
 const layout=(region:string)=>entry('AS37',{page:ref('P'),copy:ref('P',region)});
 both(replay(choice(layout('left')),ctx),/无字/,/春/);
 const caption=(r:string):Choice=>choice({...layout(r),selections:[{slot:'copy',variable:'V27',value:'fixed'}]});
 assert.equal(replay(caption('left'),ctx).applicable,false);
 ctx.copy='春';
 both(replay(caption('left'),ctx),/海报的左格：[^。；]*「春」/);
 both(replay(caption('right'),ctx),/海报的右格：[^。；]*「春」/,/左格：[^。；]*「春」/);
});
test('T08 同一背景两层剪纸；冲突由用户选毛边，辅项排列不决定胜者',()=>{
 const ctx=context(),edge={...cut,id:'tornLayer',borrow:['V13'],selections:[{slot:'background',variable:'V13',value:'torn'}]};
 const c=choice(observed,cut,edge),key=keyFor('B','surface','V13');
 const unresolved=replay(c,ctx);assert.match(unresolved.errors.join(','),/明确属性来源/);assert.equal(unresolved.short,'');
 const chosen={...c,winners:{[key]:edge.id}},r=replay(chosen,ctx);
 both(r,/背景：.*毛边/,/硬边/);both(r,/两层/);both(r,/写实摄影/);
 assert.deepEqual(replay({...chosen,auxiliaries:[edge,cut]},ctx),r);
 assert.equal(replay({...chosen,auxiliaries:[cut]},ctx).applicable,false);
});
test('D1 数据边界、修订失效、覆盖层级、参考许可与主辅数量',()=>{
 const ctx=context(),c=choice(cut);
 const mod=ref('B'),layers={...c,series:[set(mod,'V13','wet')],shot:[set(mod,'V13','dry')],manual:[set(mod,'V13','torn')]};
 both(replay(layers,ctx),/毛边/,/湿边|干边/);
 both(replay({...layers,manual:[{target:mod,variable:'V13',op:'inherit'}]},ctx),/干边|干笔/);
 both(replay({...layers,manual:[{target:mod,variable:'V13',op:'omit'}]},ctx),/两层/,/干边|毛边|干笔/);
 assert.equal(replay({...c,primary:{...cut,revision:5}},ctx).applicable,false);
 assert.equal(replay(c,{...ctx,references:[{...ctx.references[0],allowed:false}]}).references.length,0);
 assert.equal(replay(c,{...ctx,locks:[{...ctx.locks[0],target:{...mod,revision:'old'}}]}).applicable,false);
 assert.throws(()=>resolve(lib,choice(observed,cut,silk,{...cut,id:'fourth'}),ctx));
 assert.throws(()=>resolve({...lib,variables:[...lib.variables,{...lib.variables[0],id:'identity'}]},c,ctx));
});
