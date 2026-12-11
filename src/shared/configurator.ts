import {renderPhotographic,validateAdoption,validMeaning,type ColorMeaning,type CandidateSwatch,type AdoptedPalette} from './color/photographic';
import {gradingText,validateRecipe,type Recipe} from './color/grading';
import {bindingText,validateBinding,type Binding} from './color/mapping';
import {validateHelp,type HelpText} from './parameter-help';
export type Values = Record<string,string[]>;
export type Fields = {selections:Values; custom_values:Record<string,string>; colors?:Record<string,Binding>};
export type Layer = Fields & {enabled:boolean;instanceId?:string};
export type Choice = Fields & {adoptedPalette?:AdoptedPalette;layers?:Layer[]; supplement?:string;gradingRecipe?:Recipe};
export type ReferenceImage = {src:string; generation_prompt?:string; model?:string; seed?:string; notes?:string};
export type Illustrated = {preview_image?:string; reference_images?:ReferenceImage[]};
export function referencesOf(item:Illustrated):ReferenceImage[]{
 return item.reference_images??(item.preview_image?[{src:item.preview_image}]:[]);
}
export function updateCover(item:Illustrated,src:string){
 if(item.preview_image===src)return;
 if(item.reference_images){
  const [first,...rest]=item.reference_images;
  item.reference_images=src?[{...first,src},...rest]:rest;
  item.preview_image=item.reference_images[0]?.src;
 }else item.preview_image=src||undefined;
}
export type Option = HelpText & Illustrated & {semantic?:ColorMeaning;id:string; name:string; prompt:string; short_prompt?:string; description?:string; tags?:string[]; conflicts?:string[]; slot?:string; exclusive_all?:boolean; emit_prompt?:boolean; defaults?:Values};
export type Variable = HelpText & {id:string; name:string; scope?:string; number?:{min:number;max:number;step:number;unit:string};text_only?:boolean; parent_variable?:string;active_options?:string[];group?:string; placeholder?:string; exclusiveSlots?:boolean; selection_type:'single'|'multi'; required:boolean; allow_custom:boolean; options:Option[]};
export type Preset = Choice & HelpText & Illustrated & {color_intent_zh?:string;candidate_palette?:CandidateSwatch[];label_zh?:string;label_en?:string;id:string;name:string;category?:string;custom?:boolean};
export type Rule = {all:string[];message:string};
export type Library = {source_library_id?:string;metadata_version?:string;documentation_version?:string;parameter_guide?:string;library_id:string; name:string; version:string; template:{prefix:string;suffix:string;layout?:string};variables:Variable[];presets:Preset[];validation_rules:Rule[];repeat?:{label:string;scope:string;anchor:string;kind:'skin'|'lighting'};default_selections?:Values;default_preset?:string};
export type ConfigState = {lockedVariables?:string[];savedFavoritesInitialized?:boolean; presetGroups?:string[]; choice:Choice; preset:string; favorites:string[]; compact:boolean; cards:boolean; library?:Library};
export const defaultCustomPresetGroup='我的预设';
export function validCustomPresetGroup(value:unknown):value is string {
 return typeof value==='string'&&value===value.trim()&&value.length>0&&value.length<=60&&
   !/[\x00-\x1f\x7f]/u.test(value)&&!['全部','系统默认','自定义','未分组',defaultCustomPresetGroup].includes(value);
}
export function customPresetGroups(config:Pick<ConfigState,'presetGroups'>,library:Library):string[] {
 return [...new Set([...(config.presetGroups??[]),...library.presets
   .filter(preset=>preset.custom&&preset.category!==defaultCustomPresetGroup)
   .flatMap(preset=>preset.category?[preset.category]:[])])];
}
export const original='@original';
export const blank=():Choice=>({selections:{},custom_values:{}});
const safeId=(s:unknown):s is string=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
function ensure(ok:unknown,message:string):asserts ok {if(!ok)throw Error(message);}
function string(value:unknown){return typeof value==='string'&&!!value.trim();}
function selections(raw:Record<string,string|string[]>={}):Values {
 return Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,v===null?[]:typeof v==='string'?[v]:v]));
}
export function readLibrary(raw:any):Library{
 ensure(raw&&safeId(raw.library_id)&&string(raw.name)&&string(raw.version??raw.schema_version),'参数库编号、名称或版本无效');
 let template=raw.template;
 if(typeof template==='string'){
  const lines=template.split(/\r?\n/),start=lines.findIndex((line:string)=>line.includes('{{')),end=lines.length-1-[...lines].reverse().findIndex((line:string)=>line.includes('{{'));
  ensure(start>=0,'模板中缺少变量占位符');
  template={layout:template,prefix:lines.slice(0,start).join('\n').trim(),suffix:lines.slice(end+1).join('\n').trim()};
 }
 ensure(typeof template?.prefix==='string'&&typeof template?.suffix==='string'&&(template.layout===undefined||typeof template.layout==='string'),'模板需要 prefix 和 suffix');
 ensure(Array.isArray(raw.variables)&&Array.isArray(raw.presets),'参数库需要变量和预设列表');
 const rules=raw.validation_rules??[];
 const slotException=typeof rules.slot_policy==='string'?/except ([a-zA-Z0-9_-]+)/.exec(rules.slot_policy)?.[1]:undefined;
 const vars:Variable[]=raw.variables.map((v:Variable)=>({
  ...v,selection_type:v.selection_type??'single',allow_custom:v.allow_custom??true,required:v.required??false,
  exclusiveSlots:v.exclusiveSlots??(typeof rules.slot_policy==='string'&&v.id!==slotException),
  options:v.options.map(o=>({...o,...(o.defaults?{defaults:selections(o.defaults)}:{})}))
 }));
 const lib:Library={...raw,template,version:raw.version??raw.schema_version,variables:vars,presets:raw.presets.map((p:Preset)=>({...p,selections:selections(p.selections),custom_values:p.custom_values??{}})),default_selections:selections(raw.default_selections),validation_rules:Array.isArray(rules)?rules:rules.warnings.map((w:{all_of:string[];message:string})=>({all:w.all_of,message:w.message}))};
 if(lib.source_library_id!==undefined)ensure(safeId(lib.source_library_id),'参数库来源编号无效');
 for(const field of [lib.metadata_version,lib.documentation_version,lib.parameter_guide])ensure(field===undefined||typeof field==='string','参数库说明格式无效');
 const ids=new Set<string>(), keys=new Set<string>(), presetIds=new Set<string>();
 for(const item of [...lib.presets,...lib.variables.flatMap(v=>v.options)]){
  if(item.reference_images!==undefined)ensure(Array.isArray(item.reference_images)&&item.reference_images.every(image=>image&&safeImage(image.src)&&[image.generation_prompt,image.model,image.seed,image.notes].every(x=>x===undefined||typeof x==='string')),'参考图数据无效');
 }
 for(const v of lib.variables){
  validateHelp(v);
  if(v.parent_variable!==undefined)ensure(safeId(v.parent_variable)&&v.parent_variable!==v.id,'附属参数的主项无效');
  if(v.active_options!==undefined)ensure(!!v.parent_variable&&Array.isArray(v.active_options)&&v.active_options.every(safeId),'附属参数的适用选项无效');
  ensure(v.group===undefined||string(v.group),'变量分类无效');ensure(!v.placeholder||string(v.placeholder),'变量占位符无效');
  ensure(safeId(v.id)&&!keys.has(v.id)&&string(v.name)&&['single','multi'].includes(v.selection_type)&&Array.isArray(v.options),'变量编号重复或定义无效');keys.add(v.id);
  for(const o of v.options){validateHelp(o);if(o.semantic!==undefined)ensure(validMeaning(o.semantic),'色彩语义映射无效：'+o.id);ensure(safeId(o.id)&&!ids.has(o.id)&&string(o.name)&&string(o.prompt),'选项编号重复或名称、提示词无效：'+o.id);ids.add(o.id);
   ensure(!o.preview_image||safeImage(o.preview_image),'预览图地址无效');ensure(o.description===undefined||typeof o.description==='string','选项说明无效');ensure(o.tags===undefined||Array.isArray(o.tags)&&o.tags.every(t=>typeof t==='string'),'选项标签无效');ensure(o.short_prompt===undefined||typeof o.short_prompt==='string','精简提示词无效');}
 }
 if(lib.repeat){const r=lib.repeat;ensure(['skin','lighting'].includes(r.kind)&&safeId(r.scope)&&string(r.label)&&lib.variables.some(v=>v.id===r.anchor&&v.scope===r.scope),'分层定义无效');}
 for(const v of vars)if(v.number){const n=v.number;ensure(Number.isFinite(n.min)&&Number.isFinite(n.max)&&n.max>=n.min&&n.step>0&&Number.isFinite(n.step)&&typeof n.unit==='string','数值范围无效');}
 for(const p of lib.presets){validateHelp(p);
  for(const label of [p.color_intent_zh,p.label_zh,p.label_en])ensure(label===undefined||typeof label==='string','预设色彩意图与名称格式无效');
  if(p.candidate_palette!==undefined)ensure(Array.isArray(p.candidate_palette)&&p.candidate_palette.length>0&&p.candidate_palette.length<=24&&p.candidate_palette.every(c=>c&&/^#[0-9a-f]{6}$/i.test(c.hex)&&string(c.role)&&c.role.length<=60&&(c.weight===undefined||Number.isFinite(c.weight)&&c.weight>=0)),'候选色板无效');ensure(safeId(p.id)&&!presetIds.has(p.id)&&string(p.name),'预设编号重复或名称无效');presetIds.add(p.id);ensure(p.category===undefined||string(p.category),'预设分类无效');ensure(!p.preview_image||safeImage(p.preview_image),'预设预览图无效');validateChoice(lib,p);}
 validateChoice(lib,{selections:lib.default_selections??{},custom_values:{}});
 if(lib.default_preset)ensure(presetIds.has(lib.default_preset),'默认预设不存在');
 for(const v of lib.variables)for(const o of v.options){if(o.defaults){validateChoice(lib,{selections:o.defaults,custom_values:{}});ensure(!(v.id in o.defaults),'基础参数不能填充自身');}ensure(!o.conflicts||o.conflicts.every(i=>ids.has(i)),'冲突规则引用了未知选项');}
 for(const r of lib.validation_rules)ensure(Array.isArray(r.all)&&r.all.length&&r.all.every(i=>ids.has(i))&&string(r.message),'校验规则无效');
 return lib;
}
export function safeImage(path:string){return typeof path==='string'&&(/^(https:\/\/|data:image\/(?:png|jpeg|webp);base64,)/i.test(path)||/^[\w./-]+\.(?:png|jpe?g|webp)$/i.test(path)&&!path.includes('..')&&!path.startsWith('/'));}
export function fromPreset(p:Choice):Choice{return structuredClone({selections:p.selections,...(p.adoptedPalette?{adoptedPalette:p.adoptedPalette}:{}),...(p.gradingRecipe?{gradingRecipe:p.gradingRecipe}:{}),custom_values:p.custom_values,...(p.colors?{colors:p.colors}:{}),...(p.layers?{layers:p.layers}:{}),...(p.supplement?{supplement:p.supplement}:{})});}
export function initialConfig(l:Library):ConfigState{
 const preset=l.presets.find(p=>p.id===l.default_preset)??(!Object.keys(l.default_selections??{}).length?l.presets[0]:undefined);
 return {choice:preset?fromPreset(preset):{selections:structuredClone(l.default_selections??{}),custom_values:{}},preset:preset?.id??'',cards:false,compact:false,savedFavoritesInitialized:true,favorites:l.presets.filter(p=>p.custom).map(p=>p.id)};
}
export function effective(l:Library,c:Choice):Values{
 const defaults:Values={};
 for(const v of l.variables)if(!c.custom_values[v.id]?.trim())for(const id of c.selections[v.id]??[]){const o=v.options.find(o=>o.id===id);if(o?.defaults)Object.assign(defaults,o.defaults);}
 return {...defaults,...c.selections};
}
export function activeField(v:Variable,values:Values,custom:Fields['custom_values']){
 if(!v.parent_variable||!v.active_options)return true;
 return !custom[v.parent_variable]?.trim()&&v.active_options.some(id=>values[v.parent_variable!]?.includes(id));
}
export function selectAttribute(v:Variable,ids:string[],option:Option,checked:boolean){
 if(!checked)return ids.filter(id=>id!==option.id);
 if(option.exclusive_all)return [option.id];
 const keep=ids.filter(id=>{
  const previous=v.options.find(o=>o.id===id);
  return previous&&!previous.exclusive_all&&previous.id!==option.id&&!(v.exclusiveSlots&&option.slot&&previous.slot===option.slot);
 });
 return [...keep,option.id];
}
function flatPreview(l:Library,c:Fields,compact:boolean){
 const fields=new Map<string,string>();
 const values=effective(l,c),lines:string[]=[],codes:string[]=[],issues=new Set<string>(),missing:string[]=[],seen=new Set<string>(),active=new Set<string>();
 for(const v of l.variables){
  if(!activeField(v,values,c.custom_values))continue;
  const storedRecipe=(c as Choice).gradingRecipe;
  const custom=storedRecipe&&v.id==='grading'&&c.custom_values.grading===gradingText(storedRecipe)?gradingText(storedRecipe,compact):c.custom_values[v.id],ids=values[v.id]??[],parts:string[]=[];
  if(custom?.trim()){parts.push(c.colors?.[v.id]?.value===custom?bindingText(c.colors[v.id]):custom+(v.number?v.number.unit:''));codes.push(v.name+'·自定义');}
  else if(ids.includes(original)){parts.push('沿用原设定');codes.push(v.name+'·原设定');}
  else for(const o of v.options.filter(o=>ids.includes(o.id))){
   active.add(o.id);codes.push(o.id);
   // A silhouette description may repeat its defaults. With an override, describe the actual attributes individually.
   if(o.emit_prompt===false)continue;
   if(o.defaults&&Object.entries(o.defaults).some(([k,vs])=>!!c.custom_values[k]?.trim()||JSON.stringify(vs)!==JSON.stringify(values[k])))continue;
   const text=(compact&&o.short_prompt)||o.prompt;
   const norm=text.trim().replace(/[。；，、\s]+$/,'');
   if(!seen.has(norm)){seen.add(norm);parts.push(text);}
  }
  if(v.required&&!ids.length&&!custom?.trim())missing.push(v.name);
  if(parts.length){const t=parts.join(compact?'、':' ');lines.push(v.name+'：'+t);fields.set(v.placeholder??'{{'+v.name+'}}',t);}
 }
 for(const r of l.validation_rules)if(r.all.every(i=>active.has(i)))issues.add(r.message);
 for(const v of l.variables)for(const o of v.options)if(active.has(o.id))for(const id of o.conflicts??[])if(active.has(id))issues.add([id,o.id].sort().join(' / ')+' 有潜在冲突');
 let text=lines.length?[l.template.prefix,...lines,l.template.suffix].filter(Boolean).join('\n'):'';
 if(lines.length&&l.template.layout){
  const rendered=l.template.layout.split(/\r?\n/).flatMap(line=>{
   const tokens=line.match(/\{\{[^{}]+\}\}/g);
   if(tokens&&!tokens.some(t=>fields.has(t)))return [];
   return [line.replace(/\{\{[^{}]+\}\}/g,t=>fields.get(t)??'')];
  });
  // User-added groups can have no field in an existing library template.
  const added=l.variables.filter(v=>!l.template.layout!.includes(v.placeholder??'{{'+v.name+'}}')).map(v=>{
   const value=fields.get(v.placeholder??'{{'+v.name+'}}');return value?v.name+'：'+value:'';
  }).filter(Boolean);
  text=[rendered.join('\n').trim(),...added].join('\n');
 }
 return {text,codes,issues:[...issues],missing};
}
function scoped(lib:Library,layer:boolean):Library{
 return {...lib,variables:lib.variables.filter(v=>(v.scope===lib.repeat!.scope)===layer),repeat:undefined,template:{prefix:'',suffix:''}};
}
// Shared with versioned scheme review so a saved, suppressed layer never becomes a suggestion.
export function layerContributes(lib:Library, choice:Choice, layer:Layer) {
 const repeat=lib.repeat;
 if(!repeat || !layer.enabled)return false;
 if(repeat.kind==='lighting'&&!choice.custom_values.LM?.trim()&&choice.selections.LM?.includes('LM10'))return false;
 return !!(layer.selections[repeat.anchor]?.length || layer.custom_values[repeat.anchor]?.trim());
}
export function preview(lib:Library,c:Choice,compact=false,lockedVariables:readonly string[]=[]):ReturnType<typeof flatPreview>{
 if((lib.source_library_id??lib.library_id)==='photographic_color')return renderPhotographic(lib,c,effective(lib,c),compact,lockedVariables);
 const result=previewParameters(lib,c,compact);
 if((lib.source_library_id??lib.library_id)==='camera_variation'&&result.codes.includes('C14')&&['S12','S13','S14','S15'].some(code=>result.codes.includes(code))){
  result.issues.push('环境主导构图与局部特写同时使用时，请确认画面是否留有足够环境。');
 }
 if(c.supplement?.trim())result.text=[result.text,c.supplement].filter(Boolean).join('\n\n');
 return result;
}
function previewParameters(lib:Library,c:Choice,compact:boolean):ReturnType<typeof flatPreview>{
 if(!lib.repeat)return flatPreview(lib,c,compact);
 const {kind,label}=lib.repeat, globals=scoped(lib,false), locals=scoped(lib,true);
 const result=flatPreview(globals,c,compact), pieces=[result.text].filter(Boolean);
 const globalCodes=[...result.codes];
 for(const [index,layer] of (c.layers??[]).entries()){
  if(!layerContributes(lib,c,layer))continue;
  const selected={...layer.selections},custom={...layer.custom_values};
  function omit(key:string){delete selected[key];delete custom[key];}
  const has=(key:string,ids:string[])=>selected[key]?.some(i=>ids.includes(i))&&!custom[key]?.trim();
  if(kind==='lighting'){
   if(has('LS',['LS01','LS02']))omit('LD');
   if(has('LC',['LC13'])&&!custom.rgb?.trim())result.missing.push(label+(index+1)+'的 RGB 灯色');
   if(Number(custom.saturation)>0||custom.rgb?.trim()||has('LC',['LC03','LC04','LC05','LC06','LC07','LC08','LC09','LC10','LC11','LC12']))omit('LK');
   if(has('LZ',['LZ01','LZ02'])&&(has('LD',['LD06','LD07'])||Number(custom.LD)>=5)&&has('LH',['LH06','LH07']))result.issues.push(label+(index+1)+'：请检查小发光面远距离超柔光是否有扩散或反射面。');
  }
  if(kind==='skin'&&has('location',['CL10'])&&!custom.custom_region?.trim())result.missing.push(label+(index+1)+'的指定区域');
  const mapped=layer.colors?.rgb,role=layer.custom_values.LR||locals.variables.find(v=>v.id==='LR')?.options.find(o=>selected.LR?.includes(o.id))?.name||'独立光源';
  const colors=mapped?{...layer.colors,rgb:{...mapped,label:label+(index+1)+' · '+role}}:layer.colors;
  const part=flatPreview(locals,{selections:selected,custom_values:custom,colors},compact);
  const active=new Set([...globalCodes,...part.codes]);
  for(const rule of lib.validation_rules)if(rule.all.some(i=>part.codes.includes(i))&&rule.all.every(i=>active.has(i)))part.issues.push(rule.message);
  pieces.push('【'+label+(index+1)+'】\n'+part.text);
  result.codes.push(...part.codes.map(code=>label+(index+1)+'·'+code));
  result.issues.push(...[...new Set(part.issues)].map(m=>label+(index+1)+'：'+m));result.missing.push(...part.missing);
 }
 result.text=pieces.length?[lib.template.prefix,...pieces,lib.template.suffix].filter(Boolean).join('\n'):'';
 return result;
}
export function randomChoice(lib:Library,draw=Math.random):Choice{
 if(lib.repeat&&lib.presets.length){
  const c=fromPreset(lib.presets[Math.floor(draw()*lib.presets.length)]);
  const options=lib.variables.filter(v=>v.scope!==lib.repeat!.scope&&v.selection_type==='single'&&v.options.length&&v.id!=='LM');
  if(options.length){const v=options[Math.floor(draw()*options.length)];c.selections[v.id]=[v.options[Math.floor(draw()*v.options.length)].id];delete c.custom_values[v.id];}
  return c;
 }
 const c=blank();
 for(const v of lib.variables){if(!v.options.length)continue;
  if(v.selection_type==='single'){c.selections[v.id]=[v.options[Math.floor(draw()*v.options.length)].id];continue;}
  const groups=new Map<string,Option[]>();
  for(const o of v.options){const k=v.exclusiveSlots&&o.slot?o.slot:o.id;groups.set(k,[...groups.get(k)??[],o]);}
  const picks=[...groups.values()].filter(()=>draw()<0.5).map(options=>options[Math.floor(draw()*options.length)].id);
  const alone=v.options.find(o=>o.exclusive_all&&picks.includes(o.id));
  c.selections[v.id]=alone?[alone.id]:picks.length?picks:[v.options[Math.floor(draw()*v.options.length)].id];
 }
 return c;
}
export function affectedPresets(l:Library,key:string,option?:string){
 return l.presets.filter(p=>{return [p,...p.layers??[]].some(fields=>{const values=effective(l,fields);return option?values[key]?.includes(option):key in values||key in fields.custom_values;});});
}

export function validateChoice(lib:Library,c:Choice){
 ensure(c&& (c.supplement===undefined||typeof c.supplement==='string'),'自定义补充要求无效');
 if(c.adoptedPalette!==undefined){ensure((lib.source_library_id??lib.library_id)==='photographic_color','此库不支持摄影色板');validateAdoption(c.adoptedPalette);}
 if(c.gradingRecipe){ensure((lib.source_library_id??lib.library_id)==='image_quality','此参数库不支持调色配方');validateRecipe(c.gradingRecipe);}
 if(lib.repeat){
  const {layers,...global}=c;validateChoice(scoped(lib,false),global);
  ensure(layers===undefined||Array.isArray(layers),'分层列表无效');
  for(const layer of layers??[]){ensure(layer&&typeof layer.enabled==='boolean','分层状态无效');validateChoice(scoped(lib,true),layer);}
  return;
 }
 ensure(c.layers===undefined,'该参数库不支持分层');
  ensure(c&&c.selections&&typeof c.selections==='object'&&!Array.isArray(c.selections)&&c.custom_values&&typeof c.custom_values==='object'&&!Array.isArray(c.custom_values),'选项配置无效');
  for(const [key,b] of Object.entries(c.colors??{})){ensure(lib.variables.some(v=>v.id===key),'色彩参数不存在');validateBinding(b,key);}
  for(const [key,list] of Object.entries(c.selections)){
   const v=lib.variables.find(v=>v.id===key);
   ensure(v&&Array.isArray(list)&&(v.selection_type==='multi'||list.length<=1)&&new Set(list).size===list.length&&(list.length===1||!list.includes(original))&&list.every(i=>i===original||v.options.some(o=>o.id===i)),'无效的变量或选项引用：'+key);
   ensure(list.length<=1||!v.options.some(o=>o.exclusive_all&&list.includes(o.id)),'选项不能与同组其他属性并用：'+v.name);
  }
  for(const v of lib.variables.filter(x=>x.exclusiveSlots)){const slots=v.options.filter(o=>c.selections[v.id]?.includes(o.id)&&o.slot).map(o=>o.slot);ensure(new Set(slots).size===slots.length,'同一属性有互斥选项：'+v.name);}
  for(const [key,t] of Object.entries(c.custom_values)){const v=lib.variables.find(v=>v.id===key);ensure(v?.allow_custom&&typeof t==='string','无效的自定义参数：'+key);if(v.number&&t.trim())ensure(Number.isFinite(Number(t))&&Number(t)>=v.number.min&&Number(t)<=v.number.max,'数值越界：'+v.name);}
 }

// Rebase unchanged attributes when the user chooses another foundation. Explicit local edits survive.
export function changeFoundation(lib:Library,choice:Choice,variable:Variable,nextIds:string[],preset?:Preset):Choice{
 const next=fromPreset(choice),before=variable.options.find(o=>choice.selections[variable.id]?.includes(o.id));
 const after=variable.options.find(o=>nextIds.includes(o.id));
 if(!before?.defaults)return next;
 const presetMatches=before.id===preset?.selections[variable.id]?.[0];
 for(const [key,defaults] of Object.entries(before.defaults)){
  const picked=next.selections[key];if(!picked||!picked.length||next.custom_values[key]!==undefined||picked.includes(original))continue;
  const previous=(presetMatches?preset?.selections[key]:undefined)??defaults;
  if(picked.length===previous.length&&picked.every(i=>previous.includes(i))){delete next.selections[key];continue;}
  const field=lib.variables.find(v=>v.id===key);
  if(!field?.exclusiveSlots)continue;
  const slot=(id:string)=>field.options.find(o=>o.id===id)?.slot??id;
  const retained=new Set([...picked.filter(i=>!previous.includes(i)),...previous.filter(i=>!picked.includes(i))].map(slot));
  next.selections[key]=[...(after?.defaults?.[key]??[]).filter(i=>!retained.has(slot(i))),...picked.filter(i=>retained.has(slot(i)))];
 }
 return next;
}
