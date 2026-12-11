import {readDirectorConfig,readDirectorModulePack,type DirectorConfig,type DirectorModule} from './director-config';

export const directorImportLimit=512*1024;
export type DirectorImportPackage=DirectorConfig|{format:'yingzuo.director.modules';schema:1;modules:DirectorModule[]};
export type DirectorImportTicket={id:string;submittedAt:number;pack:DirectorImportPackage};
export type DirectorImportResult={state:'applied';revision:number;modules:number}|{state:'rejected';reason:string};
export const validDirectorImportId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);

export function readDirectorImport(value:unknown):DirectorImportPackage{
 if(value&&typeof value==='object'&&'format'in value&&value.format==='yingzuo.director.modules'){
  const modules=readDirectorModulePack(value);
  if(!modules.length)throw Error('专业模块包没有可导入的模块');
  return {format:'yingzuo.director.modules',schema:1,modules};
 }
 const config=readDirectorConfig(value);
 if(!config.settings.systemPrompt&&!config.modules.length)throw Error('配置包没有系统提示词或专业模块');
 return config;
}

function sameModule(a:DirectorModule|undefined,b:DirectorModule){
 return !!a&&JSON.stringify({...a,version:b.version})===JSON.stringify(b);
}

/** Import content over the saved local settings. Keep existing modules, even on ID collision. */
export function mergeDirectorImport(base:DirectorConfig,source:DirectorImportPackage){
 const modules=new Map(base.modules.map(row=>[row.id,row]));
 for(const incoming of source.modules){
  let row=incoming,suffix=1;
  while(modules.has(row.id)&&!sameModule(modules.get(row.id),row)){
   const tail='-import'+(suffix===1?'':'-'+suffix);
   row={...incoming,id:incoming.id.slice(0,120-tail.length)+tail};
   suffix++;
  }
  if(!modules.has(row.id))modules.set(row.id,row);
 }
 const patch=source.format==='yingzuo.director'&&source.settings.systemPrompt?
  {name:source.name,settings:{...base.settings,systemPrompt:source.settings.systemPrompt}}:{};
 return readDirectorConfig({...base,...patch,modules:[...modules.values()]});
}

export function readDirectorImportResult(value:unknown):DirectorImportResult{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('后台导入回执格式无效');
 const row=value as Record<string,unknown>;
 if(row.state==='applied'&&Object.keys(row).length===3&&typeof row.revision==='number'&&Number.isSafeInteger(row.revision)&&row.revision>=0&&
    typeof row.modules==='number'&&Number.isSafeInteger(row.modules)&&row.modules>=0&&row.modules<=160)
  return {state:row.state,revision:row.revision,modules:row.modules};
 if(row.state==='rejected'&&Object.keys(row).length===2&&typeof row.reason==='string'&&row.reason.length>0&&row.reason.length<=180)
  return {state:row.state,reason:row.reason};
 throw Error('后台导入回执格式无效');
}
