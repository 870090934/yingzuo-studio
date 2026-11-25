import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {FrozenLook,OwnerRef} from '../src/shared/portrait-look';
import {LookFreezeDetails} from '../src/ui/portrait-look/LookFreezeDetails';

test('the Look record renders each frozen parameter source and ordered reference purpose',()=>{
 const camera:OwnerRef={owner:'camera_variation',libraryVersion:'1',libraryDigest:'camera',settingsVersion:1,adapterVersion:'1'};
 const color:OwnerRef={...camera,owner:'photographic_color',libraryDigest:'color'};
 const look:FrozenLook={
  schema:1,required:['portrait-look.v1'],creationKey:'original-creation',draftRevision:'draft-1',
  look:{id:'camera-look',revision:'camera-r2'},shot:{id:'shot',revision:'shot-r1'},
  person:{id:'person',card:{id:'card',revision:'r1'},displayName:'测试人物',identityScope:'face-structure'},
  receiptIds:['apply-camera','apply-color'],owners:[camera,color],
  adopted:[
   {effectiveKey:'shot.frame',parameterName:'景别',value:{display:'半身',digest:'a'},owner:camera,
    sourceLook:{id:'camera-look',revision:'camera-r2'},lookTitle:'室内相机风格',mode:'full',receiptId:'apply-camera'},
   {effectiveKey:'shot.color',parameterName:'饱和度',value:{display:'低饱和',digest:'b'},owner:color,
    sourceLook:{id:'color-look',revision:'color-r4'},lookTitle:'柔和色彩风格',mode:'short',receiptId:'apply-color'},
  ],
  attachments:[
   {index:1,asset:{id:'ref-a',revision:'1'},role:'identity',purposes:['仅保留面部结构'],channel:'codex',available:true,contentSha256:'a'},
   {index:2,asset:{id:'ref-b',revision:'1'},role:'source',purposes:['参考背景布局'],channel:'codex',available:true,contentSha256:'b'},
  ],
  mode:'mixed',ratio:'3:4',full:'完整正文样本',short:'精简正文样本',
  selectedText:'实际采用正文\n\n  保留缩进',selectedTextDigest:'mixed',channelText:'通道文本样本',provider:'codex',
 };
 const html=renderToStaticMarkup(createElement(LookFreezeDetails,{frozen:look}));
 assert.match(html,/按各参数采用时的模式/);
 assert.match(html,/3:4/);
 assert.match(html,/半身[\s\S]*室内相机风格 · 完整正文 · 回执 apply-camera[\s\S]*camera-r2/);
 assert.match(html,/低饱和[\s\S]*柔和色彩风格 · 精简正文 · 回执 apply-color[\s\S]*color-r4/);
 assert.match(html,/实际采用正文\n\n  保留缩进/);
 assert.match(html,/人物参考[\s\S]*仅保留面部结构[\s\S]*样片[\s\S]*参考背景布局/);
});

test('ordinary historical records add no Look section',()=>{
 assert.equal(renderToStaticMarkup(createElement(LookFreezeDetails,{})),'');
});
