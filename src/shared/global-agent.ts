/** G1 in-process contract. Scope and the current plan are supplied by the host. */
export const globalAgentVersion = 'g1.1' as const;
export interface VersionRef { id:string; revision:string }
export interface DiscussionPlan { id:string; revision:number }
export interface DiscussionInput { userText:string; untrusted?:{source:'asset'|'tool';text:string} }
export interface Discussion {
 draftAdvice?:{summary:string;changes:import('./p06-advisory').AdviceChange[]};
 intent:'advice'|'apply_request'|'clarify_plan'|'needs_auth';
 state:'DISCUSSING'|'PREVIEW_ONLY'|'NEEDS_AUTH'; plan?:DiscussionPlan;
}
export interface AssetSummary extends VersionRef { name:string; kind:'portrait'|'source'|'result' }
export interface Capability {
 capabilityId:string; owner:string; domain:string; description:string; operations:readonly string[];
 inputSchema:readonly string[]; outputSchema:string; scopeRequirements:string; revisionBindings:string;
 sideEffects:'none'; authorizationLevel:'discovery'|'scoped'; availability:'available'|'BLOCKED_MAPPING';
 adapterVersion:typeof globalAgentVersion; errorCodes:readonly string[]; testEvidence:string;
}
export interface ReadRequests {
 list_capabilities:{};
 search_cards:{query:string;page?:number};
 read_context:{owners:readonly string[]};
 search_assets:{query:string;types?:readonly AssetSummary['kind'][];page?:number};
 read_asset:{assetRef:VersionRef;purpose:'inspect'|'synthetic-export'};
 search_library:{owner:string;query:string;page?:number};
 read_storyboard:{planRef:VersionRef};
 read_task:{jobId:string};
 read_history:{creationRef:VersionRef};
}
export type ReadRequest = {[K in keyof ReadRequests]:{tool:K}&ReadRequests[K]}[keyof ReadRequests];
export interface Page<T> {items:T[];nextPage:number|null}
export interface ReadOutputs {
 list_capabilities:Capability[];
 search_cards:Page<VersionRef&{name:string;activeVersionId?:string}>;
 read_context:{draft:VersionRef; owners:{id:string;optionIds:string[];locks:string[];recordVersion:number}[]};
 search_assets:Page<AssetSummary>;
 read_asset:AssetSummary;
 search_library:Page<{variable:string;id:string;name:string}>&{owner:string;revision:string};
 read_storyboard:{plan:VersionRef;shots:{id:string;purpose:string;ratio?:string}[]};
 read_task:{id:string;status:string;updatedAt:number};
 read_history:{creation:VersionRef;ratio:string;count:number};
}
export type Status='DENIED'|'STALE'|'BLOCKED_MAPPING'|'UNKNOWN';
export type ReadResult<T> = {sessionId:string;scopeRevision:number}&({ok:true;data:T}|{ok:false;code:Status});
export interface AgentSession {
 read<R extends ReadRequest>(request:R):Promise<ReadResult<ReadOutputs[R['tool']]>>;
 discuss(input:DiscussionInput):ReadResult<Discussion>;
}
