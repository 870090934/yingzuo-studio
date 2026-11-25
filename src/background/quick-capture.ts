import type {CreateRequest,PreparationKind} from '../shared/types';
import {generationInputMasks,normalizeOutputs} from '../shared/preparation';

type CaptureOptions=Pick<CreateRequest,'provider'|'characterId'|'reverseTemplateId'|'mode'|'ratio'|'count'|'batch'|'variables'|'preserveFrom'|'modifications'|'modificationReferences'|'inputs'|'prompt'>&{outputs?:PreparationKind[]};
/** Read the extension frame through runtime messaging, never website postMessage data. */
export async function currentCaptureOptions(target:string,kind:'quick'|'reverse',workbenchAvailable:boolean):Promise<CaptureOptions>{
 if(!workbenchAvailable)return {};
 let clearTimer=()=>{};
 let response:any;
 // runtime messaging reaches extension frames; tabs.sendMessage only targets content scripts.
 try{response=await Promise.race([chrome.runtime.sendMessage({portraitStudio:1,event:'quick-capture-settings',kind,target}),new Promise<undefined>(resolve=>{const timer=setTimeout(resolve,2000);clearTimer=()=>clearTimeout(timer);})]);}catch{/* A stale frame must not silently fall back to saved preferences. */}finally{clearTimer();}
 if(response?.portraitStudio!==1||response.quickCapture!==true){if(workbenchAvailable)throw new Error('当前网页工作台未响应，请重新打开工作台后再生成，避免使用旧设置');return {};}
 if(!response.ok)throw new Error(response.error||'当前工作台设置尚未就绪，请稍后重试');
 const value=response.settings;if(!value||typeof value!=='object')throw new Error('当前工作台设置无效，请重新打开后重试');
 const inputs=value.inputs===undefined?undefined:generationInputMasks(value.inputs,value.mode);
 const attach=kind==='quick'&&inputs?.includePanelPrompt&&typeof value.panelPrompt==='string';
 return {provider:value.provider,characterId:value.characterId,reverseTemplateId:value.reverseTemplateId,mode:value.mode,ratio:value.ratio,count:value.count,batch:value.batch,variables:value.variables,preserveFrom:value.preserveFrom,modifications:value.modifications,modificationReferences:value.modificationReferences,inputs,...(attach?{prompt:value.panelPrompt}:{}),outputs:value.outputs===undefined?undefined:normalizeOutputs(value.outputs)};
}
