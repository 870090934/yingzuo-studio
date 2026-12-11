import assert from 'node:assert/strict';
import test from 'node:test';
import schema from '../collaboration/experience/packages/p06-draft/scope/agent-tools.schema.json';
import {buildDirectorAdvisoryInstructions, directorProfessionalContract, getDirectorDraftGuidance} from '../src/shared/global-agent-professional/professional-contract';

const approved = schema.oneOf.map(ref => {
  const name = ref.$ref.split('/').pop() as 'readDraft'|'propose'|'preview'|'checkOperation';
  return schema.$defs[name].properties.op.const;
});

test('ED-06/09 原导演仅从当次宿主声明选择工具，16 种授权组合均可区分', () => {
  for (let mask = 0; mask < 2 ** approved.length; mask++) {
    const granted = approved.filter((_, i) => mask & (1 << i));
    const {tools, instructions} = getDirectorDraftGuidance([...granted, ...granted].reverse());
    assert.deepEqual(tools.map(tool => tool.op), granted);
    for (const tool of getDirectorDraftGuidance(approved).tools) {
      assert.equal(instructions.includes(tool.description), granted.includes(tool.op));
    }
  }
});

test('ED-09/19 人工操作、未知名称和历史调用不能扩权；撤权后结果独立', () => {
  const forged = ['p06.confirm','p06.undo','job.prepare','自定义岗位简报','p06.readDraft '];
  const oldView = getDirectorDraftGuidance(approved);
  oldView.tools.pop();
  assert.equal(getDirectorDraftGuidance(approved).tools.length, 4);
  const denied = getDirectorDraftGuidance(forged);
  assert.deepEqual(denied.tools, []);
  assert.match(denied.instructions, /未开放/);
  assert.ok(forged.every(value => !denied.instructions.includes(value)));
  assert.equal(directorProfessionalContract.tools.some(tool => tool.tool.startsWith('p06.')), false);
  assert.ok(!buildDirectorAdvisoryInstructions('series').includes(oldView.tools[0].description));
});

test('ED-14/20 差异与确认分离，锁、手改、排除、稳定镜和未知回执均有处置', () => {
  const {instructions} = getDirectorDraftGuidance(approved);
  for (const term of ['planRevision','shotId','本次要求','手改','显式清空','锁定','排除','previousValue',
    'nextValue','affectedShotIds','previewOnly','trustedConfirm','原 operationId','不换号重试']) {
    assert.ok(instructions.includes(term), term);
  }
});
