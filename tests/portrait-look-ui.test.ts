import test from 'node:test';
import assert from 'node:assert/strict';
import type {Difference} from '../src/shared/portrait-look';
import {confirmationRows} from '../src/ui/portrait-look/operation-display';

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
