import {selectCandidate} from './arbitrate';
import {keyFor,owners,validateLibrary,type Choice,type Context,type Library,type Instance,type Target,type Entry,type Grant,type Variable} from './contract';

type Candidate={entry:string;preset:string;revision:number|string;value:string};
type Row={key:string;subject:Instance;leaf:string;variable:Variable;candidates:Candidate[];value?:string;source?:string};
export function resolve(lib:Library,choice:Choice,ctx:Context){
 validateLibrary(lib);
 if(choice.libraryVersion!==lib.libraryVersion)throw Error('参数库修订已变化');
 const entries=[choice.primary,...choice.auxiliaries];
 if(entries.length>3||entries.some(e=>!e.id)||new Set(entries.map(e=>e.id)).size!==entries.length)throw Error('需要一个主风格，最多两个独立辅条目');
 const byId=new Map(ctx.instances.map(i=>[i.id,i]));
 if(byId.size!==ctx.instances.length||ctx.instances.some(i=>!i.id||!i.revision||!Object.keys(i.leaves).length||Object.hasOwn(i.leaves,'*')))throw Error('对象或叶区无效');
 const rows=new Map<string,Row>(),errors=new Set<string>(),excluded=new Map<string,string>();
 for(const lock of ctx.locks){
  const obj=byId.get(lock.target.id);
  if(!obj||obj.revision!==lock.target.revision||!lock.revision||
   (lock.target.region!=='*'&&!Object.hasOwn(obj.leaves,lock.target.region)))errors.add('锁定对象须核对 · '+lock.target.id);
 }
 const accepted=new Set(choice.excluded??[]);
 function visit(ref:Target|undefined,variable:string,fn:(row:Row)=>void){
  const subject=ref&&byId.get(ref.id),v=lib.variables.find(v=>v.id===variable);
  if(!ref||!subject||ref.revision!==subject.revision||!v||!v.kinds.includes(subject.kind)){errors.add('待重新绑定 · '+(ref?.id??'缺少对象')+' / '+variable);return;}
  const leaves=ref.region==='*'?Object.keys(subject.leaves):[ref.region];
  for(const leaf of leaves){
   if(!Object.hasOwn(subject.leaves,leaf)){errors.add('未知叶区 · '+leaf);continue;}
   const key=keyFor(subject.id,leaf,variable);
   const row=rows.get(key)??{key,subject,leaf,variable:v,candidates:[]};rows.set(key,row);fn(row);
  }
 }
 function add(entry:Entry){
  const preset=lib.presets.find(p=>p.id===entry.preset&&p.revision===entry.revision);
  if(!preset){errors.add('预设修订不可用 · '+entry.id);return;}
  if(entry.borrow?.some(v=>!preset.picks.some(p=>p.variable===v)))errors.add('未知借用属性 · '+entry.id);
  const changes=new Map<string,string>();
  for(const selected of entry.selections??[]){
   const {slot,variable,value}=selected,key=JSON.stringify([slot,variable]);
   if(changes.has(key)||!preset.picks.some(p=>p.slot===slot&&p.variable===variable)||
    !lib.variables.find(v=>v.id===variable)?.options.some(o=>o.id===value)){
    errors.add('条目参数无效 · '+entry.id);continue;
   }
   changes.set(key,value);
  }
  for(const p of preset.picks){
   if(entry.borrow&&!entry.borrow.includes(p.variable))continue;
   const value=changes.get(JSON.stringify([p.slot,p.variable]))??p.value;
   visit(entry.bindings[p.slot],p.variable,row=>{
    if(row.candidates.some(candidate=>candidate.entry===entry.id&&candidate.value!==value))errors.add('条目区域重叠 · '+row.key);
    row.candidates.push({entry:entry.id,preset:preset.id,revision:preset.revision,value});
   });
  }
 }
 entries.forEach(add);
 for(const row of rows.values()){
  row.candidates.sort((a,b)=>a.entry.localeCompare(b.entry));
  const requested=choice.winners?.[row.key];
  const winner=selectCandidate(row.candidates,requested);
  if(!winner){errors.add('需要明确属性来源 · '+row.key);continue;}
  row.value=winner.value;row.source=requested??row.candidates.map(c=>c.entry).join('+');
 }
 for(const key of Object.keys(choice.winners??{}))if(!rows.has(key))errors.add('来源已移除 · '+key);
 for(const layer of ['series','shot','manual'] as const){
  const seen=new Set<string>();
  for(const change of choice[layer]??[])visit(change.target,change.variable,row=>{
   if(seen.has(row.key))errors.add('同层重复覆盖 · '+row.key);seen.add(row.key);
   if(change.op==='inherit')return;
   if(change.op==='omit'&&!row.variable.required){row.value=undefined;row.source=layer+':omit';return;}
   if(change.op!=='set'||!row.variable.options.some(o=>o.id===change.value)){errors.add('无效覆盖 · '+row.key);return;}
   row.value=change.value;row.source=layer;
  });
 }
 const ordered=[...rows.values()].sort((a,b)=>a.key.localeCompare(b.key));
 const full:string[]=[],short:string[]=[];
 function permits(g:Grant,r:Row){return !!r.subject.characterRevision&&g.characterRevision===r.subject.characterRevision&&g.draft===ctx.draft&&g.shot===ctx.shot&&g.target.id===r.subject.id&&g.target.revision===r.subject.revision&&
  (g.target.region==='*'||g.target.region===r.leaf)&&g.variable===r.variable.id&&g.value===r.value;}
 for(const r of ordered){
  if(!r.value)continue;
  const v=r.variable.id,locks=ctx.locks.filter(l=>l.variable===v&&l.target.id===r.subject.id&&l.target.revision===r.subject.revision&&(l.target.region==='*'||l.target.region===r.leaf));
  const person=r.subject.kind==='person';
  const o=r.variable.options.find(o=>o.id===r.value)!;
  const existing=v==='V07'&&r.value==='observed'||['V04.photography','V07.observed-form','V14.continuous-contour','V20.source-occlusion'].includes(r.value)&&r.value.startsWith(v+'.');
  const blocked=o.kinds&&!o.kinds.includes(r.subject.kind)?'参数不适用于对象':locks.some(l=>l.value!==r.value)?'锁定值冲突':owners[v]!=='style'?'其他模块所有':
   person&&!existing&&!ctx.grants.some(g=>permits(g,r))?'人物转译待授权':'';
  if(blocked){excluded.set(r.key,blocked);continue;}
  const scope=r.subject.label+(Object.keys(r.subject.leaves).length>1?'的'+r.subject.leaves[r.leaf]:'');
  const layers=ctx.layers?.[r.subject.id];
  const tokens:Record<string,string|undefined>={target:scope,copy:ctx.copy,approvedText:ctx.copy,upperLayer:layers?.upper,lowerLayer:layers?.lower};
  const missing=[...((o.full+' '+o.short).matchAll(/\{(\w+)\}/g))].find(m=>!Object.hasOwn(tokens,m[1])||!tokens[m[1]]?.trim());
  if(missing){excluded.set(r.key,['copy','approvedText'].includes(missing[1])?'文案待批准':'图层或词条待绑定');continue;}
  function render(s:string,prefix:string){return (s.includes('{target}')?'':prefix+scope+'：')+s.replace(/\{(\w+)\}/g,(_,key:string)=>tokens[key]!);}
  full.push(render(o.full,'仅在'));short.push(render(o.short,''));

 }
 // Consent to exclude is keyed to the exact proposal, target revision, and reason.
 const exclusions=[...excluded].map(([key,reason])=>{
  const row=rows.get(key)!;const token=JSON.stringify([ctx.draft,ctx.shot,key,row.subject.revision,row.value,reason]);
  if(!accepted.has(token))errors.add('待确认排除 · '+key);
  return {key,reason,token};
 });
 if(!full.length)errors.add('没有可应用的风格属性');
 const protectedPeople=ctx.instances.filter(p=>p.kind==='person').map(p=>p.label).join('、');
 if(protectedPeople){
  full.unshift(protectedPeople+'保留身份、面部结构、已指定妆造与服装；仅已授权区域可改变表现技法');
  short.unshift(protectedPeople+'保留脸与原妆服');
 }
 const references=ctx.references.filter(r=>r.selected);
 if(references.some(r=>!r.allowed))errors.add('已选参考缺少许可');
 const blocked=errors.size>0;
 return {applicable:!blocked,errors:[...errors].sort(),exclusions,rows:ordered.map(r=>({key:r.key,candidates:r.candidates,value:r.value,source:r.source,excluded:excluded.has(r.key)})),
  full:blocked?'':full.join('。')+'。',short:blocked?'':short.join('；')+'。',references:blocked?[]:references.map(({id,revision,role})=>({id,revision,role}))};
}
