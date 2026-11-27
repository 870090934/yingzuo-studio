import type {DirectorWorkflow,directorProfessionalContract} from './global-agent-professional/professional-contract';
import type {DirectorModels,DirectorExecutionModel,DirectorReasoningModel} from './director-models';
import type {PreparationImageStage} from './function-bindings';
import type {ReadRequest,ReadResult,ReadOutputs,Discussion} from './global-agent';
import type {AgentPlan,DirectorUndoPreview,DirectorUndoReceipt,TxResult,TransactionPreview,TransactionReceipt} from './global-agent-g2';

export interface InstalledAgentOpen {
 sessionId:string;scopeRevision:number;capability:'local-rules';generation:'BLOCKED_MAPPING';
 role?:{id:string;version:string;name:string;brief?:string;guidance?:string[];ready:boolean;readTools:string[];missingTools:string[]};
 plan?:AgentPlan;planName?:string;unsupported:string[];canApply:boolean;
}
export interface DirectorAdvice {
 status:'advice'|'clarify'|'blocked';advice:string;observations:{location:string;finding:string;basis:'visible'|'user-stated'|'conditional'}[];
 suggestions:{target:string;change:string;criterion:string}[];unknowns:string[];
}
export type ModelEvidence='unchecked'|'unavailable'|'isolated-thread'|'account-reachable';
type ModelReply<T>=({ok:true}&T)|{ok:false;reason:'DENIED'|'STALE'|'BLOCKED_MAPPING'|'UNKNOWN'|'INVALID_OUTPUT'};
export interface DirectorModelDiscovery {
 roleKey:string;revision:number;bindings:DirectorModels;reasoningModels:readonly DirectorReasoningModel[];
 executionModels:DirectorExecutionModel[];evidence:{reasoning:ModelEvidence;execution:ModelEvidence};verifiedResponses:('text'|DirectorWorkflow)[];
 purposes:{read:string[];suggest:'local';apply:'confirmed-plan'|'unavailable';textQuestion:'explicit-confirmation'|'unbound';imageExecution:'BLOCKED_MAPPING'};
 quote:null;
}
export interface InstalledAgentCalls {
 'agent.models.discover':{args:{sessionId:string};result:ModelReply<DirectorModelDiscovery>};
 'agent.models.suggest':{args:{sessionId:string;stage:PreparationImageStage};result:ModelReply<{
   kind:'suggestion';stage:PreparationImageStage;roleKey:string;roleModel:DirectorExecutionModel|null;
   recipe:{id:string;version:number;model:DirectorExecutionModel|null;available:boolean}|null;conflict:boolean;executable:false;quote:null}>};
 'agent.models.probe':{args:{sessionId:string;lane:keyof DirectorModels};result:ModelReply<{
   lane:keyof DirectorModels;model:DirectorReasoningModel|DirectorExecutionModel;status:ModelEvidence;modelExecution:'unverified';quote:null}>};
 'agent.models.professional':{args:{sessionId:string;workflow:DirectorWorkflow};result:ModelReply<{
   workflow:DirectorWorkflow;roleKey:string;contractVersion:string;instructions:string;outputSchema:typeof directorProfessionalContract.roleOutputSchema;
   tools:ReadonlyArray<typeof directorProfessionalContract.tools[number]>;localTargets:typeof directorProfessionalContract.ownerTargets|[];structuredRemote:boolean;structuredStatus:'unmapped'|'unbound'|'validated-reply'|ModelEvidence}>};
 'agent.models.previewQuestion':{args:{sessionId:string;text:string;workflow?:DirectorWorkflow};result:ModelReply<{workflow?:DirectorWorkflow;model:DirectorReasoningModel;text:string;token:string;expires:number}>};
 'agent.models.confirmQuestion':{args:{sessionId:string;token:string};result:ModelReply<{model:DirectorReasoningModel;text:string}|{model:DirectorReasoningModel;workflow:DirectorWorkflow;advice:DirectorAdvice}>};
 'agent.open':{args:{catalogue?:boolean;planId?:string};result:InstalledAgentOpen};
 'agent.read':{args:{sessionId:string;request:ReadRequest};result:ReadResult<ReadOutputs[keyof ReadOutputs]>};
 'agent.discuss':{args:{sessionId:string;userText:string};result:ReadResult<Discussion>};
 'agent.preview':{args:{sessionId:string;excluded?:readonly string[]};result:TxResult<TransactionPreview>};
 'agent.confirm':{args:{sessionId:string;token:string;operationId:string};result:TxResult<TransactionReceipt>};
 'agent.check':{args:{sessionId:string;operationId:string};result:TxResult<TransactionReceipt|null>};
 'agent.undoPreview':{args:{sessionId:string;originalOperationId:string};result:TxResult<DirectorUndoPreview>};
 'agent.undoConfirm':{args:{sessionId:string;originalOperationId:string;operationId:string;token:string};result:TxResult<DirectorUndoReceipt>};
 'agent.undoCheck':{args:{sessionId:string;operationId:string};result:TxResult<DirectorUndoReceipt|null>};
 'agent.close':{args:{sessionId:string};result:true|{ok:false;reason:'DENIED'}};
}

