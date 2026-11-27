// Specification harness: compile synthetic inputs against existing parsers. No queue, accounts or providers.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DEFAULT_PREFS} from '../../../../../src/shared/defaults.ts';
import {DEFAULT_PREPARATION_PROMPTS} from '../../../../../src/shared/preparation-defaults.ts';
import {preparationPlan} from '../../../../../src/shared/preparation-snapshot.ts';
import {makeProfessionalProfile,matchProfessionalObservation,parseProfessionalResult} from '../../../../../src/shared/professional-reverse.ts';
import {MAX_PROMPT_LENGTH} from '../../../../../src/shared/types.ts';
const spec=JSON.parse(readFileSync(new URL('./templates.json',import.meta.url),'utf8'));
const contract=JSON.parse(readFileSync(new URL('./output-contract.json',import.meta.url),'utf8'));
const hash=s=>createHash('sha256').update(s).digest('hex');
const metrics=s=>({utf16:s.length,codePoints:[...s].length,utf8:Buffer.byteLength(s),sha256:hash(s)});
const profile=makeProfessionalProfile([]);
function allowedFields(p){
  if(!p.owner)return [];
  const {variables,labels}=profile.fields[p.owner];
  return variables.flatMap((id,i)=>{
    if(p.categoryId==='hair'&&!id.startsWith('hair_')||p.categoryId==='makeup'&&id.startsWith('hair_'))return [];
    return [{libraryId:p.owner,variableId:id,label:labels[i]}];
  });
}
function scoped(p,raw){
  const out=parseProfessionalResult(JSON.stringify(raw)),fields=allowedFields(p);
  for(const o of out.observations){
    assert.equal(o.group,p.allowedGroup);
    if(o.candidate){
      assert.ok(o.certainty==='observed');
      assert.ok(fields.some(f=>f.libraryId===o.candidate.libraryId&&f.variableId===o.candidate.variableId));
    }
  }
  return out;
}
const ids=spec.processors.map(p=>p.categoryId);
assert.deepEqual(ids,['white','sketch','wardrobe','hair','makeup','pose','scene','prop','lighting','composition']);
assert.equal(spec.legacyDecompose.countsAsCategory,false);
const reports=[];
for(const p of spec.processors.filter(p=>p.outputMode==='structured_text')){
  const fields=allowedFields(p);
  const instruction=[p.template,...contract.instruction,JSON.stringify({group:p.allowedGroup,fields})].join('\n');
  assert.ok(instruction.length<=MAX_PROMPT_LENGTH);
  const ok=scoped(p,p.synthetic),observation=ok.observations[0],mutate=fn=>{
    const next=structuredClone(ok);fn(next.observations[0]);return next;
  };
  const match=matchProfessionalObservation(observation,profile);
  if(observation.candidate)assert.ok(match.optionId&&['matched','review'].includes(match.status));
  else assert.equal(match.status,'observation');
  scoped(p,mutate(o=>{o.certainty='unknown';o.evidence='来源图中此处被遮住';o.interpretation='无法辨认';o.candidate=null;}));
  const wrongGroup=p.allowedGroup==='other'?'wardrobe':'other';
  assert.throws(()=>scoped(p,mutate(o=>{o.group=wrongGroup;})));
  assert.throws(()=>scoped(p,mutate(o=>{o.outputAssetId='fake-result';})));
  assert.throws(()=>scoped(p,mutate(o=>{o.certainty='unknown';o.candidate={libraryId:'makeup_styling',variableId:'brow',value:'未知'};})));
  assert.throws(()=>scoped(p,mutate(o=>{o.candidate={libraryId:'unregistered',variableId:'unknown',value:'测试值'};})));
  if(p.categoryId==='hair'||p.categoryId==='makeup'){
    assert.throws(()=>scoped(p,mutate(o=>{o.candidate={libraryId:'makeup_styling',variableId:p.categoryId==='hair'?'brow':'hair_part',value:'错区'};})));
  }
  assert.throws(()=>scoped(p,{...ok,observations:[observation,observation]}));
  reports.push({categoryId:p.categoryId,outputMode:p.outputMode,syntheticMatch:match.status,optionId:match.optionId??null,
    checks:['valid','occluded-unknown','foreign-group','extra-asset-field','unknown-with-candidate','unregistered-owner','duplicate-row',...(['hair','makeup'].includes(p.categoryId)?['sibling-scope']:[])],
    offeredFields:fields.length,compiledInstruction:metrics(instruction),response:metrics(JSON.stringify(ok))});
}
for(const kind of ['white','sketch','decompose']){
  const prefs=structuredClone(DEFAULT_PREFS);
  const req={kind:'generate',sourceId:'fixture-source',characterId:'not-selected'};
  const plan=()=>preparationPlan(req,[kind],false,[],[],prefs,[]);
  const [row]=plan().preparations,s=row.snapshot;
  assert.equal(s.preparation.referencePolicy,'source-only');assert.equal(s.sourceId,req.sourceId);
  assert.equal(s.count,1);assert.equal(s.ratio,kind==='decompose'?'3:4':'auto');
  assert.equal(s.identity,undefined);assert.equal(plan().generation,undefined);
  assert.ok(s.preparation.instruction.startsWith(DEFAULT_PREPARATION_PROMPTS[kind]+'\n\n'));
  const customized='本次合成版 '+kind;
  prefs.preparationPrompts[kind]=customized;
  const changed=plan().preparations[0].snapshot.preparation;
  assert.ok(changed.instruction.startsWith(customized+'\n\n'));assert.notEqual(changed.version,s.preparation.version);
  assert.throws(()=>preparationPlan({...req,sourceId:undefined},[kind],false,[],[],prefs,[]));
  prefs.preparationPrompts[kind]='测'.repeat(24001);assert.throws(plan);
  reports.push({categoryId:kind,legacyOnly:kind==='decompose',outputMode:'image',compiledInstruction:metrics(s.preparation.instruction),templateVersion:s.preparation.version,
    checks:['one-source','one-output','ratio','no-identity','no-following-generation','verbatim-default','custom-frozen-version','missing-source','oversize-body']});
}
console.log(JSON.stringify({baseline:spec.baseline,level:'offline-contract-only',callsSubmitted:0,remoteCost:null,reports},null,2));
