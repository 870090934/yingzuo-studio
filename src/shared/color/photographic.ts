import {draftSignature} from '../draft-comparison';
import {designJSON,type StudioAsset} from './assets';
import type {Choice,Library,Option,Values} from '../configurator';
import {readPalette,type Palette} from './color';

export type LayerKey='overall'|'value'|'composition'|'guard';
export type ColorMeaning={layer:LayerKey;scope:string;concept:string;priority:number;phrase:string;editedFull?:boolean;editedShort?:boolean;subsumes?:string[]};
export type CandidateSwatch={hex:string;role:string;weight?:number};
export type AdoptedPalette={assetId:string;revision:number;palette:Palette};
export const layerNames={overall:'整体',value:'明度与彩度',composition:'空间与对象',guard:'保护'};
export function validMeaning(s:ColorMeaning){
 return s&&Object.hasOwn(layerNames,s.layer)&&[s.scope,s.concept,s.phrase].every(t=>typeof t==='string'&&!!t.trim()&&t.length<=500)&&Number.isFinite(s.priority)
  &&(s.subsumes===undefined||Array.isArray(s.subsumes)&&s.subsumes.length<=48&&s.subsumes.every(id=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id)));
}
export function validateAdoption(a:AdoptedPalette){
 if(!a||typeof a.assetId!=='string'||!/^[\w-]{1,120}$/.test(a.assetId)||!Number.isSafeInteger(a.revision)||a.revision<1)throw Error('已采用色板缺少有效资产版本');
 const palette=readPalette(a.palette);
 if(!palette.colors.some(c=>c.weight>0))throw Error('已采用色板缺少有效颜色');
 return {assetId:a.assetId,revision:a.revision,palette};
}

export function matchesAdoption(asset:StudioAsset|undefined,a:AdoptedPalette){
 return asset?.id===a.assetId&&asset.data.kind==='palette'&&asset.revision===a.revision&&
  draftSignature(designJSON(asset.data.palette))===draftSignature(designJSON(a.palette));
}
// A parameter-library JSON can travel independently of its originating Color Studio.
export function reconcileImportedPalettes(lib:Library,assets:StudioAsset[]){
 const byId=new Map(assets.map(asset=>[asset.id,asset]));
 let converted=0;
 for(const p of lib.presets){
  const a=p.adoptedPalette;if(!a)continue;
  const local=byId.get(a.assetId);
  if(matchesAdoption(local,a))continue;
  p.candidate_palette=a.palette.colors.map(c=>({hex:c.hex,role:c.legacyRole||c.role||'辅助色',weight:c.weight}));
  delete p.adoptedPalette;converted++;
 }
 return converted;
}

type Clause={meaning:ColorMeaning;option?:Option;literal?:string};
// Choices are resolved by the same effective values as all five existing libraries.
// Resolve equivalent meanings within one subject only; e.g. foreground and subject are distinct.
export function renderPhotographic(lib:Library,choice:Choice,values:Values,compact:boolean,lockedVariables:readonly string[]=[]){
 const clauses=new Map<string,Clause>(),issues:string[]=[],codes:string[]=[],missing:string[]=[];
 const activeIds=new Set<string>();
 function add(clause:Clause){
  const m=clause.meaning;
  const edited=compact?m.editedShort:m.editedFull||m.editedShort;
  const key=[m.layer,m.scope,m.concept,edited?clause.option?.id:''].filter(Boolean).join('/');
  const before=clauses.get(key);
  if(!before||m.priority>before.meaning.priority)clauses.set(key,clause);
  // Matching scope and concept denote equivalent requirements. Ties keep library order.
 }
 for(const v of lib.variables){
  const custom=choice.custom_values[v.id],ids=values[v.id]??[];
  const isControl=v.options.length>0&&v.options.every(o=>o.emit_prompt===false);
  if(custom?.trim()||ids.includes('@original')){
   codes.push(v.name+(custom?.trim()?'·自定义':'·原设定'));
   if(!isControl||custom?.trim()){
    const layer=v.options.find(o=>o.semantic)?.semantic?.layer??'overall';
    add({meaning:{layer,scope:v.id,concept:'literal',priority:1000,phrase:''},literal:custom?.trim()?custom:'沿用原设定的'+v.name});
   }
   continue;
  }
  if(v.required&&!ids.length)missing.push(v.name);
  for(const o of v.options.filter(o=>ids.includes(o.id))){
   codes.push(o.id);activeIds.add(o.id);
   if(o.emit_prompt===false)continue;
   if(!o.semantic||!validMeaning(o.semantic)){
    issues.push('缺少色彩语义映射：'+o.id+'（'+v.name+'）');
    add({meaning:{layer:'overall',scope:v.id,concept:o.id,priority:0,phrase:''},literal:(compact&&o.short_prompt)||o.prompt});
   }else add({meaning:o.semantic,option:o});
  }
 }
 for(const rule of lib.validation_rules)if(rule.all.every(id=>activeIds.has(id)))issues.push(rule.message);
 for(const v of lib.variables)for(const o of v.options)if(activeIds.has(o.id))for(const id of o.conflicts??[])if(activeIds.has(id))issues.push([o.id,id].sort().join(' / ')+' 色彩要求冲突');
 for(const [tone,thermal] of [['COOL','WARM_UNIFIED'],['WARM','COOL_UNIFIED']]){
  if(activeIds.has('PC_A01_TONE_'+tone)&&activeIds.has('PC_C02_THERMAL_'+thermal))issues.push('总体色调与统一冷暖方向相反，请核对两个选项');
 }
 // Some broader protections explicitly include a narrower requirement. Never discard edited wording.
 const subsumed=new Set<string>();
 for(const {meaning} of clauses.values())if(!meaning.editedFull&&!meaning.editedShort){
  for(const optionId of meaning.subsumes??[])subsumed.add(optionId);
 }
 for(const [key,c] of clauses)if(c.option&&subsumed.has(c.option.id)&&!c.meaning.editedFull&&!c.meaning.editedShort)clauses.delete(key);
 const lines:string[]=[];
 for(const layer of Object.keys(layerNames) as LayerKey[]){
  const group=[...clauses.values()].filter(c=>c.meaning.layer===layer).sort((a,b)=>b.meaning.priority-a.meaning.priority);
  const parts:string[]=[],seen=new Set<string>();
  for(const c of group){
   if(c.literal!==undefined){parts.push(c.literal);continue;}
   // Lead each layer with its defining evidence; supporting clauses keep their scoped meaning.
   const detailed=!compact&&(parts.length===0||layer==='guard'||c.meaning.editedFull);
   const phrase=detailed?c.option!.prompt:c.meaning.phrase;
   const normalized=phrase.replace(/[。；，、\s]+$/u,'');
   if(!seen.has(normalized)){parts.push(normalized);seen.add(normalized);}
  }
  if(layer==='guard'){
   const locked=lib.variables.filter(v=>lockedVariables.includes(v.id)&&
    (choice.custom_values[v.id]?.trim()||v.options.some(o=>o.emit_prompt!==false&&values[v.id]?.includes(o.id))));
   if(locked.length)parts.push('沿用已锁定的'+locked.map(v=>v.name).join('、'));
  }
  if(layer==='overall'&&choice.adoptedPalette){
   const colors=choice.adoptedPalette.palette.colors.filter(c=>c.weight>0);
   parts.push('已采用色板'+colors.map(c=>c.role+' '+c.hex+'（设计权重 '+c.weight+'）').join('、'));
  }
  if(parts.length)lines.push((compact?'':layerNames[layer]+'：')+parts.join(compact?'、':'；'));
 }
 if(choice.supplement?.trim())lines.push(choice.supplement);
 return {text:lines.join(compact?'。\n':'\n'),issues:[...new Set(issues)],codes,missing};
}
