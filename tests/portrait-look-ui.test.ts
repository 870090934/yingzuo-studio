import test from 'node:test';
import assert from 'node:assert/strict';
import type {Difference} from '../src/shared/portrait-look';
import {confirmationRows} from '../src/ui/portrait-look/operation-display';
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
