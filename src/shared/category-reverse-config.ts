import {CATEGORY_GROUPS} from './category-reverse-preview';
import {isStructuralCategory} from './category-reverse-recipes';
import {EVOLINK_MODELS,evolinkOptions,type EvolinkOptions} from './evolink';

export const categoryItems=CATEGORY_GROUPS.flatMap(group=>[...group.items]);
export const categoryReferenceLibraries:Record<string,string>={...Object.fromEntries(categoryItems.map(item=>[item.id,item.name+'参考'])),decompose:'拆解参考'};
export const categoryName=(id:string)=>id==='decompose'?'元素拆解':categoryItems.find(item=>item.id===id)?.name;
export const textModels={codex:'Codex 默认文字模型','gemini-4-neon':'Gemini 4 Neon（EvoLink API）'} as const;
export type CategoryModels={text:keyof typeof textModels;image:'codex'|EvolinkOptions['model']};
export type CategoryPromptSettings=Record<string,{text?:string;image?:string}>;

export function readCategoryModels(value:unknown):CategoryModels{
 const model=value as CategoryModels|undefined;
 if(!model||!Object.hasOwn(textModels,model.text)||model.image!=='codex'&&!EVOLINK_MODELS.some(item=>item.id===model.image))
  throw Error('请选择已登记的分类反推模型');
 return {text:model.text,image:model.image};
}

export function defaultPreparationImageOptions(base?:EvolinkOptions):EvolinkOptions{
 const current=evolinkOptions(base);
 const selected=EVOLINK_MODELS.find(row=>row.id===current.model)??EVOLINK_MODELS[0];
 const defaultPrepResolution=(selected.resolutions as readonly string[]).includes('1K')?'1K':selected.resolutions[0];
 return {...current,resolution:defaultPrepResolution};
}

export function categoryImageOptions(
 model:CategoryModels['image'],
 prefs?:EvolinkOptions,
 functionDefaults?:Partial<Record<'decompose'|'white'|'sketch',EvolinkOptions>>,
 stage?:'decompose'|'white'|'sketch',
){
 if(model==='codex')return;
 const bound=(stage&&functionDefaults?.[stage])||functionDefaults?.white||functionDefaults?.decompose||functionDefaults?.sketch;
 if(bound&&bound.model===model)return evolinkOptions(bound);
 const selected=EVOLINK_MODELS.find(row=>row.id===model)!;
 const current=evolinkOptions(bound??prefs);
 const defaultPrepResolution=(selected.resolutions as readonly string[]).includes('1K')?'1K':selected.resolutions[0];
 return {...current,model,resolution:defaultPrepResolution};
}

export function cleanCategoryPrompts(value:unknown):CategoryPromptSettings{
 if(value===undefined)return {};
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('分类提示词格式无效');
 const result:CategoryPromptSettings={};
 for(const [id,pair] of Object.entries(value)){
  if(!categoryItems.some(item=>item.id===id)||isStructuralCategory(id)||!pair||typeof pair!=='object'||Array.isArray(pair))
   throw Error('分类提示词归属无效');
  const row:CategoryPromptSettings[string]={};
  for(const [track,text] of Object.entries(pair)){
   if(track!=='text'&&track!=='image'||typeof text!=='string'||!text.trim()||text.length>24000)throw Error('分类提示词须填写正文且最多 24000 字');
   row[track]=text.trim();
  }
  if(Object.keys(row).length)result[id]=row;
 }
 return result;
}
