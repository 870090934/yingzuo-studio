import {readDirectorChatSettings,type DirectorChatSettings} from './director-chat';
import {directorReasoningModels} from './director-models';

export const directorConfigOperation='director.config';
export const directorMemoryKinds=['aesthetic','habit','character','effect','work','feedback','recipe'] as const;
export const directorMemoryKindLabels:Record<typeof directorMemoryKinds[number],string>={
 aesthetic:'审美偏好',habit:'创作习惯',character:'人物要求',effect:'视觉效果',work:'满意作品',feedback:'反馈与修改',recipe:'方案与提示词'
};
export type DirectorModule={id:string;version:number;kind:'knowledge'|'skill';scope:'public'|'specialized'|'custom';
 title:string;tags:string[];enabled:boolean;body:string};
export type DirectorMemory={id:string;kind:typeof directorMemoryKinds[number];projectId:string|null;
 agentModel?:string|null;
 title:string;body:string;reference?:{kind:string;id:string;revision:string}};
export type DirectorConfig={format:'yingzuo.director';schema:1;name:string;settings:DirectorChatSettings;
 deniedTools:string[];maxTaskImages:number;modules:DirectorModule[];memories:DirectorMemory[]};
export type DirectorConfigView={revision:number;config:DirectorConfig;versions:{revision:number;time:number;name:string}[]};

function fields(value:unknown,names:string[]){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!names.includes(key)))
  throw Error('导演配置包含未知字段');
 return value as Record<string,unknown>;
}
function string(value:unknown,max:number){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('导演配置中的文字或编号无效');
 return value.trim();
}
function id(value:unknown){
 const key=string(value,120);
 if(!/^[a-z\d_-]+$/i.test(key))throw Error('编号只能使用字母、数字、短线及下划线');
 return key;
}
function version(value:unknown,max=Number.MAX_SAFE_INTEGER){
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1||value>max)throw Error('版本或数量无效');
 return value;
}
function list<T>(value:unknown,max:number,read:(entry:unknown)=>T){
 if(!Array.isArray(value)||value.length>max)throw Error('导演配置中的列表无效或过长');
 return value.map(read);
}
function distinct<T>(values:T[],key:(value:T)=>string){
 if(new Set(values.map(key)).size!==values.length)throw Error('导演配置中有重复编号或标签');
 return values;
}
export function readDirectorModule(value:unknown):DirectorModule{
 const row=fields(value,['id','version','kind','scope','title','tags','enabled','body']);
 if((row.kind!=='knowledge'&&row.kind!=='skill')||
    (row.scope!=='public'&&row.scope!=='specialized'&&row.scope!=='custom')||typeof row.enabled!=='boolean')
  throw Error('专业知识或技能的类型、范围或启用状态无效');
 return {id:id(row.id),version:version(row.version),kind:row.kind,scope:row.scope,title:string(row.title,100),
  tags:distinct(list(row.tags,20,item=>string(item,48)),tag=>tag),enabled:row.enabled,body:string(row.body,24000)};
}
function readMemory(value:unknown):DirectorMemory{
 const row=fields(value,['id','kind','projectId','agentModel','title','body','reference']);
 const kind=directorMemoryKinds.find(kind=>kind===row.kind);
 if(!kind)throw Error('创作记忆类型无效');
 let agentModel:string|null|undefined;
 if(row.agentModel!==undefined&&row.agentModel!==null&&row.agentModel!==''){
  const validModels=new Set<string>(['default',...directorReasoningModels]);
  if(typeof row.agentModel!=='string'||!validModels.has(row.agentModel))throw Error('创作记忆所属 Agent 无效');
  agentModel=row.agentModel;
 }
 const ref=row.reference===undefined?undefined:fields(row.reference,['kind','id','revision']);
 return {id:id(row.id),kind,projectId:row.projectId===null?null:id(row.projectId),
  ...(agentModel?{agentModel}:{}),
  title:string(row.title,100),body:string(row.body,6000),...(ref?{reference:{kind:id(ref.kind),id:id(ref.id),revision:string(ref.revision,160)}}:{})};
}
export function formatAgentMemories(memories:readonly DirectorMemory[],model:string|null|undefined,maxChars=1200):string{
 const key=model??'default';
 const own=memories.filter(m=>m.agentModel===key);
 const shared=memories.filter(m=>!m.agentModel);
 const ordered=[...own,...shared];
 if(!ordered.length)return '';
 const lines:string[]=[];
 let used=0;
 for(const mem of ordered){
  const kindLabel=directorMemoryKindLabels[mem.kind]??mem.kind;
  const tag=mem.agentModel?'专属':'共享';
  const body=mem.body.replace(/\s+/g,' ').trim().slice(0,180);
  const line=`- [${tag}·${kindLabel}] ${mem.title}：${body}`;
  if(used+line.length+1>maxChars)break;
  lines.push(line);
  used+=line.length+1;
 }
 return lines.join('\n');
}
export function readDirectorConfig(value:unknown):DirectorConfig{
 const row=fields(value,['format','schema','name','settings','deniedTools','maxTaskImages','modules','memories']);
 if(row.format!=='yingzuo.director'||row.schema!==1)throw Error('此导演配置版本不受支持');
 const settings=fields(row.settings,['model','effort','budget','instructions','systemPrompt','modelPersonas','personaOverridesBase','autoMemory','includeWorkbench','autoImages','autoSavePlans']);
 return {format:'yingzuo.director',schema:1,name:string(row.name,80),settings:readDirectorChatSettings(settings),
  deniedTools:distinct(list(row.deniedTools,200,id),key=>key),maxTaskImages:version(row.maxTaskImages,99),
  modules:distinct(list(row.modules,160,readDirectorModule),module=>module.id),
  memories:distinct(list(row.memories,300,readMemory),memory=>memory.id)};
}
export function readDirectorModulePack(value:unknown){
 const row=fields(value,['format','schema','modules']);
 if(row.format!=='yingzuo.director.modules'||row.schema!==1)throw Error('此专业模块包版本不受支持');
 return distinct(list(row.modules,160,readDirectorModule),module=>module.id);
}
