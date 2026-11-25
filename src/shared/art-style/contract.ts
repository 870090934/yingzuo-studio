/** D1 offline boundary. The catalog is reviewed content; context comes from the host, never a preset. */
export type Kind='person'|'background'|'object'|'frame'|'page';
export type Option={id:string; full:string; short:string; observable:string; kinds?:Kind[]};
export type Variable={id:string; name:string; kinds:Kind[]; required?:boolean; options:Option[]};
export type PickValue={slot:string; variable:string; value:string};
export type Preset={id:string; name:string; revision:number|string; picks:PickValue[]};
export type Library={schema:number; libraryVersion:string; variables:Variable[]; presets:Preset[]};
export type Target={id:string; revision:string; region:string};
export type Instance={id:string; revision:string; kind:Kind; characterRevision?:string; label:string; leaves:Record<string,string>};
export type Entry={id:string; preset:string; revision:number|string; bindings:Record<string,Target>; borrow?:string[]; selections?:PickValue[]};
export type Override={target:Target; variable:string} & ({op:'inherit'|'omit'}|{op:'set';value:string});
export type Choice={libraryVersion:string; primary:Entry; auxiliaries:Entry[]; winners?:Record<string,string>;
 series?:Override[]; shot?:Override[]; manual?:Override[]; excluded?:string[]};
export type Lock={target:Target; variable:string; value:string; revision:string};
export type Grant={id:string;characterRevision:string;draft:string;shot:string;target:Target;variable:string;value:string};
export type Context={draft:string;shot:string;instances:Instance[];locks:Lock[];grants:Grant[];copy?:string; layers?:Record<string,{upper:string;lower:string}>;
 references:{id:string;revision:string;role:'source'|'identity'|'style';selected:boolean;allowed:boolean}[]};
export const keyFor=(id:string,leaf:string,variable:string)=>JSON.stringify([id,leaf,variable]);

// Only these V2 properties are renderable in D1. Authority is not a field a content author can override.
export const owners:Record<string,'style'|'color'>={
 V05:'style',V06:'style',V14:'style',V15:'style',V16:'style',V18:'style',V04:'style',V07:'style',V12:'style',V13:'style',V17:'style',V19:'style',V20:'style',V23:'style',
 V24:'style',V25:'style',V26:'style',V27:'style',V29:'style',backgroundColor:'color'
};
const kinds:Kind[]=['person','background','object','frame','page'];
function unique(ids:string[],where:string){
 if(!ids.length||ids.some(id=>!/^\w[\w.-]*$/.test(id))||new Set(ids).size!==ids.length)throw Error('无效或重复 ID · '+where);
}
export function validateLibrary(lib:Library){
 if(lib.schema!==1||!lib.libraryVersion)throw Error('参数库版本无效');
 unique(lib.variables.map(v=>v.id),'变量');unique(lib.presets.map(p=>p.id),'预设');
 for(const v of lib.variables){
  if(!Object.hasOwn(owners,v.id)||!v.name||!v.kinds.length||v.kinds.some(k=>!kinds.includes(k)))throw Error('未注册的变量或对象 · '+v.id);
  unique(v.options.map(o=>o.id),v.id);
  for(const o of v.options)if(![o.full,o.short,o.observable].every(s=>typeof s==='string'&&s.trim()))throw Error('缺少词条或判据 · '+o.id);
 }
 for(const p of lib.presets){
  if(!p.name||!(typeof p.revision==='string'?p.revision.trim():Number.isSafeInteger(p.revision)&&p.revision>0)||!p.picks.length)throw Error('预设修订或内容无效 · '+p.id);
  const seen=new Set<string>();
  for(const pick of p.picks){
   const key=JSON.stringify([pick.slot,pick.variable]);
   if(!/^[\w-]+$/.test(pick.slot)||seen.has(key)||!lib.variables.find(v=>v.id===pick.variable)?.options.some(o=>o.id===pick.value))throw Error('无效预设选择 · '+p.id);
   seen.add(key);
  }
 }
}
