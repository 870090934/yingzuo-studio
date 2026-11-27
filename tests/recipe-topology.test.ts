import test from 'node:test';
import assert from 'node:assert/strict';
import recipe from '../collaboration/experience/spec/P12/fixtures/recipe-parallel.json';
import single from '../collaboration/experience/spec/P12/fixtures/recipe-legacy-preparation.json';
import {inspectRecipeTopology} from '../src/shared/recipe-topology';

test('local topology projects the signed P12 graph without editing the source',()=>{
  const source=JSON.stringify(recipe);
  assert.deepEqual(inspectRecipeTopology(recipe),[['decompose','describe'],['compose']]);
  assert.deepEqual(inspectRecipeTopology(single),[['decompose']]);
  assert.equal(JSON.stringify(recipe),source);
});
test('local topology rejects cycles, missing ports, ambiguous order and duplicate IDs',()=>{
  const cycle=structuredClone({...recipe,flow:{...recipe.flow,steps:recipe.flow.steps.map((step,index)=>
    index===0?{...step,dependsOn:['compose']}:step)}});
  assert.throws(()=>inspectRecipeTopology(cycle),/成环/);
  const missing=structuredClone({...recipe,flow:{...recipe.flow,steps:recipe.flow.steps.map((step,index)=>
    index===2?{...step,inputs:step.inputs.map(input=>({...input,outputPort:'missing'}))}:step)}});
  assert.throws(()=>inspectRecipeTopology(missing),/输入/);
  assert.throws(()=>inspectRecipeTopology({...recipe,flow:{...recipe.flow,kind:'sequence'}}),/顺序/);
  assert.throws(()=>inspectRecipeTopology({...recipe,flow:{kind:'dag',steps:[...recipe.flow.steps,recipe.flow.steps[0]]}}),/重复/);
});
