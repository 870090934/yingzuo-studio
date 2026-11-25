import type {Choice,Fields,Library} from '../configurator';
import {colorName,normalizeHex,polar,readPalette,uid,type Palette} from './color';
export type ColorLayer='object'|'light'|'camera'|'grading'|'direction';
export type Target={module_id:string;parameter_id:string;target_id:string;label:string;layer:ColorLayer;locked:boolean;index?:number;before:string};
export type Binding={module_id:string;parameter_id:string;target_id:string;label:string;layer:ColorLayer;color_id:string;hex_snapshot:string;palette:Palette;value:string};
const labels={object:'固有色',light:'光源色',camera:'相机成像色',grading:'后期分级',direction:'视觉配色'};
export function bind(target:Target,p:Palette,id:string,value:string):Binding{
 if(target.locked)throw Error('该目标已锁定');
 const snapshot=readPalette(p),color=snapshot.colors.find(c=>c.id===id);
 if(!color)throw Error('所选色块不存在');
 return {module_id:target.module_id,parameter_id:target.parameter_id,target_id:target.target_id,label:target.label,layer:target.layer,color_id:id,hex_snapshot:color.hex,palette:snapshot,value};
}
export function bindingText(b:Binding){const c=b.palette.colors.find(c=>c.id===b.color_id);
 return labels[b.layer]+' · '+b.label+'采用'+(c?.name||colorName(b.hex_snapshot))+'（'+b.hex_snapshot+'）';}
export function validateBinding(b:Binding,key:string){
 if(!b||!Object.hasOwn(labels,b.layer)||key!==b.parameter_id||![b.module_id,b.target_id,b.label,b.value].every(x=>typeof x==='string'&&x.length>0))throw Error('色彩映射目标无效');
 const p=readPalette(b.palette);
 if(!p.colors.some(c=>c.id===b.color_id&&c.hex===normalizeHex(b.hex_snapshot)))throw Error('色彩快照无效');
}
const zones=[['shadow','阴影'],['midtone','中间调'],['highlight','高光']] as const;
export function colorTargets(lib:Library,choice:Choice,locked:string[]=[]):Target[]{
 const module_id=lib.library_id,kind=lib.source_library_id??module_id;
 const has=(k:string,option?:string)=>lib.variables.some(v=>v.id===k&&(!option||v.options.some(o=>o.id===option)));
 if(kind==='lighting'&&has('LC','LC13')&&has('rgb'))return (choice.layers??[]).map((l,index)=>{
  const caption=(k:string)=>lib.variables.find(v=>v.id===k)?.options.find(o=>o.id===l.selections[k]?.[0])?.name;
  return {module_id,parameter_id:'rgb',target_id:l.instanceId??'slot-'+index,index,label:'灯 '+(index+1)+' · '+(l.custom_values.LR||caption('LR')||'独立光源'),layer:'light',locked:!l.enabled||!l.selections[lib.repeat!.anchor]?.length&&!l.custom_values[lib.repeat!.anchor]||locked.includes('LC')||locked.includes('rgb')||(locked.includes('LK')&&!!(l.custom_values.LK||l.selections.LK?.length))||choice.selections.LM?.includes('LM10')===true,before:l.custom_values.rgb||l.custom_values.LC||caption('LC')||'沿用原设定'};
 });
 if(kind==='skin_surface'&&has('material_color'))return (choice.layers??[]).map((l,index)=>({module_id,parameter_id:'material_color',target_id:l.instanceId??'material-'+index,index,label:'材质层 '+(index+1)+' · 覆盖材质颜色',layer:'object',locked:!l.enabled||locked.some(k=>['material','material_color'].includes(k))||!(l.selections.material?.length||l.custom_values.material),before:l.custom_values.material_color||'沿用材质本色'}));
 if(kind==='image_quality'&&has('grading','CG10'))return zones.flatMap(([zone,label])=>{
  const k='grading_'+zone+'_hue';
  return has(k)?[{module_id,parameter_id:k,target_id:zone,label,layer:'grading',locked:locked.includes('grading')||locked.includes(k),before:choice.colors?.[k]?.hex_snapshot||choice.custom_values[k]||'沿用当前分级'}]:[];
 });
 return [];
}
const overlapping:Record<string,string[]>={shadow:['CG02','CG06','CG07'],midtone:['CG05'],highlight:['CG03','CG09']};
export function applyColors(lib:Library,choice:Choice,locked:string[],p:Palette,picks:Record<string,string>,chroma=false){
 if(!p.colors.some(c=>c.weight>0))throw Error('全部权重为零');
 const next=structuredClone(choice);
 for(const target of colorTargets(lib,choice,locked)){
  const id=picks[target.target_id];if(!id||target.locked)continue;
  const color=p.colors.find(c=>c.id===id);if(!color)throw Error('选择的颜色已移除');
  let fields:Fields=next,value=color.hex;
  if(target.layer==='object'){const l=next.layers![target.index!];l.instanceId??=uid();target.target_id=l.instanceId;fields=l;}else if(target.layer==='light'){
   const l=next.layers![target.index!];l.instanceId??=uid();target.target_id=l.instanceId;
   delete l.selections.LK;delete l.custom_values.LK;l.selections.LC=['LC13'];delete l.custom_values.LC;fields=l;
  }else{
   const exclude=new Set(['@original','CG01',...overlapping[target.target_id]]);
   const ids=(next.selections.grading??[]).filter(k=>!exclude.has(k));
   if(ids.includes('CG04')&&target.target_id!=='midtone'){
    ids.splice(ids.indexOf('CG04'),1);
    const other=target.target_id==='shadow'?'highlight':'shadow';
    if(!picks[other]&&!next.colors?.['grading_'+other+'_hue'])ids.push(other==='highlight'?'CG03':'CG02');
   }
   next.selections.grading=[...new Set([...ids,'CG10'])];delete next.custom_values.grading;
   value=String(Math.round(polar(color.hex,'HSV')[0])%360);
   const strength='grading_'+target.target_id+'_strength';if(chroma&&!locked.includes(strength)&&lib.variables.some(v=>v.id===strength)){next.custom_values[strength]=String(Math.round(polar(color.hex,'HSV')[1]));delete next.selections[strength];}
  }
  fields.custom_values[target.parameter_id]=value;delete fields.selections[target.parameter_id];
  (fields.colors??={})[target.parameter_id]=bind(target,p,id,value);
 }
 return next;
}
export function clearColor(fields:Fields,key:string){
 if(!fields.colors)return;
 if(key==='grading'){for(const k of Object.keys(fields.colors))if(k.startsWith('grading_'))delete fields.colors[k];}
 else delete fields.colors[key==='LC'?'rgb':key];
}
