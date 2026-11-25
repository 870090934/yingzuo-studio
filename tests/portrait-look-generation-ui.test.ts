import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {FrozenLook,OwnerRef} from '../src/shared/portrait-look';
import {FrozenLookDetails} from '../src/ui/portrait-look/FrozenLookDetails';

test('the Look record renders each frozen parameter source and ordered reference purpose',()=>{
 const camera:OwnerRef={owner:'camera_variation',libraryVersion:'1',libraryDigest:'camera',settingsVersion:1,adapterVersion:'1'};
 const color:OwnerRef={...camera,owner:'photographic_color',libraryDigest:'color'};
 const look:FrozenLook={
  schema:1,required:['portrait-look.v1'],creationKey:'original-creation',draftRevision:'draft-1',
  look:{id:'camera-look',revision:'camera-r2'},shot:{id:'shot',revision:'shot-r1'},
  person:{id:'person',card:{id:'card',revision:'r1'},displayName:'测试人物',identityScope:'face-structure'},
  receiptIds:['apply-camera','apply-color'],owners:[camera,color],
  adopted:[
   {effectiveKey:'shot.frame',value:{display:'半身',digest:'a'},owner:camera,sourceLook:{id:'camera-look',revision:'camera-r2'},receiptId:'apply-camera'},
   {effectiveKey:'shot.color',value:{display:'低饱和',digest:'b'},owner:color,sourceLook:{id:'color-look',revision:'color-r4'},receiptId:'apply-color'},
  ],
  attachments:[
   {index:0,asset:{id:'ref-a',revision:'1'},role:'identity',purposes:['仅保留面部结构'],channel:'codex',available:true},
   {index:1,asset:{id:'ref-b',revision:'1'},role:'source',purposes:['参考背景布局'],channel:'codex',available:true},
  ],
  mode:'short',ratio:'3:4',full:'完整正文样本',short:'精简正文样本',selectedTextDigest:'short',provider:'codex',
 };
 const html=renderToStaticMarkup(createElement(FrozenLookDetails,{look}));
 assert.match(html,/精简正文/);
 assert.match(html,/3:4/);
 assert.match(html,/半身[\s\S]*camera-look · camera-r2 · 回执 apply-camera/);
 assert.match(html,/低饱和[\s\S]*color-look · color-r4 · 回执 apply-color/);
 assert.match(html,/人物参考[\s\S]*仅保留面部结构[\s\S]*样片[\s\S]*参考背景布局/);
});
