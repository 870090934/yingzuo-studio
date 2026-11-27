import type {AssetMeta} from './types';

export function isClassifiedAsset(asset:AssetMeta){
 return !!(asset as AssetMeta&{categoryReverseMaterial?:unknown}).categoryReverseMaterial;
}

export type CategoryTrack='text'|'image';
export interface CategoryActionSelections {saveAsset:boolean;referenceImage:boolean;adoptParameters:boolean}
export type CategoryAction=keyof CategoryActionSelections;
export interface CategoryActionTarget {targetId:string;targetRevision:number}
export interface CategoryActionRow {
 outputSetId:string;outputId:string;outputRevision:number;track:CategoryTrack;selections:CategoryActionSelections;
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
