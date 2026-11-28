const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const [tree,output]=process.argv.slice(2);
const {getDirectorDraftGuidance,directorProfessionalContract,buildDirectorAdvisoryInstructions}=
 require(path.join(tree,'src/shared/global-agent-professional/professional-contract.ts'));
const schema=require(path.join(tree,'collaboration/experience/packages/p06-draft/scope/agent-tools.schema.json'));
const approved=schema.oneOf.map(rule=>schema.$defs[rule.$ref.split('/').at(-1)].properties.op.const);
const denied=['p06.apply','p06.undo','p06.confirm','draft.save','job.create','p06.readDraft ', 'p06.ReadDraft','p06.preview.legacy','outside role RECOVERY_801'];
function permutations(items){
 if(!items.length)return [[]];
 return items.flatMap((item,index)=>permutations(items.filter((_,k)=>k!==index)).map(tail=>[item,...tail]));
}
const all=getDirectorDraftGuidance(approved);
let orders=0, mutationChecks=0;
const originalContract=JSON.stringify(directorProfessionalContract);
const advisoryBefore=buildDirectorAdvisoryInstructions('series');
for(let mask=0;mask<2**approved.length;mask++){
 const granted=approved.filter((_,index)=>mask&(1<<index));
 for(const order of permutations(granted)){
  const view=getDirectorDraftGuidance(Object.freeze([...denied,...order,...order]));
  assert.deepEqual(Object.keys(view).sort(),['instructions','tools']);
  assert.deepEqual(view.tools.map(t=>t.op),granted);
  for(const fromFull of all.tools)assert.equal(view.instructions.includes(fromFull.description),granted.includes(fromFull.op));
  assert.equal(denied.some(s=>view.instructions.includes(s)),false);
  for(const tool of view.tools){
   assert.deepEqual(Object.keys(tool).sort(),['description','op']);
   tool.description='altered local rendering';
   ++mutationChecks;
  }
  const reloaded=getDirectorDraftGuidance(granted);
  assert.equal(reloaded.instructions.includes('altered local rendering'),false);
  assert.deepEqual(reloaded.tools,all.tools.filter(t=>granted.includes(t.op)));
  ++orders;
 }
}
assert.equal(JSON.stringify(directorProfessionalContract),originalContract);
assert.equal(buildDirectorAdvisoryInstructions('series'),advisoryBefore);
assert.equal(denied.some(s=>JSON.stringify(getDirectorDraftGuidance(denied)).includes(s)),false);
const report={revision:'52aede6ad69319d118780bf8f500c212da5c13fa',approved,orders,mutationChecks,
 subsets:2**approved.length,deniedVariants:denied.length,unchangedBaseContract:true,scope:'pure display projection'};
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
