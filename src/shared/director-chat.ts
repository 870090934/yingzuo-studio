import {directorReasoningModels,type DirectorReasoningModel} from './director-models.ts';
import type {DirectorConversationView,DirectorProjectScope} from './director-workspace.ts';

export const directorChatOperation='director.chat';
export const directorChatImageLimit=6;
export const directorChatResponseLimit=32_000;
export const directorChatBudgets=[4000,8000,16000,24000] as const;
export const directorChatEfforts=['low','medium','high'] as const;
export const defaultDirectorChatPrompt='你是映作里的创作助手。用用户的语言回答，帮助理解当前画面、参考图片、提示词和拍摄想法。必要时给出具体例子或表格。只根据收到的上下文和图片分析，明确资料缺失，不声称做过未执行的操作。';
export type DirectorChatSettings={
 model:DirectorReasoningModel|null;
 effort:typeof directorChatEfforts[number];
 budget:typeof directorChatBudgets[number];
 instructions:string;
 systemPrompt?:string;
 modelPersonas?:Record<string,string>;
 personaOverridesBase?:boolean;
 autoMemory?:boolean;
 includeWorkbench:boolean;
 workbenchContextMode?:'on-demand'|'always';
 autoImages?:boolean;
 autoSavePlans?:boolean;
};
export type DirectorChatBinding={kind:string;id:string;revision:string};
export type DirectorChatReference=DirectorChatBinding&{name:string;description:string;canAttach?:boolean;roles?:string[];selected?:boolean;focused?:boolean};
export type DirectorContextRow={id:string;module:string;name:string;revision:string;value:string};
export type DirectorContextSnapshot={version:string;rows:DirectorContextRow[]};
export type DirectorContextReport={version?:string;modules:string[];images:DirectorChatReference[];autoImages:boolean};
export const directorImageScopes=['none','primary','references','subject','focused','specified'] as const;
export type DirectorImageScope=typeof directorImageScopes[number];
export type DirectorContextCall={callId:string;arguments:unknown};
export type DirectorChatBudget={estimatedInput:number;limit:number;includedMessages:number;omittedMessages:number;imageCount:number;
 providerUsage?:{inputTokens:number;outputTokens:number;cachedInputTokens?:number}};
export type DirectorToolCall={callId:string;tool:string;args:unknown};
export type DirectorToolActivity={id:string;label:string;status:'running'|'completed'|'failed'};
export type DirectorChange={id:string;label:string;before?:string;after:string};
export type DirectorActionCard={id:string;turnId?:string;title:string;level:2|3|4;changes:DirectorChange[];
 status:'preview'|'applying'|'recorded'|'undone'|'rejected'|'unknown';createdAt?:number;expiresAt:number;canUndo:boolean;
 blocked?:string;quote?:{amount:number;unit:string};taskKey?:{id:string;sourceId?:string};
 receipt?:{label:string;id:string;jobIds?:string[];categorySourceId?:string}};
export type DirectorChatState='generating'|'completed'|'stopped'|'failed'|'interrupted';
export type DirectorChatTarget={projectId:DirectorProjectScope;conversationId:string;expectedRevision:number};
export type DirectorChatRead=DirectorConversationView&{imageJobs?:Record<string,import('./director-image').DirectorImageState>;actions?:DirectorActionCard[];active?:{id:string;text:string;budget:DirectorChatBudget;stopping:boolean;context?:DirectorContextReport;tools?:DirectorToolActivity[]}};
export type DirectorChatStart={op:'send'|'edit'|'regenerate';operationId:string;target?:DirectorChatTarget;
 view?:{assetId?:string;planId?:string;shotIds?:readonly string[]};
 mediaAssetId?:string;
 projectId?:DirectorProjectScope;messageId?:string;text?:string;references:DirectorChatBinding[];images:DirectorChatBinding[];sendImages:boolean};
export type DirectorChatRequest=DirectorChatStart
 |{op:'image-replace';conversationId:string;projectId:DirectorProjectScope;messageId:string}
 |{op:'image-control';conversationId:string;projectId:DirectorProjectScope;messageId:string;operation:'cancel'|'reconcile'}
 |{op:'read';projectId:DirectorProjectScope;conversationId:string}
 |{op:'poll';projectId:DirectorProjectScope;conversationId:string;turnId:string}
 |{op:'context';query?:string}
 |{op:'settings'}
 |{op:'save-settings';settings:DirectorChatSettings}
 |{op:'distill-memory';projectId:DirectorProjectScope;conversationId:string}
 |{op:'stop';projectId:DirectorProjectScope;conversationId:string;turnId:string}
 |({op:'approve-action';actionId:string;selection:string[];maxCost?:number}|{op:'undo-action';actionId:string}|
   {op:'list-tasks';actionId:string}|{op:'task-control';actionId:string;taskId:string;operation:'cancel'|'reconcile'})&
   Pick<DirectorChatTarget,'projectId'|'conversationId'>
 |{op:'asset';id:string};

/** Only a current, explicit request to write into the editor authorizes a direct draft change. */
export function directorPromptTransferIntent(text:string):'append'|'replace'|undefined{
 const input=text.normalize('NFKC').trim();
 if(/[？?]/u.test(input)||/(?:能不能|能否|可不可以|是否|怎么|如何|不要|别|不用|如果|确认后|先别)/u.test(input))return;
 const action='(?:输出|写入?|填[入到进]?|放[入到进]|贴[入到进]?|粘贴|复制|同步|追加|更新|覆盖|替换|应用|发[到给]|送到)';
 const editor='(?:提示词(?:版面|面板|编辑区|区域|输入框|框|栏|里|那里|位置)|(?:当前|本次)?创作编辑(?:区|器)?|工作台(?:的)?(?:创作)?提示词|(?:当前|工作台(?:的)?)?草稿(?:框|区|里|正文)?)';
 const lead='(?:请|麻烦|帮我|给我|直接|现在|就|然后|再|\\s)*';
 const compose='(?:(?:写|生成|整理|优化|改写)[^。！!?；;“”「」]{0,64}提示词[,，\\s]*(?:并且?|然后|再|直接))?';
 const transfer=new RegExp(`^${lead}${compose}${lead}(?:(?:把|将)[^。！!?；;“”「」]{1,64}?)?${action}[^。！!?；;“”「」]{0,22}?${editor}`,'u');
 if(!transfer.test(input))return;
 return /(?:覆盖原|清空原|覆盖.*(?:提示词|创作编辑)|替换.*(?:提示词|创作编辑))/u.test(input)?'replace':'append';
}

export function readDirectorChatSettings(value:unknown):DirectorChatSettings {
 const settings=value as DirectorChatSettings|null;
 if(!settings||!(settings.model===null||directorReasoningModels.includes(settings.model))||
   !directorChatEfforts.includes(settings.effort)||!directorChatBudgets.includes(settings.budget)||
   typeof settings.instructions!=='string'||settings.instructions.length>4000||
   (settings.systemPrompt!==undefined&&(typeof settings.systemPrompt!=='string'||settings.systemPrompt.length>12000))||
   (settings.personaOverridesBase!==undefined&&typeof settings.personaOverridesBase!=='boolean')||
   (settings.autoMemory!==undefined&&typeof settings.autoMemory!=='boolean')||
   typeof settings.includeWorkbench!=='boolean'||
   (settings.workbenchContextMode!==undefined&&settings.workbenchContextMode!=='on-demand'&&settings.workbenchContextMode!=='always')||
   (settings.autoImages!==undefined&&typeof settings.autoImages!=='boolean')||
   (settings.autoSavePlans!==undefined&&typeof settings.autoSavePlans!=='boolean'))
  throw Error('导演对话设置无效');
 let modelPersonas:Record<string,string>|undefined;
 if(settings.modelPersonas!==undefined){
  if(!settings.modelPersonas||typeof settings.modelPersonas!=='object'||Array.isArray(settings.modelPersonas))
   throw Error('分模型人设提示词格式无效');
  const cleaned:Record<string,string>={};
  const validKeys=new Set<string>(['default',...directorReasoningModels]);
  for(const [k,v] of Object.entries(settings.modelPersonas)){
   if(!validKeys.has(k)||typeof v!=='string'||v.length>4000)throw Error('分模型人设提示词包含无效模型或字数超限');
   const trimmed=v.trim();
   if(trimmed)cleaned[k]=trimmed;
  }
  if(Object.keys(cleaned).length)modelPersonas=cleaned;
 }
 return {model:settings.model,effort:settings.effort,budget:settings.budget,
  instructions:settings.instructions.trim(),...(settings.systemPrompt?.trim()?{systemPrompt:settings.systemPrompt.trim()}:{}),
  ...(modelPersonas?{modelPersonas}:{}),
  ...(settings.personaOverridesBase!==undefined?{personaOverridesBase:settings.personaOverridesBase}:{}),
  ...(settings.autoMemory!==undefined?{autoMemory:settings.autoMemory}:{}),
  includeWorkbench:settings.includeWorkbench,
  ...(settings.workbenchContextMode?{workbenchContextMode:settings.workbenchContextMode}:{}),
  autoImages:settings.autoImages!==false,
  ...(settings.autoSavePlans===true?{autoSavePlans:true}:{})};
}
