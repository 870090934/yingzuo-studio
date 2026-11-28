import type {CategoryOutputMode} from './category-reverse-preview';

export type CategoryTrack = 'text' | 'image';
export interface CategorySelection {
 sourceAssetId: string;
 categories: string[];
 globalMode: CategoryOutputMode;
 overrides: Record<string,CategoryOutputMode>;
 includeOverallPrompt: boolean;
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
}
export interface CategoryAttempt {
 callId:string; attemptId:string; track:CategoryTrack;
 state:'queued'|'running'|'failed'|'succeeded'|'cancelled'|'pendingCheck';
 quoted:number; charged:number|null; unit:string; error?:string; outputId?:string;
 cancelRequested?:boolean;
 measurement?:'missing'|'pending'|'confirmed';
}
export interface CategoryRetryTarget {batchId:string;childId:string;callId:string;previousAttemptId:string;track:CategoryTrack}
export interface CategoryChild {
 childId:string; categoryId:string; outputSetId:string; attempts:CategoryAttempt[];
}
export interface CategoryBatch {
 batchId:string; sourceAssetId:string; createdAt:number; children:CategoryChild[];
}
export interface LegacyReverseHistory {
 jobId:string; sourceId:string; updatedAt?:number; text?:string;
 recipe?:{name?:string;revision?:number};
 sections:{label:string;value:string}[]; variant?:string;
}
export interface CategoryHistory {jobs:LegacyReverseHistory[];batches:CategoryBatch[]}
export type CategoryDispatchRequest =
 | ({op:'preview';intentId?:string} & CategorySelection)
 | {op:'invalidate-preview';intentId:string}
 | {op:'history';sourceAssetId:string}
 | {op:'start';previewId:string;previewDigest:string;operationId:string}
 | {op:'query-operation';operationId:string;sourceAssetId?:string}
 | {op:'list';sourceAssetId:string}
 | {op:'check'|'cancel';batchId:string;childId:string;attemptId:string}
 | ({op:'preview-retry-one';intentId?:string} & CategoryRetryTarget)
 | {op:'invalidate-retry-preview';intentId:string}
 | ({op:'retry-one';previewDigest:string;operationId:string} & CategoryRetryTarget)
 | {op:'output-read';outputId:string;outputRevision:number;sourceAssetId:string;identity?:import('./category-reverse-actions').CategoryOutputIdentity;segment?:'originalInstruction'|'submittedPrompt'|'returnedDescription';purpose?:'view'|'copy'|'save-with-asset'};
