import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMockAdapter} from '../src/mockAdapter';
import type {InspectChoice, PortraitLookAdapter} from '../src/view';

const street={creationKey:'street',lookId:'PS18',picked:[],mode:'full'} as const;
const inspect=(adapter:PortraitLookAdapter, overrides:Partial<InspectChoice>={})=>adapter.inspect({...street,...overrides});

async function approve(adapter:PortraitLookAdapter,picked:string[],requestId:string,overrides:Partial<InspectChoice>={}){
  const view=await inspect(adapter,{picked,...overrides});
  assert(view.approval);
  return adapter.dispatch({creationKey:view.creationKey,requestId,action:'apply',approval:view.approval});
}

test('read-only preview offers four change types and excludes locked, conflicting and unsupported picks',async()=>{
  const {adapter}=createMockAdapter(0);
  const baseline=await inspect(adapter);
  assert.deepEqual(baseline.differences.slice(0,4).map(row=>row.kind),['add','replace','remove','reconfirm']);
  assert.deepEqual(baseline.differences.slice(4).map(row=>row.state),['locked','conflict','unsupported']);
  const blocked=await inspect(adapter,{picked:['flash','warm']});
  assert.equal(blocked.approval,undefined);
  assert(blocked.stopReason);
  const proposed=await inspect(adapter,{picked:['flash','clamp','remove-dot','reconfirm-frame']});
  assert(proposed.approval);
  assert.match(proposed.preview.full.join(''),/前景人物明亮/);
  assert.match(proposed.preview.short.join(''),/数码高光轻截断/);
  assert.doesNotMatch(proposed.preview.short.join(''),/旧背景网点/);
  const reread=await inspect(adapter);
  assert.deepEqual(reread.preview,baseline.preview);
  assert.deepEqual(reread.receipts,[]);
});

test('style changes preserve the current creation, followed by consecutive receipts and exact undo',async()=>{
  const {adapter}=createMockAdapter(0);
  const first=await approve(adapter,['flash','clamp','remove-dot','reconfirm-frame'],'apply-1');
  assert.equal(first.state,'applied');
  const alternate=await inspect(adapter,{lookId:'ST-COSPLAY'});
  assert.equal(alternate.differences[0].before,'近轴相机直闪');
  const second=await approve(adapter,['portrait-lens'],'apply-2',{lookId:'ST-COSPLAY',mode:'short'});
  assert.equal(second.state,'applied');
  const history=await inspect(adapter);
  assert.deepEqual(history.receipts.map(receipt=>receipt.lookTitle),['指定妆服 Cosplay','夜间直闪 CCD']);
  assert.deepEqual(history.receipts.map(receipt=>receipt.mode),['short','full']);
  const reversed=await adapter.dispatch({creationKey:'street',requestId:'undo-1',action:'undo',receiptId:first.receiptId!});
  assert.equal(reversed.state,'undone');
  const restored=await inspect(adapter);
  assert.match(restored.preview.full.join(''),/85 mm/);
  assert.match(restored.preview.full.join(''),/旧网点层/);
  assert.equal(restored.differences.find(row=>row.id==='reconfirm-frame')?.state,'available');
  assert.equal(restored.receipts[0].reverses,first.receiptId);
  assert.equal(restored.receipts[0].changes.find(row=>row.id==='flash')?.kind,'remove');
});

test('an earlier receipt cannot undo a later overlapping change',async()=>{
  const {adapter}=createMockAdapter(0);
  const first=await approve(adapter,['flash'],'first');
  await approve(adapter,['soft-light'],'other',{lookId:'ST-COSPLAY'});
  const before=await inspect(adapter);
  const refusal=await adapter.dispatch({creationKey:'street',requestId:'would-overwrite',action:'undo',receiptId:first.receiptId!});
  assert.equal(refusal.state,'blocked');
  const after=await inspect(adapter);
  assert.deepEqual(after.preview,before.preview);
  assert.equal(after.receipts.find(receipt=>receipt.id===first.receiptId)?.canUndo,false);
});

test('plans and history belong to their creation; both modes retain costume anchors and selected reference role',async()=>{
  const {adapter}=createMockAdapter(0);
  const plan=await inspect(adapter,{picked:['flash']});
  const mismatch=await adapter.dispatch({creationKey:'costume',requestId:'wrong',action:'apply',approval:plan.approval!});
  assert.equal(mismatch.state,'expired');
  await approve(adapter,['flash'],'valid');
  const other=await inspect(adapter,{creationKey:'costume',lookId:'ST-COSPLAY'});
  assert.equal(other.context.name,'指定妆服');
  assert.equal(other.context.references[0].use,'仅使用抬腕');
  for(const mode of ['full','short'] as const){
    assert.match(other.preview[mode].join(''),/双层袖口.*左襟圆胸针.*折叠扇/);
    assert.doesNotMatch(other.preview[mode].join(''),/街角样片/);
  }
  assert.deepEqual(other.receipts,[]);
});

test('unknown response is queried by original request and duplicate dispatch does not make a second receipt',async()=>{
  const {adapter,next}=createMockAdapter(0);
  const view=await inspect(adapter,{picked:['flash','clamp']});
  const operation={creationKey:'street',requestId:'lost',action:'apply',approval:view.approval!} as const;
  next('lost-applied');
  assert.equal((await adapter.dispatch(operation)).state,'unknown');
  assert.equal((await adapter.dispatch(operation)).state,'unknown');
  assert.equal((await adapter.check('costume','lost')).state,'unknown');
  assert.equal((await adapter.check('street','lost')).state,'unknown');
  const resolved=await adapter.check('street','lost');
  assert.equal(resolved.state,'applied');
  assert.equal((await adapter.dispatch(operation)).receiptId,resolved.receiptId);
  assert.equal((await inspect(adapter)).receipts.length,1);
});

test('unknown rejection leaves the preview and receipt history unchanged',async()=>{
  const {adapter,next}=createMockAdapter(0);
  next('lost-rejected');
  assert.equal((await approve(adapter,['flash'],'rejected')).state,'unknown');
  assert.equal((await adapter.check('street','rejected')).state,'unknown');
  assert.equal((await adapter.check('street','rejected')).state,'blocked');
  const after=await inspect(adapter);
  assert.equal(after.receipts.length,0);
  assert.doesNotMatch(after.preview.full.join(''),/近轴/);
});

test('expired plan cannot be reused; a new explicit approval can apply',async()=>{
  const {adapter,next}=createMockAdapter(0);
  next('expired');
  const expired=await approve(adapter,['flash'],'old');
  assert.equal(expired.state,'expired');
  const newRead=await inspect(adapter);
  assert.deepEqual(newRead.receipts,[]);
  assert.equal((await approve(adapter,['flash'],'new')).state,'applied');
});

test('unknown undo keeps the original apply and reversal as separate traceable receipts',async()=>{
  const {adapter,next}=createMockAdapter(0);
  const first=await approve(adapter,['flash'],'original');
  next('lost-applied');
  const action={creationKey:'street',requestId:'lost-undo',action:'undo',receiptId:first.receiptId!} as const;
  assert.equal((await adapter.dispatch(action)).state,'unknown');
  assert.equal((await adapter.check('street','lost-undo')).state,'unknown');
  const settled=await adapter.check('street','lost-undo');
  assert.equal(settled.state,'undone');
  const history=(await inspect(adapter)).receipts;
  assert.equal(history.length,2);
  assert.equal(history[0].reverses,history[1].id);
  assert.equal(history[1].canUndo,false);
});
