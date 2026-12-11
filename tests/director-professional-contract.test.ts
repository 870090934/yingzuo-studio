import assert from 'node:assert/strict';
import test from 'node:test';
import {buildDirectorAdvisoryInstructions as build,directorProfessionalContract as pack,type DirectorWorkflow} from '../src/shared/global-agent-professional/professional-contract';
import {buildProfessionalSystemPrompt} from '../src/shared/global-agent-professional';
import rolePackage from '../src/shared/global-agent-professional/role-package.json';
import notes from '../src/shared/global-agent-professional/review-notes.json';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';

const [director]=rolePackage.roles;

test('P05-01 / AG-03 workflow content resolves registered facets and keeps approved G2 targets distinct from advice',()=>{
  assert.deepEqual([pack.roleId,pack.roleVersion],[director.id,director.version]);
  assert.deepEqual(pack.tools.map(t=>t.tool).sort(),director.bindings.tools.map(t=>t.name).sort());
  assert.deepEqual(pack.roleOutputSchema,director.output.schema);
  for (const [task,workflow] of Object.entries(pack.workflow)) {
    const result=build(task as DirectorWorkflow);
    assert.ok(result.startsWith(director.systemPrompt));
    assert.ok(result.includes(workflow.instructions));
    for (const domain of workflow.facets) {
      const facet=pack.knowledge.find(f=>f.domain===domain);
      assert.ok(facet && result.includes(facet.guidance));
    }
  }
  for (const {libraries} of pack.knowledge) {
    for (const owner of libraries) assert.ok(Object.hasOwn(workspaceParameterLibraries,owner),owner);
  }
  assert.deepEqual(pack.ownerTargets.map(t=>[t.owner,t.field,t.scope]),[
    ['camera_variation','aspect_ratio','module'],['camera_variation','focal_length','module'],
    ['lighting','CR','module'],['lighting','LH','layer'],
  ]);
  assert.match(build('mix'),/主方案、辅助方案及各自作用对象/);
  assert.match(build('regional'),/叶区修订、操作、属性、选项及通道/);
});

test('P05-02 / AG-04 a scoped series retains a specified costume anchor and untrusted selectors cannot become instructions',()=>{
  const series=build('series',{facets:['分镜']});
  assert.match(series,/若委托已指定双层袖口或胸针/);
  assert.match(series,/被遮挡/);
  const marker='本地待审简报-SYNTHETIC';
  assert.ok(!build('review',{facets:[marker],reviewCaseIds:[marker]}).includes(marker));
  assert.throws(()=>build(marker as DirectorWorkflow),/未登记/);
  const review=build('review',{reviewCaseIds:[notes[0].id]});
  assert.ok(review.includes(notes[0].advice));
  assert.ok(!build('review').includes(notes[0].advice));
  assert.equal(buildProfessionalSystemPrompt(),director.systemPrompt);
});

test('P05-03/04 discovery and professional descriptions do not activate a model, write RPC or recovery path',()=>{
  assert.equal(pack.modelBindings.implicitFallback,false);
  assert.equal(pack.modelBindings.grantsFromModel,false);
  assert.notDeepEqual(pack.modelBindings.reasoning.requires,pack.modelBindings.execution.requires);
  assert.deepEqual(pack.stageRouting.agentTools,[]);
  assert.equal(pack.tools.every(t=>t.op==='agent.read'),true);
  assert.equal(pack.tools.some(t=>String(t.tool).startsWith('functionBindings.')||String(t.tool).startsWith('job.')),false);
  assert.deepEqual(pack.specialOwners.filter(t=>t.read==='discovery-only').map(t=>t.owner),['portrait_look','preparation']);
  assert.equal(pack.adoption.undoConfirm,'agent.undoConfirm');
});

test('B13 six suggestion areas keep receipts and visual evidence outside text-only advice',()=>{
  const prompt=build('review');
  assert.deepEqual(Object.keys(pack.suggestionAreas),['reference','profession','editor','local_edit','generation_options','plan']);
  for(const [key,spec] of Object.entries(pack.suggestionAreas))assert.ok(prompt.includes(key+'（'+spec.name+'）：'+spec.guidance));
  assert.match(prompt,/不填 visible/);
  assert.match(prompt,/未知前提放入 unknowns/);
  assert.match(pack.suggestionAreas.plan.guidance,/缺少共同事务时仅分项建议/);
  assert.match(pack.suggestionAreas.reference.guidance,/实际随请求发送分别核准/);
});
