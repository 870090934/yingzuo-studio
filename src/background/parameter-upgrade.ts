import {builtinLibraries, photographyLibraries, workspaceParameterLibraries, type SavedParameters} from '../shared/parameter-catalog';
import {initialConfig,readLibrary,type Library} from '../shared/configurator';
import {type HelpText,type HelpKey,variableHelp,optionHelp,presetHelp} from '../shared/parameter-help';
import legacyLights from '../shared/parameter-libraries/legacy-lighting-prompts.json';
import {checkModule,checkPhotographyBatch} from '../shared/photography-registry';
import type {Template} from '../shared/types';
import type {Store} from './store';

// Only registered workbench owners can provide selectable parameters.
export async function currentProfessionalLibraries(store:Store):Promise<Record<string,Library>>{
 const entries=await Promise.all(Object.entries(workspaceParameterLibraries).map(async ([id,builtin])=>{
  const row=await store.get('meta','parameter-library:'+id);
  const library=(row?.value as SavedParameters|undefined)?.config.library??builtin;
  if(library.library_id!==id)throw Error('专业参数库与当前注册项不一致，请检查库配置');
  return [id,library] as const;
 }));
 return Object.fromEntries(entries);
}

export async function checkCurrentPhotography(store:Store,template?:Template){
 const plan=template?.photography;
 if(!plan)return [];
 if(template.kind!=='generation'||plan.schema!==1)throw Error('摄影组合方案类型或版本无效');
 checkPhotographyBatch(plan.modules,photographyLibraries);
 const guards=plan.modules.map(module=>({
  table:'meta' as const,id:'parameter-library:'+module.id,
  update:(row:{value:unknown}|undefined)=>{
   const library=(row?.value as SavedParameters|undefined)?.config.library??photographyLibraries[module.id];
   checkModule(module,library);
  },
 }));
 await Promise.all(guards.map(async guard=>guard.update(await store.get(guard.table,guard.id))));
 return guards;
}

function fillMissing(target:HelpText,source:HelpText,keys:HelpKey[]){
 for(const k of keys)if(target[k]===undefined&&source[k]!==undefined)target[k]=source[k];
}
export function enrichSavedLibrary(saved:Library,builtin:Library):Library{
 const next=structuredClone(saved);
 next.metadata_version=builtin.metadata_version;next.documentation_version??=builtin.documentation_version;
 next.parameter_guide??=builtin.parameter_guide;
 for(const v of next.variables){
  const standard=builtin.variables.find(x=>x.id===v.id);if(!standard)continue;
  fillMissing(v,standard,variableHelp);
  for(const o of v.options){
   const source=standard.options.find(x=>x.id===o.id);if(!source)continue;
   fillMissing(o,source,optionHelp);
   if(o.preview_image===undefined)o.preview_image=source.preview_image;
   if(o.short_prompt===undefined)o.short_prompt=source.short_prompt;
   if(builtin.library_id==='lighting'&&o.prompt===(legacyLights as Record<string,string>)[o.id])o.prompt=source.prompt;
  }
 }
 for(const p of next.presets){const source=builtin.presets.find(x=>x.id===p.id);if(source)fillMissing(p,source,presetHelp);}
 return readLibrary(next);
}

const bundledDefinitions=new Map<string,string>();
function omitBundledDefinition(record:SavedParameters):SavedParameters&{definition?:'bundled'}{
 const {library,...config}=record.config;
 const builtin=workspaceParameterLibraries[record.id];
 if(!builtin||!library||library.version!==builtin.version)return record;
 let fingerprint=bundledDefinitions.get(record.id);
 if(fingerprint===undefined){
  fingerprint=JSON.stringify(builtin);
  bundledDefinitions.set(record.id,fingerprint);
 }
 if(JSON.stringify(library)!==fingerprint)return record;
 return {...record,config,definition:'bundled'};
}

// Save the original and its enrichment in one transaction. Reply with that same snapshot.
export async function listParameterLibraries(store:Store,compact=false,onUpgrade?:()=>void):Promise<(SavedParameters&{definition?:'bundled'})[]>{
 const db=await store.open();
 let upgraded=false;
 const records=new Map<string,SavedParameters>();
 await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('meta','readwrite'),meta=tx.objectStore('meta');let failure:unknown;
  const prefix='parameter-library:';
  const request=meta.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'));
  request.onsuccess=()=>{try{
   for(const row of request.result){const record=row.value as SavedParameters;records.set(record.id,record);}
   for(const key of new Set([...Object.keys(builtinLibraries),...records.keys()])){
    const record=records.get(key),builtin=builtinLibraries[key],previous=record?.config.library;
    const enrich=!!builtin&&previous?.metadata_version!==builtin.metadata_version;
    if(record?.config.savedFavoritesInitialized&&!enrich)continue;
    const library=enrich&&previous?enrichSavedLibrary(previous,builtin):previous??builtin;
    if(!library)continue;
    if(record&&enrich){
     const backup='parameter-help-backup-v2:'+key,check=meta.get(backup);
     check.onsuccess=()=>{if(!check.result)meta.put({id:backup,value:record});};
    }
    const config=record?.config??initialConfig(library);
    const favorites=config.savedFavoritesInitialized?config.favorites:
     [...new Set([...config.favorites,...library.presets.filter(p=>p.custom).map(p=>p.id)])];
    const value:SavedParameters={id:key,version:(record?.version??0)+1,config:{...config,library,favorites,savedFavoritesInitialized:true}};
    meta.put({id:prefix+key,value});
    records.set(key,value);
    upgraded=true;
   }
  }catch(error){failure=error;tx.abort();}};
  tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure??tx.error);tx.onerror=()=>reject(failure??tx.error);
 });
 if(upgraded)onUpgrade?.();
 const rows=[...records.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return compact?rows.map(omitBundledDefinition):rows;
}
