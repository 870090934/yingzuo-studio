import type {AssetMeta} from './types';

export function isClassifiedAsset(asset:AssetMeta){
 return !!(asset as AssetMeta&{categoryReverseMaterial?:unknown}).categoryReverseMaterial;
}

export function canUseAssetReference(asset:AssetMeta,collection?:string){
 return !asset.deletedAt&&(!isClassifiedAsset(asset)||!!asset.classifiedReferenceCollection&&asset.classifiedReferenceCollection===collection);
}

export type CategoryTrack='text'|'image';
export interface CategoryActionSelections {saveAsset:boolean;referenceImage:boolean;adoptParameters:boolean}
export type CategoryAction=keyof CategoryActionSelections;
export interface CategoryActionTarget {targetId:string;targetRevision:number}
export interface CategoryOutputIdentity {
 outputId:string;outputSetId:string;sourceId:string;outputRevision:number;sourceRevision:string|number;
 track:CategoryTrack;callId:string;attemptId:string;
}
export function categoryIdentity(item:CategoryOutputIdentity):CategoryOutputIdentity {
 const {outputId,outputSetId,sourceId,outputRevision,sourceRevision,track,callId,attemptId}=item;
 return {outputId,outputSetId,sourceId,outputRevision,sourceRevision,track,callId,attemptId};
}
export function matchesCategoryIdentity(request:CategoryOutputIdentity|undefined,item:CategoryOutputIdentity){
 return !!request && Object.entries(categoryIdentity(item)).every(([key,value])=>value!==undefined&&request[key as keyof CategoryOutputIdentity]===value);
}
export interface CategoryActionRow extends CategoryOutputIdentity {
 selections:CategoryActionSelections;
 referenceTarget?:CategoryActionTarget;parameterTarget?:CategoryActionTarget&{keys:string[]};
}
export interface CategoryActionAvailability {available:boolean;reason?:string;requiresSave?:boolean}
export interface CategoryActionDiscovery {
 outputId:string;outputRevision:number;track:CategoryTrack;categoryId:string;sourceName?:string;
 actions:Record<CategoryAction,CategoryActionAvailability>;
 referenceTargets:(CategoryActionTarget&{label:string;selectedForSending:boolean})[];
 parameterTargets:(CategoryActionTarget&{ownerId:string;label:string;keys:{key:string;label:string;optionId:string;locked:boolean;reason?:string}[]})[];
}
export interface CategoryActionEffect {
 actionId:string;outputId:string;action:CategoryAction;targetId?:string;targetRevision?:number;key?:string;
 before?:string;after?:string;
 status:'ready'|'already-present'|'blocked'|'conflict';reason?:string;
 mutationGroupId?:string;contributingActionIds?:string[];
}
export interface CategoryActionPreview {
 previewId?:string;previewDigest?:string;rows:CategoryActionEffect[];canConfirm:boolean;issues:string[];
}
export interface CategoryActionReceipt {
 receiptId:string;operationId:string;kind:'confirm'|'undo';rows:CategoryActionEffect[];
}
export interface CategoryActionConfirmation {operationId:string;previewId:string;previewDigest:string}
