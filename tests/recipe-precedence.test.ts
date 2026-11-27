import {test} from 'node:test';
import assert from 'node:assert/strict';
import fixtures from '../collaboration/experience/spec/P12/fixtures/routing-and-content.json';
import {resolveRecipeContent,resolveRecipeRoute,type ContentBinding,type RouteBinding} from '../src/shared/recipe-precedence';

for(const row of fixtures.routeCases)test('route: '+row.id,()=>{
  assert.deepEqual(resolveRecipeRoute(row.stage,row.bindings as RouteBinding[]),row.expected);
});
for(const row of fixtures.contentCases)test('recipe content: '+row.id,()=>{
  assert.deepEqual(resolveRecipeContent(row.entries as ContentBinding[]),row.expected);
});
