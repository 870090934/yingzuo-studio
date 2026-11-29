export type HistoryMediaSlot = {kind:'work'} | {kind:'parent'} | {kind:'archived'|'modification';index:number};

export interface HistoryMediaRequest {
 creationId:string;
 workAssetId:string;
 slot:HistoryMediaSlot;
 thumbnail:boolean;
}

export type HistoryMedia = {status:'available';assetId:string;name:string;url:string} | {status:'unknown'|'unavailable'};
