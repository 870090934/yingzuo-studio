import type {RegisteredMedia} from './registered-media';

export const characterMediaKinds=['face','whole-body','headless-body','expression'] as const;
export type CharacterMediaKind=typeof characterMediaKinds[number];
export const characterMediaLabels:Record<CharacterMediaKind,string>={
 face:'面部','whole-body':'全身','headless-body':'无头身体',expression:'表情',
};

export interface CharacterMediaVersion {
 id:string;
 kind:CharacterMediaKind;
 images:RegisteredMedia[];
 createdAt:number;
 creationOperationId:string;
 creationRevision:number;
 confirmation?:{at:number;operationId:string;revision:number};
}

export interface CharacterMediaComposition {
 id:string;
 faceVersionId:string;
 bodyVersionId:string;
 createdAt:number;
 operationId:string;
 revision:number;
}

export interface CharacterMediaLibrary {
 cardId:string;
 cardCreatedAt:number;
 revision:number;
 versions:CharacterMediaVersion[];
 compositions:CharacterMediaComposition[];
}

export interface CharacterMediaView {
 revision:number;
 versions:{id:string;kind:CharacterMediaKind;createdAt:number;confirmed:boolean;available:boolean;imageCount:number}[];
 compositions:{id:string;faceVersionId:string;bodyVersionId:string;createdAt:number;available:boolean}[];
}

export interface CharacterMediaReceipt {id:string;revision:number}

interface Mutation {cardId:string;cardUpdatedAt:number;revision:number;operationId:string}

export type CharacterMediaMutation =
 | (Mutation & {kind:'stage';mediaKind:CharacterMediaKind;assetIds:string[]})
 | (Mutation & {kind:'confirm';versionId:string;reviewed:true})
 | (Mutation & {kind:'combine';faceVersionId:string;bodyVersionId:string;reviewed:true});
