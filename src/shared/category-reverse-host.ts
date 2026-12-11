import type {CategoryOutputMode} from './category-reverse-preview';

export type CategoryTrack = 'text' | 'image';
export interface CategorySelection {
 sourceAssetId: string;
 categories: string[];
 globalMode: CategoryOutputMode;
 overrides: Record<string,CategoryOutputMode>;
 includeOverallPrompt: boolean;
 includeElementBreakdown?:boolean;
 recipePack?:'1.0';
 imageRecipeIds?:Record<string,string[]>;
 allowAutoAspect?:boolean;
 models?:import('./category-reverse-config').CategoryModels;
 selectedRecipe?: {recipeId:string; revision:number; variables?:Record<string,string>} | null;
}
export interface CategoryDispatchPreview {
 previewId:string;
 previewDigest:string;
 canDispatch:boolean;
 issues:string[];
 rows:{id:string;mode:CategoryOutputMode;explicit:boolean;available:boolean;reason:string;plannedCalls:number|null}[];
 totalCost:number|null;
 unit:string|null;
 codexOnly?:true;
}
export interface CategoryAttempt {
 callId:string; attemptId:string; track:CategoryTrack;
 state:'queued'|'running'|'failed'|'succeeded'|'cancelled'|'pendingCheck';
 quoted:number|null; charged:number|null; unit:string; error?:string; outputId?:string;
 cancelRequested?:boolean;
 preset?:import('./category-reverse-recipes').CategoryRecipeStamp;
 measurement?:'missing'|'pending'|'confirmed';
}
export interface CategoryRetryTarget {batchId:string;childId:string;callId:string;previousAttemptId:string;track:CategoryTrack}
export interface CategoryChild {
 childId:string; categoryId:string; branchId?:string; outputSetId:string; attempts:CategoryAttempt[];
}
export interface CategoryBatch {
 batchId:string; sourceAssetId:string; createdAt:number; children:CategoryChild[]; revision?:number;
}
export interface CategoryBatchChange {sourceAssetId:string;batchId:string;created?:true}
export interface LegacyReverseHistory {
 jobId:string; sourceId:string; updatedAt?:number; text?:string;
 recipe?:{name?:string;revision?:number};
 sections:{label:string;value:string}[]; variant?:string;
}
export interface CategoryHistory {jobs:LegacyReverseHistory[];batches:CategoryBatch[]}
export interface RecentReverseSource {id:string;usedAt:number}
export type CategoryDispatchReconciliation =
 | {state:'committed';batch:CategoryBatch}
 | {state:'dispatching'|'not-committed'|'unavailable'};
export type CategoryDispatchRequest =
 | ({op:'preview';intentId?:string} & CategorySelection)
 | {op:'invalidate-preview';intentId:string}
 | {op:'history';sourceAssetId:string;includeLegacy?:boolean}
 | {op:'batch-read';sourceAssetId:string;batchId:string}
 | {op:'recent-sources'}
 | {op:'text-library';categoryId:string}
 | {op:'start';previewId:string;previewDigest:string;operationId:string}
 | {op:'query-operation';operationId:string;sourceAssetId?:string}
 | {op:'reconcile-dispatch';operationId:string;sourceAssetId:string}
 | {op:'list';sourceAssetId:string}
 | {op:'check'|'cancel';batchId:string;childId:string;attemptId:string}
 | ({op:'preview-retry-one';intentId?:string} & CategoryRetryTarget)
 | {op:'invalidate-retry-preview';intentId:string}
 | ({op:'retry-one';previewDigest:string;operationId:string} & CategoryRetryTarget)
 | {op:'output-read';outputId:string;outputRevision:number;sourceAssetId:string;identity?:import('./category-reverse-actions').CategoryOutputIdentity;segment?:'originalInstruction'|'submittedPrompt'|'returnedDescription';purpose?:'view'|'copy'|'save-with-asset';image?:'thumbnail'|'omit'};
