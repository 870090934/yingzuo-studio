import {projectCategoryTrace,type CategoryPreviewInput} from '../../shared/category-reverse-preview';
export type {CategoryRetryTarget as AttemptTarget} from '../../shared/category-reverse-host';
export type {CategoryDispatchPreview as RunPreview,CategoryBatch as Batch,CategoryAttempt as Attempt} from '../../shared/category-reverse-host';
import {rpc} from '../api';

export interface Output {
  identity?:import('../../shared/category-reverse-actions').CategoryOutputIdentity;
  categoryId:string;
  outputId:string;
  outputRevision:number;
  sourceId?:string;
  sourceName?:string;
  recipe?:{id:string;revision:number;name:string;variables:Record<string,string>};
  text?:string;
  imageUrl?:string;
  previewExpiresAt?:number;
  trace?:ReturnType<typeof projectCategoryTrace>;
  editedCopies?:{revision:number}[];
}

export interface RunReceipt {batchId:string;operationId:string}
let lastIntent=0;
export function newPreviewIntent(){
  lastIntent=Math.max(Date.now(),lastIntent+1);
  return String(lastIntent);
}

export function categoryRequest<T>(request:Record<string,unknown>){
  return rpc<T>('categoryReverse.request',{request});
}

export function previewRequest(sourceAssetId:string,input:CategoryPreviewInput,variables?:Record<string,string>,intentId?:string,models?:import('../../shared/category-reverse-config').CategoryModels,
 options?:Pick<import('../../shared/category-reverse-host').CategorySelection,'recipePack'|'imageRecipeIds'|'allowAutoAspect'>){
  const {categories,globalMode,overrides,includeOverallPrompt,includeElementBreakdown,recipe}=input;
  return categoryRequest<import('../../shared/category-reverse-host').CategoryDispatchPreview>({
    op:'preview',intentId,sourceAssetId,categories,globalMode,overrides,includeOverallPrompt,includeElementBreakdown,models,...options,
    selectedRecipe:includeOverallPrompt&&recipe?{recipeId:recipe.id,revision:recipe.version,variables}:null,
  });
}

const pendingKey='yingzuo.category-reverse-operation.';
const receiptKey='yingzuo.category-reverse-receipt.';

type JournalEntry={operationId:string;op:string;resultRevision?:number};

function pendingScope(key:string){
  const value=localStorage.getItem(key);
  try{return JSON.parse(value??'null')?.scope;}
  catch{return value;}
}

export function receiptOperations(scope:string):JournalEntry[]{
  try{
    const value:unknown=JSON.parse(localStorage.getItem(receiptKey+scope)??'[]');
    return Array.isArray(value)?value.filter(row=>typeof row?.operationId==='string'&&typeof row.op==='string'):[];
  }catch{return [];}
}

export function operationKind(operationId:string){
  try{return (JSON.parse(localStorage.getItem(pendingKey+operationId)??'null') as {op?:string}|null)?.op;}
  catch{return undefined;}
}

export function isDispatchOperation(operationId:string){
  const kind=operationKind(operationId);
  return kind==='start'||kind==='retry-one';
}

export function reconcileDispatch(sourceAssetId:string,operationId:string){
  return categoryRequest<import('../../shared/category-reverse-host').CategoryDispatchReconciliation>({
    op:'reconcile-dispatch',sourceAssetId,operationId,
  });
}

export function rememberReceipt(scope:string,operationId:string,op:string,resultRevision?:unknown){
  try{
    const remaining=receiptOperations(scope).filter(item=>item.operationId!==operationId).slice(0,19);
    const entry:JournalEntry={operationId,op};
    if(typeof resultRevision==='number'&&Number.isSafeInteger(resultRevision)&&resultRevision>0)entry.resultRevision=resultRevision;
    localStorage.setItem(receiptKey+scope,JSON.stringify([entry,...remaining]));
  }catch{/* The authoritative receipt still belongs to the original operation. */}
}
export function pendingOperations(sourceAssetId:string){
  try{
    return Object.keys(localStorage).filter(key=>key.startsWith(pendingKey)&&pendingScope(key)===sourceAssetId)
      .map(key=>key.slice(pendingKey.length));
  }catch{return [];}
}

export function pendingOverallVersion(operationId:string):number|undefined{
  try{return JSON.parse(localStorage.getItem(pendingKey+operationId)??'null')?.resultRevision;}catch{return undefined;}
}

export async function runOperation<T>(sourceAssetId:string,operation:Record<string,unknown>){
  const operationId=crypto.randomUUID();
  const resultRevision=operation.op==='save-overall'&&typeof operation.baseResultRevision==='number'?operation.baseResultRevision+1:operation.resultRevision;
  try{localStorage.setItem(pendingKey+operationId,JSON.stringify({scope:sourceAssetId,op:operation.op,resultRevision}));}
  catch{throw Error('无法保留原操作编号，当前未提交。');}
  let result:T;
  try{result=await categoryRequest<T>({...operation,operationId});}
  catch(error){
    if(error instanceof Error&&'code' in error&&error.code==='CATEGORY_NOT_COMMITTED')clearPending(operationId);
    throw error;
  }
  const op=typeof operation.op==='string'?operation.op:'';
  if(op.endsWith('-overall')||op==='confirm-actions'||op==='undo-actions'){
    const revision=op.endsWith('-overall')&&result&&typeof result==='object'&&'resultRevision' in result?result.resultRevision:undefined;
    rememberReceipt(sourceAssetId,operationId,op,revision);
  }
  clearPending(operationId);
  return result;
}

export function clearPending(operationId:string){
  try{localStorage.removeItem(pendingKey+operationId);}catch{/* 原号可能还可查询，重开时保留待核对出口。 */}
}
