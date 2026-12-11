import type {JobBridge} from './jobs';
import type {Job} from '../shared/types';
import type {ExecutionAction,FrozenAsset} from '../shared/p06-execution';

export const historyFields=['jobIdentity','attemptIdentity','frozenOrigin','frozenText','frozenImages','sentText','sentImages'] as const;
export type HistoryField=typeof historyFields[number];
export interface HistoryAccess {
 fields:readonly HistoryField[];
 images:(layer:'sentImages'|'frozenImages',asset:FrozenAsset)=>boolean;
 ordinal:boolean;role:boolean;count:boolean;coverage:boolean;evidenceRef:boolean;
}
// Registered by the isolated build, never by a workbench message. No real provider has an authorized free route here.
export interface ExecutionAdapter {
 readonly domain:string;readonly revision:number;readonly bridge:JobBridge;
 model(stage:string):string|undefined;
 allow(action:ExecutionAction,stage:string,assetIds:readonly string[]):boolean;
 history(job:Job):HistoryAccess|undefined;
}
export const executionAdapter:ExecutionAdapter|undefined=undefined;
