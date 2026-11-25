/** Offline content handoff check. Read the exact research commit from this Git object database. */
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {owners,validateLibrary,type Library,type Variable,type Kind,type Context,type Entry,type Target} from '../src/shared/art-style/contract';
import {resolve} from '../src/shared/art-style/resolve';

const research='2f6668553ed90f3599fa7e32ce0333801a3739cb';
const directory='collaboration/specifications/s03-art-direction/d1-content/';
const read=(name:string)=>JSON.parse(execFileSync('git',['show',research+':'+directory+name+'.json'],{encoding:'utf8'}));
const data=read('art-style-library-d1'),fixtures=read('replay-fixtures-d1');
assert.equal(data.baseline.commit,'647074df7ad59f1e47136a9b0687ad5beed92222');
assert.equal(data.libraryVersion,fixtures.libraryVersion);
const kinds:Record<string,Kind[]>={person:['person'],personRegion:['person'],background:['background'],object:['object'],region:['frame','object','background'],layout:['frame','page'],cell:['page']};
const variables=new Map<string,Variable>();
for(const o of data.options){
 if(!o.emitPrompt){assert.notEqual(o.typedMeaning.owner,'ArtStyle');continue;}
 assert.equal(owners[o.variableId],'style');assert.equal(o.typedMeaning.owner,'ArtStyle');
 const allowed:Kind[]=[...new Set<Kind>(o.typedMeaning.targetTypes.flatMap((s:string)=>{assert.ok(kinds[s],s);return kinds[s];}))];
 const v=variables.get(o.variableId)??{id:o.variableId,name:data.variables.find((v:{variableId:string})=>v.variableId===o.variableId).name,kinds:[],options:[]};
 v.kinds=[...new Set([...v.kinds,...allowed])];v.options.push({id:o.id,full:o.full,short:o.short,observable:o.visibleCriterion,kinds:allowed});variables.set(v.id,v);
}
type ResearchPreset={presetId:string;revision:string;name:string;selections:{optionId:string;targetSelector:string}[]};
const library:Library={schema:1,libraryVersion:data.libraryVersion,variables:[...variables.values()],presets:data.presets.map((p:ResearchPreset)=>({
 id:p.presetId,name:p.name,revision:p.revision,picks:p.selections.map(s=>({slot:s.targetSelector,variable:s.optionId.split('.')[0],value:s.optionId}))
}))};
validateLibrary(library);
const bind=(id:string,region='*'):Target=>({id,revision:'r1',region});
// All aliases below are bindings of this synthetic scene, supplied by a host.
const bindings:Record<string,Target>={'scene-bound-targets':bind('X'),'existing-person':bind('A'),'background-surface':bind('B'),border:bind('F'),
 'object-surface':bind('X'),'object-wash-edge':bind('X','edge'),'print-surface':bind('B'),'approved-person-leaf':bind('A','cheek'),
 'poster-layout':bind('P'),'internal-seam':bind('B','seam'),'outer-edge':bind('B','edge')};
const ctx:Context={draft:'fixture',shot:'K1',grants:[],locks:[],references:[],layers:{B:{upper:'裁片甲',lower:'摄影片乙'}},instances:[
 {id:'A',kind:'person',label:'人物 A',leaves:{cheek:'面颊'}},{id:'X',kind:'object',label:'物件 X',leaves:{edge:'边缘',surface:'表面'}},
 {id:'B',kind:'background',label:'背景 B',leaves:{seam:'接缝',edge:'外缘'}},{id:'F',kind:'frame',label:'边框',leaves:{edge:'边缘'}},
 {id:'P',kind:'page',label:'版面',leaves:{grid:'文字格'}}].map(i=>({...i,revision:'r1'})) as Context['instances']};
const checks=[];
for(const p of library.presets){
 const primary:Entry={id:'primary',preset:p.id,revision:p.revision,bindings},choice={primary,auxiliaries:[],libraryVersion:library.libraryVersion};
 const before=resolve(library,choice,ctx);
 // The host explicitly issues grants only for this separate synthetic run.
 const grants=p.picks.filter(s=>s.slot==='approved-person-leaf').map(s=>({id:s.value,draft:ctx.draft,shot:ctx.shot,target:bindings[s.slot],variable:s.variable,value:s.value}));
 if(grants.length){assert.equal(before.applicable,false);assert.equal(before.full,'');}
 const after=resolve(library,choice,{...ctx,grants});assert.ok(after.applicable,JSON.stringify(after.errors));
 assert.doesNotMatch(after.full+after.short,/\{\w+\}/);assert.equal(after.rows.some(r=>r.excluded),false);
 for(const pick of p.picks)assert.ok(after.rows.some(r=>r.value===pick.value&&r.source==='primary'),pick.value);
 checks.push({preset:p.id,revision:p.revision,full:after.full,short:after.short,requiredGrants:grants.length,properties:after.rows.map(r=>r.key)});
}
assert.equal(checks.length,8);
const out={research,version:library.libraryVersion,facets:data.facets.length,variables:data.variables.length,options:data.options.length,checks};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');
console.log(out.version,checks.length,'presets rendered in full and short modes');
