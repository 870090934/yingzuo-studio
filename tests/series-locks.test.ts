import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assertStoryboardEdit, emptyStoryboardShot, freezeStoryboard, readStoryboardPlan} from '../src/shared/storyboard';
import {newStoryboard, storyboardPresets} from '../src/shared/storyboard-presets';

test('P08 shot lock protects content and relative position until an explicit unlock', () => {
  const original = newStoryboard(storyboardPresets[0]);
  const plan = {...original, shots: original.shots.map((shot,index) => index === 1 ? {...shot,locked:true as const} : shot)};
  const locked = plan.shots[1];
  assert.equal(readStoryboardPlan(plan).shots[1].locked, true);
  assert.equal(freezeStoryboard(plan)[1].shot.locked, true);
  assert.throws(() => assertStoryboardEdit(plan,{...plan,shots:[plan.shots[0],...plan.shots.slice(2)]}), /不能删除/);
  assert.throws(() => assertStoryboardEdit(plan,{...plan,shots:[locked,plan.shots[0],...plan.shots.slice(2)]}), /相对顺序/);
  const changed = {...plan,shots:plan.shots.map(shot => shot.id === locked.id ? {...shot,camera:'局部修改',locked:undefined} : shot)};
  assert.throws(() => assertStoryboardEdit(plan,changed), /先明确解锁/);
  const unlocked = {...plan,shots:plan.shots.map(shot => shot.id === locked.id ? {...shot,locked:undefined} : shot)};
  assert.doesNotThrow(() => assertStoryboardEdit(plan,unlocked));
  assert.doesNotThrow(() => assertStoryboardEdit(unlocked,changed));
  assert.doesNotThrow(() => assertStoryboardEdit(plan,{...plan,shots:[emptyStoryboardShot(),...plan.shots]}));
});

test('P08 existing series locks guard the original wire values and leave legacy unprotected plans readable', () => {
  const original = newStoryboard(storyboardPresets[0]);
  const brief = {...original.brief,ratio:'3:4' as const,ratioLocked:true,facts:{scene:{text:'合成构图',locked:true}}};
  const plan = {...original,brief};
  assert.throws(() => assertStoryboardEdit(plan,{...plan,brief:{...brief,ratio:'1:1',ratioLocked:false}}), /全组画幅已锁定/);
  assert.throws(() => assertStoryboardEdit(plan,{...plan,brief:{...brief,facts:{scene:{text:'新的文字',locked:false}}}}), /已锁定/);
  assert.doesNotThrow(() => assertStoryboardEdit(plan,{...plan,brief:{...brief,ratioLocked:false}}));
  assert.ok(readStoryboardPlan(original).shots.every(shot => !shot.locked));
});
