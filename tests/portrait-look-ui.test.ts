import test from 'node:test';
import assert from 'node:assert/strict';
import type {Difference,LookSummary} from '../src/shared/portrait-look';
import {confirmationRows} from '../src/ui/portrait-look/operation-display';
import {groupDifferencesByOwner} from '../src/ui/portrait-look/read-only';
import {catalogAvailability,catalogCategory,catalogFamilies,catalogIllustrationSource,filterCatalog,isReferenceLook,type CatalogLook} from '../src/ui/portrait-look/catalog-display';
import {belongsToRequest,forgetRecoveryKey,readRecoveryKeys,rememberRecoveryKey} from '../src/ui/portrait-look/operation-requests';

const camera:Difference={
  id:'camera',suggestionId:'camera',group:'g-camera',owner:'camera_variation',name:'取景',
  target:'frame',effectiveKey:'camera.option',kind:'replace',before:null,after:{display:'R02',digest:'camera-result'},
  beforeOrigin:null,afterOrigin:{kind:'look',look:{id:'look',revision:'1'}},state:'available',source:'selection',
};
const ratio:Difference={
  ...camera,id:'ratio',name:'实际任务画幅',effectiveKey:'task.ratio',source:'derived',
  before:{display:'1:1',digest:'original'},after:{display:'3:4',digest:'derived'},beforeOrigin:{kind:'draft'},
};
const tone:Difference={
  ...camera,id:'tone',group:'g-tone',suggestionId:'tone',owner:'photographic_color',effectiveKey:'tone',name:'色相',
};
const eligible={differences:[camera,ratio,tone],picked:['camera'],confirmationIds:['camera','ratio']};

test('owner sections keep the complete parameter group and its derived changes together',()=>{
  const groups=groupDifferencesByOwner([tone,{...ratio,owner:'photographic_color'},camera]);
  assert.deepEqual([...groups.keys()],['photographic_color','camera_variation']);
  assert.deepEqual(groups.get('camera_variation')?.get('g-camera')?.derived.map(row=>row.id),['ratio']);
});

test('catalog distinguishes technique and layout from portrait and accepts only packaged illustrations',()=>{
  const base:LookSummary={id:'PS13',revision:'1',title:'千禧相册贴纸肖像',category:'视觉参考',description:'相册版式',referenceAssetIds:[]};
  const layout:LookSummary={...base,catalogKind:'layout',availability:'reference'};
  const technique:LookSummary={...base,catalogKind:'technique',availability:'partial'};
  assert.equal(catalogCategory(base),'视觉参考');
  assert.equal(catalogCategory(layout),'相册版式');
  assert.equal(catalogCategory(technique),'局部艺术技法');
  assert.equal(catalogAvailability(technique),'部分参数可采用');
  assert(isReferenceLook(layout));
  assert(isReferenceLook({...layout,availability:undefined}));
  assert(!isReferenceLook(technique));
  assert.equal(catalogIllustrationSource('portrait-look/figures/ps13.webp'),'项目示意图');
  assert.equal(catalogIllustrationSource('portrait-look/figures/met-guan-glaze.webp'),'馆藏缩图');
  for(const path of ['https://example.test/ps13.svg','portrait-look/figures/../photo.svg','portrait-look/figures/ps13.svg?raw',
    'portrait-look/figures/%70s13.svg','portrait-look/figures/script.js','portrait-look/figures/ps13.svg','portrait-look/figures/unregistered.webp']){
    assert.equal(catalogIllustrationSource(path),undefined);
  }
});

test('family, category, favorites and search work together without hiding uncategorized legacy cards by default',()=>{
  const fashion:CatalogLook={id:'PS01',revision:'1',title:'高级时尚单主视觉',category:'人像摄影',catalogKind:'portrait',
    description:'连续留白与明度差',limitation:'既定衣装保持原色',scenarios:['服装型录'],family:'商业与时尚摄影',
    researchCoordinate:'F01-01',referenceAssetIds:[]};
  const mirror:CatalogLook={...fashion,id:'PL-F04-05',title:'悬疑倒影人像',description:'镜像与真人同框',
    limitation:'需确认既有镜面',family:'电影叙事摄影',researchCoordinate:'F04-05'};
  const layout:CatalogLook={id:'PS13',revision:'1',title:'千禧相册贴纸肖像',category:'相册版式',
    catalogKind:'layout',description:'跨页照片与贴饰',referenceAssetIds:[]};
  const catalog=[layout,mirror,fashion];
  const options={query:'',category:'',family:''};
  assert.deepEqual(catalogFamilies(catalog),['商业与时尚摄影','电影叙事摄影']);
  assert.deepEqual(filterCatalog(catalog,options),catalog);
  assert.deepEqual(filterCatalog(catalog,{...options,query:'镜像 f04–05'}),[mirror]);
  assert.deepEqual(filterCatalog(catalog,{...options,query:'既定衣装'}),[fashion]);
  assert.deepEqual(filterCatalog(catalog,{...options,query:'服装型录',family:mirror.family!}),[mirror]);
  assert.deepEqual(filterCatalog(catalog,{...options,category:'相册版式'}),[layout]);
  assert.deepEqual(filterCatalog(catalog,{...options,category:'相册版式',family:mirror.family!}),[]);
  assert.deepEqual(filterCatalog(catalog,{...options,category:'人像摄影',favorites:[fashion.id]}),[fashion]);
});

test('the UI projects each exact confirmation row in the host order',()=>{
  assert.deepEqual(confirmationRows(eligible),[camera,ratio]);
  assert.deepEqual(confirmationRows({...eligible,confirmationIds:['ratio','camera']}),[ratio,camera]);
});

test('the UI cannot confirm partially resolved or repeated rows',()=>{
  for(const confirmationIds of [[],['camera'],['camera','missing'],['camera','ratio','ratio'],['camera','ratio','tone']]){
    assert.equal(confirmationRows({...eligible,confirmationIds}),undefined);
  }
  assert.equal(confirmationRows({...eligible,differences:[camera,ratio,tone,tone]}),undefined);
  assert.equal(confirmationRows({...eligible,picked:['camera','camera']}),undefined);
});

test('late operation results only match their original creation, request and action',()=>{
  const request={creationKey:'original-draft',requestId:'original-request',action:'apply'} as const;
  const result={creationKey:request.creationKey,requestId:request.requestId,state:'applied',receiptId:'original-receipt',draftRevision:'v2'} as const;
  assert(belongsToRequest(request,result));
  assert(!belongsToRequest(request,{...result,creationKey:'different-draft'}));
  assert(!belongsToRequest(request,{...result,requestId:'newer-request'}));
  assert(!belongsToRequest(request,{...result,state:'undone'}));
  assert(!belongsToRequest(request,{...result,receiptId:''}));
  assert(!belongsToRequest(request,null));
  assert(belongsToRequest(request,{...request,state:'unknown',reason:{code:'RESULT_UNKNOWN',message:'暂未核对',keys:[]}}));
});

test('restart recovery stores only original request keys, with independent lookup and cleanup',()=>{
  const contents=new Map<string,string>();
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    get length(){return contents.size;},
    key(index:number){return [...contents.keys()][index]??null;},
    getItem(key:string){return contents.get(key)??null;},
    setItem(key:string,value:string){contents.set(key,value);},
    removeItem(key:string){contents.delete(key);},
  }});
  try {
    const apply={creationKey:'draft-a',requestId:'original-a',action:'apply'} as const;
    const undo={creationKey:'draft-b',requestId:'original-b',action:'undo'} as const;
    const intent={...apply,approval:'must-not-persist'};
    rememberRecoveryKey(intent);
    rememberRecoveryKey(undo);
    contents.set('yingzuo.portrait-look.pending-v2:corrupt','{not json');
    assert.deepEqual(readRecoveryKeys(),[apply,undo]);
    assert(![...contents.values()].some(value=>value.includes(intent.approval)));
    forgetRecoveryKey(apply);
    assert.deepEqual(readRecoveryKeys(),[undo]);
  } finally {
    if(original)Object.defineProperty(globalThis,'localStorage',original);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});
