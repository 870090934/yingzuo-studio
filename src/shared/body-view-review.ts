import {identitySnapshot} from './domain';
import type {Asset,CharacterCard} from './types';

export const bodyViewSlots=['front','side','back'] as const;
export type BodyViewSlot=typeof bodyViewSlots[number];
export type BodyViewImage={sha256:string;width:number;height:number;mime:string;url:string};
export type BodyReviewSlot={
 image:BodyViewImage;
 side?:'left'|'right';
 source?:'independent'|'collage'|'unknown';
 captureId?:string;
 review?:{decision:'reviewed'|'rejected';basis:string};
};
export type BodyReviewViews=Partial<Record<BodyViewSlot,BodyReviewSlot>>;

export function bodyReviewIdentity(card:CharacterCard,assets:readonly Pick<Asset,'id'|'createdAt'|'deletedAt'>[]){
 if(card.deletedAt)return;
 try{
  const snapshot=identitySnapshot(card);
  const selected=snapshot.referenceIds.map(id=>assets.find(asset=>asset.id===id&&!asset.deletedAt));
  if(selected.some(asset=>!asset))return;
  return {cardId:card.id,cardUpdatedAt:card.updatedAt,versionId:snapshot.versionId,
   referenceIds:snapshot.referenceIds,referenceRevisions:selected.map(asset=>asset!.createdAt)};
 }catch{return undefined;}
}

export function bodyViewIssue(slot:BodyViewSlot,views:BodyReviewViews):string|undefined{
 const view=views[slot];
 if(!view)return '等待选择独立图片';
 if(slot==='side'&&!view.side)return '请选择人物自身的左侧或右侧';
 if(view.source==='collage')return '该图来自拼图，不能确认独立来源';
 const captureId=view.captureId?.trim();
 if(view.source!=='independent'||!captureId)return '请核实独立来源并填写本张取样标记';
 for(const otherSlot of bodyViewSlots){
  if(slot===otherSlot)continue;
  const other=views[otherSlot];
  if(other?.image.sha256===view.image.sha256)return '与其他方位重复图片';
  if(other?.captureId?.trim()===captureId)return '与其他方位的取样标记重复';
 }
}
export function isBodyReviewReady(views:BodyReviewViews,basis:string,hasIdentity:boolean){
 return hasIdentity&&bodyViewSlots.every(slot=>{
  const review=views[slot]?.review;
  return review?.decision==='reviewed'&&review.basis===basis&&!bodyViewIssue(slot,views);
 });
}
