import type {ParagraphAction,ParagraphEditor} from './draft-paragraphs';
export type DraftScope=
 | {kind:'single'}
 | {kind:'seriesGlobal';planId:string;planRevision:number}
 | {kind:'seriesShot';planId:string;planRevision:number;shotId:string}
 | {kind:'localEdit';creationId:string;baseAssetId:string};
export interface DraftTarget {draftId:string;scope:DraftScope}
export interface DraftBinding extends DraftTarget {draftRevision:number}
export type DraftChange={kind:'paragraph';intent:ParagraphAction}|{kind:'text';text:string}|{kind:'lock';locked:boolean}|{kind:'adopt';jobId:string}|{kind:'undo';originalOperationId:string};
export interface DraftView extends DraftBinding {
 name:string;sourceId?:string;inheritingShots?:string[];lockedInheritor?:boolean;editor?:ParagraphEditor;text:string;inherited:boolean;locked:boolean;shots:string[];
 lastChange?:DraftReceipt;
 history:{jobId:string;draftRevision:number;status:string}[];
}
export interface DraftReceipt extends DraftBinding {
 operationId:string;kind:'create'|'confirm'|'undo'|'reverse';changed:boolean;jobId?:string;originalOperationId?:string;
}
export interface DraftPreview extends DraftBinding {
 previewId:string;previewDigest:string;before:string|boolean;after:string|boolean;change:DraftChange;editorAfter?:ParagraphEditor;
}
export function isSeries(scope:DraftScope):scope is Extract<DraftScope,{planId:string}>{return scope.kind==='seriesGlobal'||scope.kind==='seriesShot';}
