import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bodyReviewIdentity,bodyViewIssue,isBodyReviewReady,type BodyReviewSlot,type BodyReviewViews} from '../src/shared/body-view-review';
import type {CharacterCard} from '../src/shared/types';

const card:CharacterCard={id:'person',name:'合成人物',description:'保存在原卡',tags:[],sourceIds:['original'],mainSourceId:'original',
 versions:[{id:'confirmed',assetId:'face-triptych',confirmed:true,createdAt:1}],activeVersionId:'confirmed',createdAt:1,updatedAt:2};
const refs=[{id:'original',createdAt:1},{id:'face-triptych',createdAt:1}];
const basis='basis1';
const slot=(id:string,side?:'right'):BodyReviewSlot=>({
 image:{sha256:id,width:64,height:120,mime:'image/png',url:'blob:'+id},
 source:'independent',captureId:id,side,review:{decision:'reviewed',basis}
});
test('B1 uses the original selected identity and respects explicit empty and unavailable references',()=>{
 const selected=bodyReviewIdentity(card,refs);
 assert.deepEqual(selected?.referenceIds,['face-triptych']);assert.equal(selected?.versionId,'confirmed');
 assert.deepEqual(bodyReviewIdentity({...card,referenceAssetIds:['original']},refs)?.referenceIds,['original']);
 assert.equal(bodyReviewIdentity({...card,referenceAssetIds:[]},refs),undefined);
 assert.equal(bodyReviewIdentity(card,refs.slice(0,1)),undefined);
 assert.equal(bodyReviewIdentity({...card,deletedAt:10},refs),undefined);
});
test('B1 requires independent bytes and capture IDs, a subject side and current local reviews',()=>{
 const front=slot('front'),side=slot('side','right'),back=slot('back');
 const views:BodyReviewViews={front,side,back};
 assert.equal(isBodyReviewReady(views,basis,true),true);
 assert.equal(isBodyReviewReady(views,basis,false),false);
 assert.equal(isBodyReviewReady(views,'changed',true),false);
 assert.equal(isBodyReviewReady({front,side},basis,true),false);
 assert.match(bodyViewIssue('side',{...views,side:{...side,side:undefined}})!,/左侧或右侧/);
 assert.match(bodyViewIssue('back',{...views,back:{...back,image:front.image}})!,/重复图片/);
 assert.match(bodyViewIssue('back',{...views,back:{...back,captureId:' front '}})!,/取样标记重复/);
 assert.match(bodyViewIssue('back',{...views,back:{...back,source:'collage'}})!,/拼图/);
 assert.equal(isBodyReviewReady({...views,side:{...side,review:undefined}},basis,true),false);
});
