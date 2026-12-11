import {generationEnvelope} from './generation-envelope';
import {evolinkOptions,EVOLINK_MODELS,EVOLINK_PROMPT_BYTES,evolinkPromptCodePoints} from './evolink';
import {MAX_VISUAL_INPUTS,MAX_PROMPT_LENGTH,MAX_COMPOSITION_LENGTH,LOCAL_IMAGE_BYTES,type NativeImage,type Snapshot} from './types';
import type {ImagePromptCompilation} from './image-prompt-compiler';

export function measureText(text:string){
 return {utf16CodeUnits:text.length,unicodeCodePoints:[...text].length,utf8Bytes:new TextEncoder().encode(text).length};
}
type Measured=ReturnType<typeof measureText>;
type Unit=keyof Measured|'images'|'imageBytes';
type Stage='draft-composition'|'compiled-prompt'|'native-request'|'evolink-envelope'|'codex-envelope'|'web-envelope';
type Limit={stage:Stage;unit:Unit;max:number};
export interface BudgetImage {assetId:string;role:NativeImage['role'];actualByteLengthOrUnknown:number|null}
export interface ShotBudget {
 shotId:string;selectedProvider:string;selectedModelOrUnknown:string;ratio:string;stage:Stage;promptDigest:string;
 selectedResolution?:string;
 measured:Measured;provisional:boolean;applicableLocalLimits:Limit[];
 stages:{stage:Stage;measured:Measured;applicableLocalLimits:Limit[]}[];
 orderedImages:(BudgetImage&{ordinal:number;applicableLocalLimit:number})[];
 outcome:'within-local-limits'|'incomplete'|'overflow';violations:(Limit&{actual:number;ordinal?:number})[];unknowns:string[];
 compilation?:ImagePromptCompilation;
}
export async function measureShotBudget(snapshot:Snapshot,compiled:string,images:readonly BudgetImage[],index=0,attemptId?:string){
 const provider=snapshot.provider??'codex';
 const options=provider==='evolink'?evolinkOptions(snapshot.evolink):undefined;
 const model=options?EVOLINK_MODELS.find(m=>m.id===options.model)!:undefined;
 const stage=provider==='chatgpt'?'web-envelope':provider==='evolink'?'evolink-envelope':'codex-envelope';
 const envelope=generationEnvelope(provider,compiled,[...images],snapshot.ratio,attemptId);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(envelope));
 const promptDigest=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 const report:ShotBudget={shotId:snapshot.storyboard?.shot.id??'image-'+(index+1),selectedProvider:provider,selectedModelOrUnknown:model?.id??'UNKNOWN',
  ...(options?{selectedResolution:options.resolution}:{}),
  ratio:snapshot.ratio,stage,promptDigest,measured:measureText(envelope),provisional:provider==='chatgpt'&&!attemptId,
  applicableLocalLimits:[],stages:[],orderedImages:[],outcome:'within-local-limits',violations:[],
  unknowns:['远端 tokenizer、实际接收结果与费用未知']};
 function layer(stage:Stage,measured:Measured,limits:Partial<Record<Unit,number>>){
  const applicableLocalLimits:Limit[]=[];
  for(const [key,max] of Object.entries(limits)){
   const unit=key as Unit,rule={stage,unit,max};
   applicableLocalLimits.push(rule);
   if(unit==='imageBytes'){
    images.forEach((img,i)=>{const actual=img.actualByteLengthOrUnknown;if(actual!==null&&actual>max)report.violations.push({...rule,actual,ordinal:i+1});});
   }else{
    const actual=unit==='images'?images.length:measured[unit];
    if(actual>max)report.violations.push({...rule,actual});
   }
  }
  report.applicableLocalLimits.push(...applicableLocalLimits);
  report.stages.push({stage,measured,applicableLocalLimits});
 }
 layer('draft-composition',measureText(snapshot.prompt),{utf16CodeUnits:MAX_COMPOSITION_LENGTH});
 const requestMetrics=measureText(compiled);
 layer('compiled-prompt',requestMetrics,{utf16CodeUnits:MAX_PROMPT_LENGTH});
 if(provider!=='chatgpt')layer('native-request',requestMetrics,{utf16CodeUnits:MAX_PROMPT_LENGTH,images:MAX_VISUAL_INPUTS,imageBytes:LOCAL_IMAGE_BYTES});
 layer(stage,report.measured,model?{unicodeCodePoints:evolinkPromptCodePoints(model.id),utf8Bytes:EVOLINK_PROMPT_BYTES,images:model.maxImages,imageBytes:model.maxImageBytes}:
  provider==='chatgpt'?{images:MAX_VISUAL_INPUTS,imageBytes:LOCAL_IMAGE_BYTES}:{});
 report.orderedImages=images.map((image,i)=>({...image,ordinal:i+1,applicableLocalLimit:model?.maxImageBytes??LOCAL_IMAGE_BYTES}));
 const missing=images.some(image=>image.actualByteLengthOrUnknown===null);
 if(missing)report.unknowns.push('参考图缺失，无法核验逐图字节数');
 if(report.provisional)report.unknowns.push('网页任务编号待分配，当前包装长度为预览值');
 report.outcome=report.violations.length?'overflow':missing?'incomplete':'within-local-limits';
 return {report,envelope};
}
