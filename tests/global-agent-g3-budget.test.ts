import test from 'node:test';
import assert from 'node:assert/strict';
import {authorize} from '../src/background/global-agent-g3-policy';
import type {PreparedTask,TaskGrant} from '../src/shared/global-agent-g3';

const scope={workspaceId:'fixture',sessionId:'test',revision:1};
const p:PreparedTask={taskId:'task',scope,plan:{id:'series',revision:1,digest:'preview'},channel:'synthetic-job-manager',unit:'local-unit',unitCost:2,assetRefs:[{id:'fixture-photo',revision:'current'}],shots:Array.from({length:9},(_,i)=>({id:String(i),ratio:'3:4',referenceIds:['fixture-photo'],purpose:'test'}))};
const g:TaskGrant={taskId:p.taskId,scope,plan:p.plan,channel:p.channel,assets:p.assetRefs,actions:['generate','retry'],maxAttempts:11,maxOutputs:11,unit:p.unit,costCeiling:22,expiresAt:100};
test('nine synthetic shots fit exactly; retakes require explicit finite allowance',()=>{
 assert.equal(authorize(p,g,scope,99,'generate',9),g);
 assert.throws(()=>authorize(p,g,scope,99,'retry',10),/LIMIT/);
 assert.doesNotThrow(()=>authorize(p,{...g,maxExtraOutputs:2},scope,99,'retry',11));
 for(const change of [{costCeiling:17},{maxAttempts:8},{maxOutputs:8},{costCeiling:Infinity},{maxExtraOutputs:-1}])assert.throws(()=>authorize(p,{...g,...change},scope,99,'generate',9),/LIMIT/);
});
test('scope, plan, asset revision, requested action, expiration and unit are checked independently',()=>{
 for(const change of [{assets:[]},{assets:[{id:'fixture-photo',revision:'old'}]},{actions:[]},{expiresAt:99},{scope:{...scope,revision:0}},{plan:{...p.plan,digest:'wrong'}},{unit:'USD'}])assert.throws(()=>authorize(p,{...g,...change} as TaskGrant,scope,99,'generate',9));
 assert.throws(()=>authorize(p,null,scope,99,'generate',9));
});
