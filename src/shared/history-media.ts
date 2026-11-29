import {isArchivedReferenceList} from './archived-references';
import type {Snapshot} from './types';

export function historyIdentity(snapshot:Pick<Snapshot,'identity'|'inputs'>|undefined) {
 if(snapshot?.inputs?.identity===false)return {label:'本次明确排除人物',retained:false};
 const identity=snapshot?.identity;
 if(!identity||!isArchivedReferenceList(identity.referenceIds))return {label:'人物选图未记录',retained:false};
 if(!identity.referenceIds.length)return {label:'归档人物选图为空',retained:false};
 return {label:identity.name||'已记录人物资料',retained:true,versionId:identity.versionId,count:identity.referenceIds.length};
}

export type HistoryMediaSlot = {kind:'work'} | {kind:'parent'} | {kind:'archived'|'modification';index:number};

export interface HistoryMediaRequest {
 creationId:string;
 workAssetId:string;
 slot:HistoryMediaSlot;
 thumbnail:boolean;
}

export type HistoryMedia = {status:'available';assetId:string;name:string;url:string} | {status:'unknown'|'unavailable'};
