import type {ReadRequest,ReadResult,ReadOutputs,Discussion} from './global-agent';
import type {AgentPlan,DirectorUndoPreview,DirectorUndoReceipt,TxResult,TransactionPreview,TransactionReceipt} from './global-agent-g2';

export interface InstalledAgentOpen {
 sessionId:string;scopeRevision:number;capability:'local-rules';generation:'BLOCKED_MAPPING';
 role?:{id:string;version:string;name:string;brief?:string;guidance?:string[];ready:boolean;readTools:string[];missingTools:string[]};
 plan?:AgentPlan;planName?:string;unsupported:string[];canApply:boolean;
}
export interface InstalledAgentCalls {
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

