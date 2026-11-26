/** In-process isolated G2. A displayed plan cannot issue its own authority. */
export const agentTransactionVersion='g2.1' as const;
export type MappedOwner='camera_variation'|'lighting';
export interface Edit {id:string;owner:string;field:string;instanceId?:string;optionId:string}
export interface AgentPlan {id:string;revision:number;edits:readonly Edit[]}
export interface AgentAuthority {
 workspaceId:string;sessionId:string;scopeRevision:number;expiresAt:number;
 creationKey:string;owners:readonly string[];plan:{id:string;revision:number};
}
/** Issued only by the trusted UI after presenting the exact included set in one preview. */
export interface PlanApproval {token:string;operationId:string}
export interface DiffRow extends Edit {
 before:string[];after:string[];editorBefore:string[];ownerRevision:number;libraryVersion:string;
 ratio?:{before:string;after:string}; editorPreset?:{before:string;after:''};
}
export interface TransactionPreview {
 token:string;planId:string;planRevision:number;draftRevision:number;rows:DiffRow[];excluded:string[];warnings:string[];
}
export interface TransactionReceipt extends TransactionPreview {
 operationId:string;creationKey:string;committedDraftRevision:number;ownerRevisions:Partial<Record<MappedOwner,number>>;
}
export type TxReason='DENIED'|'STALE'|'LOCKED'|'BLOCKED_MAPPING'|'CONFLICT'|'INTERRUPTED';
export type TxResult<T>={ok:true;value:T}|{ok:false;reason:TxReason};
export interface AgentTransactions {
 preview(plan:AgentPlan,excluded?:readonly string[]):Promise<TxResult<TransactionPreview>>;
 apply(request:PlanApproval):Promise<TxResult<TransactionReceipt>>;
 check(operationId:string):Promise<TxResult<TransactionReceipt|null>>;
}
