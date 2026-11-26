import {generationScene,renderGenerationPrompt,snapshotReferences} from '../shared/domain';
import {measureShotBudget,type BudgetImage,type ShotBudget} from '../shared/prompt-budget';
import {LOCAL_IMAGE_BYTES,type Snapshot} from '../shared/types';
import {normalizeImage} from './image-format';
import {frozenImageBlobs,verifyFrozenSend} from './look-generation';
import type {Store} from './store';

export function jobScene(snapshot:Snapshot,reversePrompt?:string){
 if(snapshot.inputs?.recipe===false)return '';
 if(snapshot.generationRecipe)return snapshot.prompt;
 return [reversePrompt,snapshot.prompt].filter(Boolean).join('\n\n');
}

/** Same positional roles as the workbench upload, including additional identities and edit references. */
function orderedRoles(s:Snapshot,ids:string[]):BudgetImage['role'][]{
 if(s.frozenLook)return s.frozenLook.attachments.map(a=>a.role==='identity'?'identity':'source');
 const inputs=s.inputs;
 const sourceId=(inputs?inputs.source:s.mode==='reference')?s.sourceId:undefined;
 const sourceCount=inputs?.source&&s.sourceId?1+(inputs.extraSourceIds?.length??0):0;
 const processed=(inputs?.decompose?(inputs.decomposeId?1:0)+(inputs.extraDecomposeIds?.length??0):0)
  +(inputs?.white?(inputs.whiteId?1:0)+(inputs.extraWhiteIds?.length??0):0)+Number(!!(inputs?.sketch&&inputs.sketchId));
 const editsStart=ids.length-(s.modificationReferences?.length??0);
 return ids.map((id,index)=>index<sourceCount+processed||index===0&&id===sourceId||index>=editsStart?'source':'identity');
}
export interface BudgetOptions {index?:number;reversePrompt?:string;attemptId?:string}
export async function prepareBudget(db:Store,snapshot:Snapshot,options:BudgetOptions,normalize?:(blob:Blob)=>Promise<Blob>){
 const index=options.index??(snapshot.storyboard?snapshot.storyboard.position-1:0);
 const scene=generationScene(snapshot,jobScene(snapshot,options.reversePrompt),index);
 const prompt=renderGenerationPrompt(snapshot,scene,index);
 await verifyFrozenSend(snapshot,prompt);
 const ids=snapshotReferences(snapshot),roles=orderedRoles(snapshot,ids);
 const frozen=snapshot.frozenLook?await frozenImageBlobs(db,snapshot.frozenLook):undefined;
 const images:BudgetImage[]=[],blobs:(Blob|undefined)[]=[];
 for(const [i,assetId] of ids.entries()){
  let blob=frozen?.[i]??(await db.get('images',assetId))?.blob;
  if(blob&&normalize&&blob.size<=LOCAL_IMAGE_BYTES)blob=await normalize(blob);
  images.push({assetId,role:roles[i],actualByteLengthOrUnknown:blob?.size??null});blobs.push(blob);
 }
 const {report,envelope}=await measureShotBudget(snapshot,prompt,images,index,options.attemptId);
 return {report,envelope,prompt,blobs};
}
export async function inspectFrozenBudget(db:Store,snapshot:Snapshot,options:BudgetOptions={}):Promise<ShotBudget>{
 return (await prepareBudget(db,snapshot,options,normalizeImage)).report;
}
export function requireLocalBudget(report:ShotBudget){
 if(report.outcome==='incomplete')throw Error('参考图片已丢失，请重新选择或从备份恢复');
 const first=report.violations[0];
 if(first)throw Error(`提示词或图片超过本地限制（${report.shotId} · ${first.stage}${first.ordinal?' · 第'+first.ordinal+'张图':''}）：${first.actual} / ${first.max} ${first.unit}。请编辑后重新预览。`);
}
