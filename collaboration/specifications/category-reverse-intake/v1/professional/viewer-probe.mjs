// Synthetic contract oracle only. Input is a host-filtered disclosure projection, never a raw job.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const spec=JSON.parse(readFileSync(new URL('./viewer-contract.json',import.meta.url),'utf8'));
function project(record,identity,purpose){
  assert.ok(spec.purposes.includes(purpose));
  return spec.parts.map(({key,missing})=>{
    const s=record.parts?.[key];
    if(!s||!s.verified)return {key,unavailable:missing};
    if(spec.recordIdentity.some(k=>!identity[k]||identity[k]!==s.identity?.[k]))return {key,unavailable:'来源或尝试不匹配'};
    if(!record.rights?.includes(purpose)||!s.rights?.includes(purpose)||!s.approvedProjection?.[purpose])return {key,unavailable:'该用途不可用'};
    return {key,text:s.approvedProjection[purpose]};
  });
}
const id=Object.fromEntries(spec.recordIdentity.map(k=>[k,'synthetic-'+k]));
const part=(p,rights)=>({verified:true,identity:id,rights,approvedProjection:p});
const record={rights:spec.purposes,parts:{original:part({view:'源正文',copy:'脱敏复制正文'},['view','copy']),sent:part({view:'出站正文'},['view'])}};
const initial=JSON.stringify(record);
const [a,b,c]=project(record,id,'view');
assert.equal(a.text,'源正文');assert.equal(b.text,'出站正文');assert.ok(c.unavailable);
const copy=project(record,id,'copy');assert.equal(copy[0].text,'脱敏复制正文');assert.ok(!copy[1].text);
assert.ok(project(record,id,'save-with-asset').every(x=>!x.text));
assert.ok(project(record,{...id,attemptId:'different'},'view').every(x=>!x.text));
assert.ok(project({rights:[],parts:record.parts},id,'view').every(x=>!x.text));
assert.ok(project({},id,'view').every(x=>x.unavailable));
const preflight={...record,parts:{sent:{...record.parts.sent,verified:false}}};
assert.ok(project(preflight,id,'view')[1].unavailable);
const withDescription={...record,parts:{description:part({'save-with-asset':'真实随图说明'},['save-with-asset'])}};
assert.equal(project(withDescription,id,'save-with-asset')[2].text,'真实随图说明');
assert.ok(project(withDescription,id,'view')[2].unavailable);
assert.equal(JSON.stringify(record),initial);
console.log(JSON.stringify({scope:'spec-only',cases:['distinct-original-and-sent','missing-description','copy-filter','save-denied','attempt-mismatch','revoked','old-all-missing','preflight-not-sent','authorized-description-save','save-not-view','read-only'],remoteCalls:0}));
