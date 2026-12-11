import {readDirectorConfig,readDirectorModulePack,type DirectorConfig,type DirectorConfigView} from '../shared/director-config';
import {readDirectorChatSettings,type DirectorChatSettings} from '../shared/director-chat';
import {directorDefinitionKey} from '../shared/director-profiles';
import {readDirectorCatalog} from './director-profiles';
import type {Store} from './store';
import {mergeDirectorImport,readDirectorImport,validDirectorImportId,type DirectorImportResult,type DirectorImportTicket} from '../shared/director-import';

const key='director:config:v1';
const settingsKey='director:chat-settings';
type Version={revision:number;time:number;config:DirectorConfig};
type Ledger={revision:number;versions:Version[];imports?:Record<string,Extract<DirectorImportResult,{state:'applied'}>>};

async function legacySettings(db:Store):Promise<DirectorChatSettings>{
 const saved=(await db.get('meta',settingsKey))?.value;
 if(saved)return readDirectorChatSettings(saved);
 const catalog=await readDirectorCatalog(db),active=directorDefinitionKey(catalog);
 return {model:active?catalog.modelsByVersion?.[active]?.reasoning??null:null,effort:'low',budget:8000,
  instructions:'',includeWorkbench:true,autoImages:true};
}
async function ledger(db:Store):Promise<Ledger|undefined>{
 return (await db.get('meta',key))?.value as Ledger|undefined;
}
export async function readDirectorConfigView(db:Store):Promise<DirectorConfigView>{
 const data=await ledger(db);
 return data?view(data):{revision:0,versions:[],config:{format:'yingzuo.director',schema:1,name:'导演',
  settings:await legacySettings(db),deniedTools:[],maxTaskImages:99,modules:[],memories:[]}};
}
function view(data:Ledger):DirectorConfigView{
 return {revision:data.revision,config:data.versions.at(-1)!.config,
  versions:data.versions.map(row=>({revision:row.revision,time:row.time,name:row.config.name})).reverse()};
}
async function update(db:Store,expected:unknown,change:(current:DirectorConfig,data:Ledger)=>DirectorConfig,ticket?:string){
 const fallback=await readDirectorConfigView(db);
 const record=await db.mutate('meta',key,row=>{
  const data=(row?.value??{revision:0,versions:[{revision:0,time:Date.now(),config:fallback.config}]}) as Ledger;
  if(ticket&&data.imports?.[ticket])return row!;
  if(data.revision!==expected)throw Error('导演配置已更新，请重新读取再保存');
  const current=data.versions.at(-1)?.config??fallback.config;
  const config=readDirectorConfig(change(current,data));
  config.modules=config.modules.map(module=>{
   const previous=current.modules.find(row=>row.id===module.id);
   if(previous&&JSON.stringify(previous)===JSON.stringify({...module,version:previous.version}))return previous;
   const largest=data.versions.reduce((max,row)=>Math.max(max,row.config.modules.find(item=>item.id===module.id)?.version??0),0);
   return {...module,version:Math.max(module.version,largest+1)};
  });
  const unchanged=ticket&&JSON.stringify(config)===JSON.stringify(current);
  const revision=unchanged?data.revision:data.revision+1;
  const imports=ticket?{...data.imports,[ticket]:{state:'applied' as const,revision,modules:config.modules.length}}:data.imports;
  return {id:key,value:{revision,versions:unchanged?data.versions:[...data.versions,{revision,time:Date.now(),config}],imports} satisfies Ledger};
 });
 const stored=record.value as Ledger;
 return {view:view(stored),receipt:ticket?stored.imports?.[ticket]:undefined};
}
export async function applyDirectorImportTicket(db:Store,ticket:DirectorImportTicket):Promise<DirectorImportResult>{
 if(!validDirectorImportId(ticket?.id))throw Error('后台导入编号无效');
 const previous=(await ledger(db))?.imports?.[ticket.id];
 if(previous)return previous;
 const current=await readDirectorConfigView(db);
 let candidate:DirectorConfig;
 try{candidate=mergeDirectorImport(current.config,readDirectorImport(ticket.pack));}
 catch(error){return {state:'rejected',reason:(error as Error).message.slice(0,180)};}
 return (await update(db,current.revision,()=>candidate,ticket.id)).receipt!;
}
export async function saveDirectorChatSettings(db:Store,settings:DirectorChatSettings){
 const current=await readDirectorConfigView(db);
 const next=readDirectorChatSettings({...settings,systemPrompt:current.config.settings.systemPrompt,
  modelPersonas:settings.modelPersonas??current.config.settings.modelPersonas,
  personaOverridesBase:settings.personaOverridesBase??current.config.settings.personaOverridesBase,
  autoMemory:settings.autoMemory??current.config.settings.autoMemory,
  workbenchContextMode:settings.workbenchContextMode??current.config.settings.workbenchContextMode,
  autoImages:settings.autoImages??current.config.settings.autoImages});
 return (await update(db,current.revision,config=>({...config,settings:next}))).view.config.settings;
}
export async function appendAgentMemories(
 db:Store,
 agentModel:string,
 incoming:Array<{kind:import('../shared/director-config').DirectorMemory['kind'];title:string;body:string}>,
):Promise<{added:number;total:number}>{
 if(!incoming.length)return {added:0,total:(await readDirectorConfigView(db)).config.memories.length};
 const current=await readDirectorConfigView(db);
 const existing=current.config.memories;
 const seen=new Set(existing.filter(m=>m.agentModel===agentModel).map(m=>m.title.trim().toLowerCase()));
 const toAdd:import('../shared/director-config').DirectorMemory[]=[];
 for(const item of incoming){
  const title=item.title.trim().slice(0,80);
  const body=item.body.trim().slice(0,600);
  if(!title||!body)continue;
  const norm=title.toLowerCase();
  if(seen.has(norm))continue;
  seen.add(norm);
  toAdd.push({
   id:`mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`,
   kind:item.kind,
   projectId:null,
   agentModel,
   title,
   body,
  });
 }
 if(!toAdd.length)return {added:0,total:existing.length};
 const merged=[...toAdd,...existing].slice(0,300);
 await update(db,current.revision,config=>({...config,memories:merged}));
 return {added:toAdd.length,total:merged.length};
}
export async function directorConfigRequest(db:Store,request:Record<string,unknown>){
 if(request?.op==='read')return readDirectorConfigView(db);
 if(request?.op==='version'){
  const item=(await ledger(db))?.versions.find(row=>row.revision===request.revision);
  if(!item)throw Error('该导演配置版本不存在');
  return item.config;
 }
 if(request?.op==='module-versions'){
  const versions=(await ledger(db))?.versions??[];
  const distinct=new Map<number,{version:number;title:string;time:number}>();
  for(const row of versions){
   const module=row.config.modules.find(item=>item.id===request.id);
   if(module&&!distinct.has(module.version))distinct.set(module.version,{version:module.version,title:module.title,time:row.time});
  }
  return [...distinct.values()].reverse();
 }
 if(request?.op==='restore-module')return (await update(db,request.expectedRevision,(current,data)=>{
  const stored=data.versions.flatMap(row=>row.config.modules)
   .find(module=>module.id===request.id&&module.version===request.version);
  if(!stored)throw Error('该专业模块版本不存在');
  return {...current,modules:[...current.modules.filter(module=>module.id!==stored.id),stored]};
 })).view;
 if(request?.op==='save')return (await update(db,request.expectedRevision,()=>readDirectorConfig(request.config))).view;
 if(request?.op==='restore')return (await update(db,request.expectedRevision,(_,data)=>{
  const item=data.versions.find(row=>row.revision===request.revision);
  if(!item)throw Error('该导演配置版本不存在');
  return item.config;
 })).view;
 if(request?.op==='import-modules'){
  const incoming=readDirectorModulePack(request.pack);
  return (await update(db,request.expectedRevision,current=>{
   if(incoming.some(item=>current.modules.some(row=>row.id===item.id)))throw Error('模块编号已存在，请编辑现有模块或修改导入编号');
   return {...current,modules:[...current.modules,...incoming]};
  })).view;
 }
 throw Error('导演配置操作未登记');
}
