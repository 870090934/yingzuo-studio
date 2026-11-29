import {characterMediaKinds,type CharacterMediaLibrary,type CharacterMediaMutation,type CharacterMediaReceipt,type CharacterMediaVersion,type CharacterMediaView} from '../shared/character-media';
import type {RegisteredMedia} from '../shared/registered-media';
import type {CharacterCard} from '../shared/types';
import {captureLocalMedia,guardLocalMedia,matchesLocalMedia,readRegisteredThumbnail} from './registered-media';
import type {Store} from './store';

export const characterMediaPrefix='media:character:';
const libraryKey=(cardId:string)=>characterMediaPrefix+encodeURIComponent(cardId);
const stale=()=>Error('人物卡或部件版本已变化，请重新打开');
const invalid=()=>Error('请输入该人物的独立部件原图，并核对确切版本');

function checkCard(card:CharacterCard|undefined,cardId:string){
 if(!card||card.id!==cardId||card.deletedAt!==undefined)throw stale();
 return card;
}
function library(card:CharacterCard,value:unknown):CharacterMediaLibrary{
 if(value===undefined)return {cardId:card.id,cardCreatedAt:card.createdAt,revision:0,versions:[],compositions:[]};
 const existing=value as CharacterMediaLibrary;
 if(!existing||existing.cardId!==card.id||existing.cardCreatedAt!==card.createdAt)throw stale();
 return existing;
}
function checkImages(images:RegisteredMedia[]){
 if(new Set(images.map(image=>image.originalSha256)).size!==images.length)throw invalid();
}
function operationRecord(current:CharacterMediaLibrary,request:CharacterMediaMutation){
 const created=current.versions.find(v=>v.creationOperationId===request.operationId);
 const confirmed=current.versions.find(v=>v.confirmation?.operationId===request.operationId);
 const composition=current.compositions.find(v=>v.operationId===request.operationId);
 if(created){
  if(request.kind!=='stage'||created.kind!==request.mediaKind||created.images.length!==request.assetIds.length||
     created.images.some((image,index)=>image.assetId!==request.assetIds[index]))throw stale();
  return {id:created.id,revision:created.creationRevision};
 }
 if(confirmed){if(request.kind!=='confirm'||confirmed.id!==request.versionId)throw stale();return {id:confirmed.id,revision:confirmed.confirmation!.revision};}
 if(composition){
  if(request.kind!=='combine'||composition.faceVersionId!==request.faceVersionId||composition.bodyVersionId!==request.bodyVersionId)throw stale();
  return {id:composition.id,revision:composition.revision};
 }
 return undefined;
}
function resolvePair(versions:CharacterMediaVersion[],faceVersionId:string,bodyVersionId:string){
 const face=versions.find(v=>v.id===faceVersionId&&v.kind==='face'&&v.confirmation);
 const body=versions.find(v=>v.id===bodyVersionId&&v.kind==='headless-body'&&v.confirmation);
 return face&&body?[face,body]:null;
}

async function available(db:Store,images:RegisteredMedia[]){
 for(const image of images){
  try{
   const live=await captureLocalMedia(db,image.assetId);
   if(live.createdAt!==image.createdAt||live.kind!==image.kind||live.originalSha256!==image.originalSha256||
      live.thumbnailSha256!==image.thumbnailSha256||!matchesLocalMedia(await db.get('assets',image.assetId),image))return false;
  }catch{return false;}
 }
 return true;
}

export async function readCharacterMedia(db:Store,cardId:string):Promise<CharacterMediaView>{
 const card=checkCard(await db.get('cards',cardId),cardId);
 const current=library(card,(await db.get('meta',libraryKey(cardId)))?.value);
 const versions=await Promise.all(current.versions.map(async item=>({
  id:item.id,kind:item.kind,createdAt:item.createdAt,confirmed:!!item.confirmation,imageCount:item.images.length,
  available:await available(db,item.images),
 })));
 const usable=new Set(versions.filter(item=>item.available&&item.confirmed).map(item=>item.id));
 const compositions=current.compositions.map(({id,createdAt,faceVersionId,bodyVersionId})=>({id,createdAt,faceVersionId,bodyVersionId,
  available:usable.has(faceVersionId)&&usable.has(bodyVersionId),
 }));
 const [liveCard,liveRow]=await Promise.all([db.get('cards',cardId),db.get('meta',libraryKey(cardId))]);
 if(checkCard(liveCard,cardId).createdAt!==card.createdAt||library(card,liveRow?.value).revision!==current.revision)throw stale();
 return {revision:current.revision,versions,compositions};
}

export async function readCharacterMediaImage(db:Store,cardId:string,versionId:string,index:number){
 if(!Number.isSafeInteger(index)||index<0)return null;
 const card=checkCard(await db.get('cards',cardId),cardId);
 const current=library(card,(await db.get('meta',libraryKey(cardId)))?.value);
 const image=current.versions.find(item=>item.id===versionId)?.images[index];
 if(!image)return null;
 const url=await readRegisteredThumbnail(db,image);
 const [liveCard,liveRow]=await Promise.all([db.get('cards',cardId),db.get('meta',libraryKey(cardId))]);
 if(checkCard(liveCard,cardId).createdAt!==card.createdAt||library(card,liveRow?.value).revision!==current.revision)return null;
 return url;
}

export async function readCharacterMediaReceipt(db:Store,cardId:string,operationId:string):Promise<CharacterMediaReceipt|null>{
 if(typeof operationId!=='string'||!/^[a-f\d-]{36}$/i.test(operationId))return null;
 const card=checkCard(await db.get('cards',cardId),cardId);
 const current=library(card,(await db.get('meta',libraryKey(cardId)))?.value);
 for(const version of current.versions){
  if(version.creationOperationId===operationId)return {id:version.id,revision:version.creationRevision};
  if(version.confirmation?.operationId===operationId)return {id:version.id,revision:version.confirmation.revision};
 }
 const composition=current.compositions.find(item=>item.operationId===operationId);
 return composition?{id:composition.id,revision:composition.revision}:null;
}

/** Keep independent local source versions outside the existing active identity and task inputs. */
export async function mutateCharacterMedia(db:Store,request:CharacterMediaMutation):Promise<CharacterMediaReceipt>{
 const {cardId,cardUpdatedAt,revision,operationId}=request??{};
 if(typeof cardId!=='string'||!cardId||typeof operationId!=='string'||!/^[a-f\d-]{36}$/i.test(operationId)||
    !Number.isSafeInteger(revision)||revision<0||typeof cardUpdatedAt!=='number')throw invalid();
 if(request.kind==='stage'){
  if(!characterMediaKinds.includes(request.mediaKind)||!Array.isArray(request.assetIds)||
     request.assetIds.length!==(request.mediaKind==='whole-body'?3:1)||new Set(request.assetIds).size!==request.assetIds.length)throw invalid();
 }else if(request.kind==='confirm'||request.kind==='combine'){
  if(request.reviewed!==true)throw invalid();
 }else throw invalid();
 const card=checkCard(await db.get('cards',cardId),cardId);
 const key=libraryKey(cardId),current=library(card,(await db.get('meta',key))?.value);
 const repeated=operationRecord(current,request);
 if(repeated)return repeated;
 if(current.revision!==revision||card.updatedAt!==cardUpdatedAt)throw stale();
 const nextRevision=revision+1,now=Date.now();
 const next={...current,revision:nextRevision};
 let images:RegisteredMedia[],id:string;
 if(request.kind==='stage'){
  images=await Promise.all(request.assetIds.map(assetId=>captureLocalMedia(db,assetId)));
  checkImages(images);
  const duplicate=current.versions.some(version=>version.kind===request.mediaKind&&version.images.length===images.length&&
   version.images.every((image,index)=>image.assetId===images[index].assetId&&image.originalSha256===images[index].originalSha256));
  if(duplicate)throw Error('已登记相同来源的部件版本，请在版本列表查看');
  id=crypto.randomUUID();
  next.versions=[...current.versions,{id,kind:request.mediaKind,images,createdAt:now,creationOperationId:operationId,creationRevision:nextRevision}];
 }else if(request.kind==='confirm'){
  const version=current.versions.find(item=>item.id===request.versionId);
  if(!version||version.confirmation)throw stale();
  id=version.id;images=version.images;
  next.versions=current.versions.map(item=>item===version?{...item,confirmation:{at:now,operationId,revision:nextRevision}}:item);
 }else{
  const pair=resolvePair(current.versions,request.faceVersionId,request.bodyVersionId);
  if(!pair)throw invalid();
  images=pair.flatMap(item=>item.images);
  checkImages(images);
  if(current.compositions.some(item=>item.faceVersionId===request.faceVersionId&&item.bodyVersionId===request.bodyVersionId))throw Error('已登记相同的面身组合');
  id=crypto.randomUUID();
  next.compositions=[...current.compositions,{id,faceVersionId:request.faceVersionId,bodyVersionId:request.bodyVersionId,createdAt:now,operationId,revision:nextRevision}];
 }
 try{
  await db.write([
   {table:'cards',id:cardId,update:(value:CharacterCard|undefined)=>{
    const live=checkCard(value,cardId);
    if(live.updatedAt!==cardUpdatedAt||live.createdAt!==card.createdAt)throw stale();
   }},
   ...images.flatMap(guardLocalMedia),
   {table:'meta',id:key,update:(row:{value:unknown}|undefined)=>{
    if(library(card,row?.value).revision!==revision)throw stale();
    return {id:key,value:next};
   }},
  ]);
 }catch(error){
  const live=library(card,(await db.get('meta',key))?.value),persisted=operationRecord(live,request);
  if(persisted)return persisted;
  throw error;
 }
 return {id,revision:nextRevision};
}
