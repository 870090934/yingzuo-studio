import type {CharacterMediaMutation} from '../shared/character-media';
import type {HistoryMediaRequest} from '../shared/history-media';
import type {TemplateCoverTarget} from '../shared/registered-media';
import {mutateCharacterMedia,readCharacterMedia,readCharacterMediaImage,readCharacterMediaReceipt} from './character-media';
import {readHistoryMedia} from './history-media';
import type {Store} from './store';
import {TemplateCovers} from './template-cover';

type Request =
 | {op:'history.read';request:HistoryMediaRequest}
 | {op:'cover.read';target:TemplateCoverTarget}
 | {op:'cover.preview';target:TemplateCoverTarget;assetId:string|null}
 | {op:'cover.confirm';target:TemplateCoverTarget;previewId:string;operationId:string}
 | {op:'cover.cancel';previewId:string}
 | {op:'cover.receipt';target:TemplateCoverTarget;operationId:string}
 | {op:'person.read';cardId:string}
 | {op:'person.image';cardId:string;versionId:string;index:number}
 | {op:'person.receipt';cardId:string;operationId:string}
 | {op:'person.mutate';mutation:CharacterMediaMutation};

export class LocalAssetWorkbench {
 private readonly covers:TemplateCovers;

 constructor(private readonly db:Store){this.covers=new TemplateCovers(db);}

 handle(document:string,request:Request){
  if(!document)throw Error('请从独立工作台操作');
  switch(request?.op){
   case 'history.read':return readHistoryMedia(this.db,request.request);
   case 'cover.read':return this.covers.read(request.target);
   case 'cover.preview':return this.covers.preview(document,request.target,request.assetId);
   case 'cover.confirm':return this.covers.confirm(document,request.target,request.previewId,request.operationId);
   case 'cover.cancel':return this.covers.cancel(document,request.previewId);
   case 'cover.receipt':return this.covers.receipt(request.target,request.operationId);
   case 'person.read':return readCharacterMedia(this.db,request.cardId);
   case 'person.image':return readCharacterMediaImage(this.db,request.cardId,request.versionId,request.index);
   case 'person.receipt':return readCharacterMediaReceipt(this.db,request.cardId,request.operationId);
   case 'person.mutate':return mutateCharacterMedia(this.db,request.mutation);
   default:throw Error('未知的本地素材操作');
  }
 }
}
