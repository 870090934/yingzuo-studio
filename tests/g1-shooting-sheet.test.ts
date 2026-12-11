import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {draftAtWorkbenchScope} from '../src/shared/draft-workbench-scope';
import {defaultGenerationInputs} from '../src/shared/preparation';
import {orderedSheetShots,projectShootingSheet,readSeriesWorkbenchSelection,shootingPreserve} from '../src/shared/shooting-sheet';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {AppState,AssetMeta,CreateRequest} from '../src/shared/types';

const image=(id:string):AssetMeta=>({id,name:id,kind:'source',mime:'image/png',width:1,height:1,size:1,createdAt:1,
 tags:[],collection:'',favorite:false});
const state:Pick<AppState,'assets'|'cards'|'templates'|'creations'|'prefs'>={
 assets:[image('original'),image('secondary')],cards:[],templates:[],creations:[],
 prefs:{...DEFAULT_PREFS,generationExtraPrompt:'明确附加正文'},
};
const request:CreateRequest={kind:'generate',sourceId:'original',mode:'reference',ratio:'3:4',count:1,batch:'variants',
 prompt:'当前正文',inputs:{...defaultGenerationInputs(),identity:false,extraSourceIds:['secondary']},
 preserveFrom:{reference:['构图'],identity:['身份']}};

test('G1 shooting sheet uses the original masks and only the enabled source preservation',()=>{
 assert.deepEqual(shootingPreserve(request.preserveFrom!,{source:true,identity:false}),{identity:[],reference:['构图']});
 const present=projectShootingSheet(request,state);
 assert.match(present.rows.find(row=>row.id==='source')!.description,/original、secondary/);
 assert.equal(present.rows.find(row=>row.id==='useExtraPrompt')?.included,false);
 const toggled=projectShootingSheet({...request,inputs:{...request.inputs!,source:false,useExtraPrompt:true}},state);
 assert.equal(toggled.rows.find(row=>row.id==='source')?.status,'已排除');
 assert.equal(toggled.rows.find(row=>row.id==='useExtraPrompt')?.included,true);
 assert.deepEqual(toggled.preserve,{identity:[],reference:[]});
 assert.deepEqual(request.preserveFrom,{reference:['构图'],identity:['身份']});
});

test('G1 the shooting sheet and editor follow the same stable IDs and current series order',()=>{
 const original=newStoryboard(storyboardPresets[0]);
 const [first,,third]=original.shots;
 const current={...original,revision:original.revision+1,shots:[...original.shots].reverse()};
 const selection={planId:original.id,shotIds:[first.id,third.id],focusedShotId:first.id};
 assert.deepEqual(readSeriesWorkbenchSelection(current,selection),{planId:current.id,shotIds:[third.id,first.id],focusedShotId:first.id});
 assert.deepEqual(orderedSheetShots({storyboard:current,storyboardShotIds:selection.shotIds}).map(shot=>shot.id),[third.id,first.id]);
 const res=projectShootingSheet({...request,storyboard:current,storyboardShotIds:selection.shotIds},state);
 assert.equal(res.count,2);
 assert.equal(res.scope,'系列');
 assert.deepEqual(readSeriesWorkbenchSelection({...current,id:'separate'},selection),{planId:'separate',shotIds:[]});
});

test('G1 draft navigation matches all four scopes without redirecting to another shot or parent',()=>{
 const global={kind:'seriesGlobal',planId:'plan-a',planRevision:2} as const;
 const shot={...global,kind:'seriesShot',shotId:'shot-a'} as const;
 const local={kind:'localEdit',creationId:'work-a',baseAssetId:'base-a'} as const;
 const one={draftId:'one',scope:{kind:'single'}} as const;
 assert.deepEqual(draftAtWorkbenchScope(one,one.scope),one);
 assert.equal(draftAtWorkbenchScope(one,shot),undefined);
 assert.deepEqual(draftAtWorkbenchScope({draftId:'group',scope:global},global),{draftId:'group',scope:global});
 assert.deepEqual(draftAtWorkbenchScope({draftId:'group',scope:global},shot),{draftId:'group',scope:shot});
 assert.equal(draftAtWorkbenchScope({draftId:'group',scope:shot},{...shot,shotId:'shot-b'}),undefined);
 assert.equal(draftAtWorkbenchScope({draftId:'group',scope:global},{...shot,planRevision:3}),undefined);
 assert.deepEqual(draftAtWorkbenchScope({draftId:'detail',scope:local},local),{draftId:'detail',scope:local});
 assert.equal(draftAtWorkbenchScope({draftId:'detail',scope:{...local,baseAssetId:'base-b'}},local),undefined);
});

test('G1 local edit projects the archived parent, current edit attachments and no inherited workbench flags',()=>{
 const creation={id:'work-a',assetId:'original',jobId:'job',createdAt:1,prompt:'冻结旧正文',
  snapshot:{mode:'reference',count:1,ratio:'3:4',batch:'variants',variables:{},preserve:[],sourceId:'old-base',prompt:''}} as const;
 const view=projectShootingSheet({...request,operation:'edit',parentCreationId:creation.id,modifications:'只调整发色',
  modificationReferences:[{assetId:'secondary',instruction:'色彩用途'}]},{
  ...state,creations:[{...creation,snapshot:{...creation.snapshot,preserve:[]}}],
 });
 assert.deepEqual(view.rows.map(row=>[row.id,row.description,row.change]),[
  ['base','original',undefined],['modificationReferences','secondary',undefined],['modifications','只调整发色',undefined],
 ]);
 assert.deepEqual(view.preserve,{identity:[],reference:[]});
});
