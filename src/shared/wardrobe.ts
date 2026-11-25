import {blank, fromPreset, original, preview, readLibrary, validateChoice, type Choice, type Variable} from './configurator';
import {retainLockedFields} from './parameter-locks';
import data from './parameter-libraries/wardrobe-styling.json';

export const WARDROBE_ID='wardrobe_styling';
export const wardrobeLibrary=readLibrary(data);
const separates=['wa_top','wa_bottom'];
const outerNone='WA_OUTER_NONE';
const anchors=['wa_dress',...separates,'wa_outer'];

export type WardrobeAdoption={
 version:string;
 choice:Choice;
 locks:string[];
 compact:boolean;
 preset:string;
};

function hasValue(choice:Choice,key:string){
 return !!(choice.custom_values[key]?.trim()||choice.selections[key]?.length);
}
function hasGarment(choice:Choice,key:string,editing=false){
 return choice.selections[key]?.[0]!==outerNone&&(hasValue(choice,key)||(editing&&Object.hasOwn(choice.custom_values,key)));
}
function setValue(next:Choice,key:string,ids:string[],text?:string){
 if(ids.length)next.selections[key]=ids;
 else delete next.selections[key];
 if(text===undefined)delete next.custom_values[key];
 else next.custom_values[key]=text;
}
function copyValue(next:Choice,previous:Choice,key:string){
 setValue(next,key,previous.selections[key]??[],previous.custom_values[key]);
}
function childrenOf(key:string){
 return wardrobeLibrary.variables.filter(v=>v.parent_variable===key);
}
function protectedGarment(previous:Choice,key:string,locks:string[]){
 return (locks.includes(key)&&hasValue(previous,key))||
  hasGarment(previous,key)&&childrenOf(key).some(v=>locks.includes(v.id)&&hasValue(previous,v.id));
}
function dropGarment(choice:Choice,key:string){
 setValue(choice,key,[]);
 for(const child of childrenOf(key))setValue(choice,child.id,[]);
}
export function wardrobeFieldVisible(choice:Choice,v:Variable){
 return !v.parent_variable||hasGarment(choice,v.parent_variable,true);
}
export function wardrobeOptionVisible(choice:Choice,v:Variable,id:string){
 if(!v.parent_variable||!(/_(CUFF|TONE)$/.test(id)))return true;
 const garment=choice.selections[v.parent_variable]?.[0];
 return v.parent_variable!=='wa_bottom'&&![
  'WA_DRESS_BIAS','WA_DRESS_COLUMN','WA_DRESS_BOW','WA_TOP_SHELL','WA_OUTER_SHAWL','WA_OUTER_CAPE'
 ].includes(garment??'');
}
function removeInactive(choice:Choice,locks:string[],editing=false){
 for(const v of wardrobeLibrary.variables.filter(v=>v.parent_variable)){
  const option=choice.selections[v.id]?.[0];
  if(hasGarment(choice,v.parent_variable!,editing)&&(!option||wardrobeOptionVisible(choice,v,option)))continue;
  if(hasValue(choice,v.id)&&locks.includes(v.id))throw Error('「'+v.name+'」已锁定，请解锁后调整衣装');
  setValue(choice,v.id,[]);
 }
}
export function changeWardrobeField(previous:Choice,v:Variable,ids:string[],custom:string|undefined,locks:string[]){
 if(locks.includes(v.id)||(v.parent_variable&&locks.includes(v.parent_variable)))return previous;
 const next=fromPreset(previous);
 setValue(next,v.id,ids,custom);
 if(hasGarment(next,v.id,true)){
  const incompatible=v.id==='wa_dress'?separates:separates.includes(v.id)?['wa_dress']:[];
  for(const key of incompatible){
   if(protectedGarment(previous,key,locks))throw Error('连体与分体互斥。请先解锁当前衣装或其局部参数');
   dropGarment(next,key);
  }
 }
 removeInactive(next,locks,true);
 return next;
}

export function mergeWardrobePreset(previous:Choice,incoming:Choice,locks:string[]){
 const next=retainLockedFields(wardrobeLibrary,previous,fromPreset(incoming),locks);
 for(const key of anchors){
  if(hasGarment(previous,key)&&protectedGarment(previous,key,locks)&&!hasGarment(next,key))copyValue(next,previous,key);
 }
 if(hasGarment(next,'wa_dress')&&separates.some(key=>hasGarment(next,key))){
  const keepDress=protectedGarment(previous,'wa_dress',locks);
  for(const key of keepDress?separates:['wa_dress'])dropGarment(next,key);
 }
 // If a locked detail cannot coexist with a replacement cut, retain the corresponding cut.
 for(const v of wardrobeLibrary.variables){
  if(v.parent_variable&&locks.includes(v.id)&&hasValue(previous,v.id)){
   const [id]=next.selections[v.id]??[];
   if(id&&!wardrobeOptionVisible(next,v,id))copyValue(next,previous,v.parent_variable);
  }
 }
 removeInactive(next,locks);
 return next;
}
function wardrobeChoice(value:Choice){
 const next=fromPreset(value);
 for(const key of Object.keys(next.custom_values))if(!next.custom_values[key].trim())delete next.custom_values[key];
 removeInactive(next,[]);
 return next;
}
function sourceContract(choice:Choice){
 return Object.values(choice.selections).some(ids=>ids.includes(original))||hasValue(choice,'wa_reference');
}
export function previewWardrobe(choice:Choice,compact=false){
 const active=wardrobeChoice(choice);
 const result=preview(wardrobeLibrary,active,compact);
 if(hasGarment(active,'wa_dress')&&separates.some(key=>hasGarment(active,key))){
  result.missing.push('兼容的连体或分体衣装');
 }
 if(result.text&&sourceContract(active)){
  const keep=compact
   ?'保留依据为本次指定的服装参考或配方。只改明示的部位与属性。'
   :'“沿用原设定”按本次明确指定的服装拆解、样片或画面配方落实。只调整明确选中的服饰属性，其他衣装细节沿用当前确认的来源。';
  result.text=keep+'\n'+result.text;
 }
 if(result.text){
  const boundaries=compact
   ?'只控制服饰。保持身份、妆发、身材、动作、场景、相机与原照明，饰件留在指定位置。'
   :'服饰参数仅作用于指定衣件或饰件。沿用当前确认的人物身份、妆发、身体比例、姿态、场景、相机和照明；按原动作呈现织物的受力、垂坠和遮挡。饰件依指定部位、数量和形制呈现。';
  result.text+='\n'+boundaries;
 }
 return result;
}

const stableId=/^[A-Za-z0-9_-]{1,100}$/;
const isId=(value:unknown):value is string=>typeof value==='string'&&stableId.test(value)&&!['__proto__','prototype','constructor'].includes(value);
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

export function readWardrobeAdoption(value:unknown):WardrobeAdoption{
 if(!isRecord(value)||typeof value.version!=='string'||!/^\d+\.\d+\.\d+$/.test(value.version)||value.version.length>24
  ||typeof value.compact!=='boolean'||!Array.isArray(value.locks)||value.locks.length>64||!value.locks.every(isId)
  ||typeof value.preset!=='string'||(value.preset!==''&&!isId(value.preset))||!isRecord(value.choice)){
  throw Error('服装采用记录无效');
 }
 const {selections,custom_values,supplement}=value.choice;
 if(!isRecord(selections)||!isRecord(custom_values)||Object.keys(selections).length>64||Object.keys(custom_values).length>64
  ||!Object.entries(selections).every(([key,ids])=>isId(key)&&Array.isArray(ids)&&ids.length<=1&&ids.every(id=>id===original||isId(id)))
  ||!Object.entries(custom_values).every(([key,text])=>isId(key)&&typeof text==='string'&&text.length<=800)
  ||(supplement!==undefined&&(typeof supplement!=='string'||supplement.length>2400))){
  throw Error('服装选择无效或自定义内容过长');
 }
 const choice=structuredClone({selections,custom_values,...(supplement===undefined?{}:{supplement})}) as Choice;
 const locks=[...new Set<string>(value.locks)];
 if(value.version===wardrobeLibrary.version){
  validateChoice(wardrobeLibrary,choice);
  if(locks.some(key=>!wardrobeLibrary.variables.some(v=>v.id===key)))throw Error('服装锁定字段无效');
 }
 return {version:value.version,choice,locks,compact:value.compact,preset:value.preset};
}

export function makeWardrobeBlock(choice:Choice,compact:boolean,locks:string[],preset:string){
 const wardrobe=readWardrobeAdoption({version:wardrobeLibrary.version,choice:wardrobeChoice(choice),compact,locks,preset});
 const result=previewWardrobe(wardrobe.choice,compact);
 if(!result.text||result.missing.length)throw Error('请填写有效且兼容的服饰组合');
 const optionIds=result.codes.filter(isId);
 return {id:WARDROBE_ID,name:wardrobeLibrary.name,text:result.text,optionIds,wardrobe};
}

export function wardrobeEditorState(adopted?:WardrobeAdoption){
 return adopted?.version===wardrobeLibrary.version
  ?{choice:fromPreset(adopted.choice),lockedVariables:[...adopted.locks],compact:adopted.compact,preset:adopted.preset}
  :{choice:blank(),lockedVariables:[],compact:false,preset:''};
}

export function wardrobeLayers(choice:Choice){
 const display=(key:string)=>{
  const v=wardrobeLibrary.variables.find(v=>v.id===key);
  const id=choice.selections[key]?.[0];
  return choice.custom_values[key]?.trim()||(id===original?'沿用原设定':v?.options.find(o=>o.id===id)?.name);
 };
 const base=[display('wa_dress'),...separates.map(display)].filter(Boolean).join('、');
 return [
  {layer:'打底',detail:display('wa_inner')},
  {layer:'主衣装',detail:base},
  {layer:'外搭',detail:display('wa_outer')},
 ].filter(value=>value.detail);
}

export function wardrobeSelectedFields(choice:Choice){
 const active=wardrobeChoice(choice);
 return wardrobeLibrary.variables.filter(v=>hasValue(active,v.id)).map(v=>({
  label:v.name,
  value:active.custom_values[v.id]||
   (active.selections[v.id]?.[0]===original?'沿用原设定':v.options.find(o=>active.selections[v.id]?.includes(o.id))?.name)
 }));
}
