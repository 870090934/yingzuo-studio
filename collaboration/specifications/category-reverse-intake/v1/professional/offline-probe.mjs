// Specification harness: compile synthetic inputs against existing parsers. No queue, accounts or providers.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../../../../../src/shared/defaults.ts';
import {DEFAULT_PREPARATION_PROMPTS} from '../../../../../src/shared/preparation-defaults.ts';
import {preparationPlan} from '../../../../../src/shared/preparation-snapshot.ts';
import {makeProfessionalProfile,matchProfessionalObservation,parseProfessionalResult} from '../../../../../src/shared/professional-reverse.ts';
import {MAX_PROMPT_LENGTH} from '../../../../../src/shared/types.ts';
const spec=JSON.parse(readFileSync(new URL('./templates.json',import.meta.url),'utf8'));
const contract=JSON.parse(readFileSync(new URL('./output-contract.json',import.meta.url),'utf8'));
const hash=s=>createHash('sha256').update(s).digest('hex');
const metrics=s=>({utf16:s.length,codePoints:[...s].length,utf8:Buffer.byteLength(s),sha256:hash(s)});
const profile=makeProfessionalProfile([]);
const ids=spec.processors.map(p=>p.categoryId);
assert.deepEqual(ids,contract.classification.allowedIds);
assert.deepEqual([...new Set(contract.groups.flatMap(g=>g.categoryIds))].sort(),[...ids].sort());
assert.equal(ids.length,10);assert.equal(spec.legacyDecompose.countsAsCategory,false);
const reports=[];
for(const p of spec.processors){
  const m=p.textOutput, envelope=m.example;
  const fields=m.owner?profile.fields[m.owner].variables.filter(id=>p.categoryId==='hair'?id.startsWith('hair_'):p.categoryId==='makeup'?!id.startsWith('hair_'):true):[];
  const textInstruction=[m.template,contract.classification.text.instruction,JSON.stringify({group:m.group,library:m.owner,fields})].join('\n');
  assert.ok(textInstruction.length<=MAX_PROMPT_LENGTH);
  assert.deepEqual(Object.keys(p.modes),contract.hostFields.globalMode);
  assert.deepEqual(p.modes.both.parts,['text','image']);
  assert.ok(p.imageOutput.templateSource||contract.classification.image.unmappedAdapters.includes(p.categoryId));
  const fit=(rows)=>{
    const out=parseProfessionalResult(JSON.stringify({...envelope,observations:rows}));
    for(const o of out.observations){
      assert.equal(o.group,m.group);
      if(!o.candidate)continue;
      assert.equal(o.certainty,'observed');assert.equal(o.candidate.libraryId,m.owner);
      assert.ok(profile.fields[m.owner].variables.includes(o.candidate.variableId));
      if(p.categoryId==='hair'||p.categoryId==='makeup')assert.equal(o.candidate.variableId.startsWith('hair_'),p.categoryId==='hair');
    }
    return out;
  };
  fit(envelope.observations);
  const first=envelope.observations[0],match=matchProfessionalObservation(first,profile);
  if(first.candidate)assert.ok(match.optionId);
  fit([{...first,evidence:'已选图中该处被遮挡。',interpretation:'未知',certainty:'unknown',candidate:null}]);
  assert.throws(()=>fit([{...first,group:first.group==='other'?'pose':'other'}]));
  assert.throws(()=>fit([{...first,outputId:'forged-output'}]));
  assert.throws(()=>fit([{...first,candidate:{libraryId:'unknown',variableId:'other',value:'测试'}}]));
  assert.throws(()=>fit([first,first]));
  reports.push({categoryId:p.categoryId,modes:Object.keys(p.modes),textScope:m.group,textMatch:match.status,
    textInstruction:metrics(textInstruction),imageInstruction:p.imageOutput.template?metrics(p.imageOutput.template):'existing-preparation',checks:['scope','real-v2-metadata','unknown','foreign-group','extra-output-key','foreign-owner','duplicate']});
}
const prefs=structuredClone(DEFAULT_PREFS);
const template=DEFAULT_TEMPLATES.find(t=>t.kind==='reverse'&&t.id===prefs.quick.reverseTemplateId);
assert.ok(template);
const req={kind:'generate',sourceId:'fixture-source',reverseTemplateId:template.id};
for(const selection of [['reverse'],['reverse','white'],['reverse','sketch']]){
  const plan=preparationPlan(req,selection,false,[],DEFAULT_TEMPLATES,prefs,[]);
  assert.deepEqual(plan.preparations.map(x=>x.kind).sort(),[...selection].sort());
  const whole=plan.preparations.find(x=>x.kind==='reverse').snapshot;
  assert.equal(whole.reverseTemplate.id,template.id);
  assert.equal(whole.preparation.version,template.version);
  assert.ok(!whole.reverseMode&&whole.preparation.instruction.length>0&&!plan.generation);
  reports.push({selection,level:'existing-plan-only',templateId:template.id,version:template.version,checks:['independent-whole','existing-selected-template','no-generation']});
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
