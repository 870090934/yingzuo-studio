import assert from 'node:assert/strict';
import test from 'node:test';
import {preferencesWithDefaults} from '../src/background/preferences';
import {addQuickAssetReferences} from '../src/shared/quick-asset-references';
import type {AppState} from '../src/shared/types';

function fixture(){
 return {
  prefs:preferencesWithDefaults(undefined),
  draft:{sourceId:'sample',prompt:'现有正文',inputs:{
   source:true,identity:false,recipe:false,decompose:false,white:true,whiteId:'first',sketchId:'old-line',
   otherReferences:[{name:'服装',assetIds:['old-coat'],enabled:false}],
  }},
  assets:[
   {id:'white',collection:'',creationId:'prep'},{id:'coat',collection:'服装参考'},{id:'extra',collection:''},
   {id:'depth',collection:'深度图参考'},{id:'line',collection:'线稿参考'},
   {id:'protected',name:'分类产出',collection:'服装参考',categoryReverseMaterial:{key:'grant'}},
  ],
  creations:[{id:'prep',assetId:'white',snapshot:{preparation:{kind:'white'}}}],
 } as unknown as AppState;
}

test('快速应用按真实来源归入输入，追加并去重，保留样片、正文和参考分组开关',()=>{
 const state=fixture();
 const ids=['white','coat','extra','depth'];
 const first=addQuickAssetReferences(state,ids);
 assert.equal(first.count,4);
 assert.equal(first.draft.sourceId,'sample');
 assert.equal(first.draft.prompt,'现有正文');
 assert.deepEqual(first.draft.inputs.extraWhiteIds,['white']);
 assert.deepEqual(first.draft.inputs.extraSourceIds,['extra']);
 assert.equal(first.draft.inputs.depthId,'depth');
 assert.equal(first.draft.inputs.depth,true);
 assert.deepEqual(first.draft.inputs.otherReferences,[
  {name:'服装',assetIds:['old-coat','coat'],enabled:false},
 ]);
 assert.equal(addQuickAssetReferences({...state,draft:first.draft},ids).count,0);
 assert.deepEqual(state.draft.inputs?.otherReferences?.[0].assetIds,['old-coat']);
});

test('可引用的分类反推优先走来源分类，自动创建参考分组并保留已有开关',()=>{
 const state=fixture();
 for(const [id,collection] of [['hair','发型参考'],['costume','服装参考']])state.assets.push({
  ...state.assets[0],id,creationId:undefined,collection:'误标收藏',classifiedReferenceCollection:collection,
  categoryReverseMaterial:{key:id,referenceOnly:false},
 } as AppState['assets'][number]);
 const {draft,destinations}=addQuickAssetReferences(state,['hair','costume']);
 assert.deepEqual(destinations,['发型参考','服装参考']);
 assert.deepEqual(draft.inputs.otherReferences,[
  {name:'服装',assetIds:['old-coat','costume'],enabled:false},
  {name:'发型',assetIds:['hair'],enabled:true},
 ]);
});

test('快速应用拒绝受限图片、失效图片和未明确替换的线稿',()=>{
 const state=fixture();
 assert.throws(()=>addQuickAssetReferences(state,['white','protected']),/权限限制/);
 assert.throws(()=>addQuickAssetReferences(state,['not-found']),/不可用/);
 assert.throws(()=>addQuickAssetReferences(state,['line']),/线稿位置已有图片/);
});
