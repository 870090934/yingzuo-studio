/** A checked local image. It does not grant a display, reference, export or sending purpose by itself. */
export interface RegisteredMedia {
 assetId:string;
 createdAt:number;
 kind:'source'|'result'|'portrait';
 originalSha256:string;
 thumbnailSha256:string;
}

export interface TemplateCoverTarget {
 id:string;
 kind:'generation'|'body';
 version:number;
}

export interface TemplateCover {
 target:TemplateCoverTarget;
 revision:number;
 media:RegisteredMedia|null;
}

export type TemplateCoverPreview = {id:string;target:TemplateCoverTarget;before:boolean;after:boolean;url:string|null};
export type TemplateCoverReceipt = {operationId:string;revision:number;hasCover:boolean};
