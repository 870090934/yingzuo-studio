import {photographyLibraries,type SavedParameters} from './parameter-catalog';
import {validateChoice,type Choice,type Library} from './configurator';

export type ModuleSelection={id:string;libraryVersion:string;preset:string;choice:Choice;text?:string};
export type PhotographyRegistry=Readonly<Record<string,Library>>;
// Covers the combined UTF-8 payload (including inline recipe data), independently of module count.
export const maxPhotographyBytes=1024*1024;
export const photographyReviewNote='部分摄影参数已失效，应用前需复核。';
export const paletteReviewNote='采用色板仅保留历史快照，待复核。';
export function approvedLibraries(records:SavedParameters[]):PhotographyRegistry{
 const registry={...photographyLibraries};
 for(const record of records){
  if(Object.hasOwn(registry,record.id)&&record.config.library)registry[record.id]=record.config.library;
 }
 return registry;
}
export function checkPhotographyBatch(rows:unknown,registry:PhotographyRegistry):void{
 if(!Array.isArray(rows)||!rows.length)throw Error('摄影组合缺少模块');
 if(new TextEncoder().encode(JSON.stringify(rows)).length>maxPhotographyBytes)throw Error('摄影组合数据超过 1 MiB');
 const seen=new Set<string>();
 for(const row of rows){
  if(!row||typeof row.id!=='string'||!Object.hasOwn(registry,row.id)||seen.has(row.id))throw Error('摄影组合含未知或重复模块');
  seen.add(row.id);
 }
}
export function checkModule(row:ModuleSelection,lib:Library){
 if(row.libraryVersion!==lib.version)throw Error(lib.name+'的版本已变化，请重新核对摄影组合');
 if(typeof row.preset!=='string'||row.preset.length>100)throw Error('摄影组合预设编号无效');
 if(row.text!==undefined&&(typeof row.text!=='string'||row.text.length>24000))throw Error('模块提示词快照无效');
 validateChoice(lib,row.choice);
}
export function validatePhotography(plan:{schema:number;modules:ModuleSelection[]},registry:PhotographyRegistry=photographyLibraries){
 if(plan.schema!==1)throw Error('摄影组合版本无效');
 checkPhotographyBatch(plan.modules,registry);
 for(const module of plan.modules)checkModule(module,registry[module.id]);
}
