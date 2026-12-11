import type {Template} from './types';

export const quickRecipeKinds=['generation','reverse','body'] as const;
export type QuickRecipeKind=typeof quickRecipeKinds[number];
export const quickRecipeLabels:Record<QuickRecipeKind,string>={generation:'生图配方',reverse:'反推配方',body:'身材配方'};
export function isQuickRecipeKind(kind:unknown):kind is QuickRecipeKind{
 return quickRecipeKinds.some(value=>value===kind);
}
export function quickRecipeOptions(templates:readonly Template[],kind:QuickRecipeKind){
 return templates.filter(template=>template.deletedAt===undefined&&template.kind===kind).sort((a,b)=>a.sortOrder-b.sortOrder);
}
export type QuickRecipeChoice={enabled:boolean;template?:Pick<Template,'id'|'version'>};
export type QuickRecipeChanges=Partial<Record<QuickRecipeKind,QuickRecipeChoice>>;

export function readQuickRecipeChanges(value:unknown):QuickRecipeChanges{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('快速配置无效');
 const entries=Object.entries(value);
 if(!entries.length||entries.some(([kind])=>!isQuickRecipeKind(kind)))throw Error('快速配置类别无效');
 for(const [,choice] of entries){
  if(!choice||typeof choice.enabled!=='boolean'||choice.enabled&&!choice.template||
     (choice.template&&(typeof choice.template.id!=='string'||!choice.template.id||!Number.isSafeInteger(choice.template.version)||choice.template.version<1)))
   throw Error('请选择有效的配方版本');
 }
 return value as QuickRecipeChanges;
}
