// Run at the repository root. Reads pinned Git blobs; never writes a catalogue or user data.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const contract=JSON.parse(readFileSync(new URL('./card-changes.json',import.meta.url),'utf8'));
const {source,cards}=contract;
const files=[...new Set(cards.map(c=>c.file))];
const read=(rev,file)=>JSON.parse(execFileSync('git',['show',rev+':'+file],{encoding:'utf8',maxBuffer:12000000}));
const rows=doc=>Array.isArray(doc)?doc:doc.cards;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ePatches=read(source.E,'collaboration/research/YZ-NIGHT-20261126-E/candidate-patches.json').patches;
const proposedMode=process.argv[2]==='--candidate';
const target=proposedMode?process.argv[3]:source.baseline;
assert.ok(target && /^[0-9a-f]{40}$/.test(target),'pass a fixed 40-character candidate SHA');
let active=0,held=0,count=0;
for(const file of files){
  const old=read(source.baseline,file),installed=read(source.installed,file),five=read(source.Bfive,file);
  const earlier=read(contract.earlierIntegration,file),actual=read(target,file),expected=structuredClone(old);
  assert.deepEqual(installed,old,'installed to candidate catalogue drift');
  for(const c of cards.filter(c=>c.file===file)){
    const pick=doc=>rows(doc).find(r=>r.id===c.id);
    const b=pick(old),next=pick(five),e=pick(expected);
    assert.equal(b.revision,c.revisionInCandidate);assert.equal(pick(earlier).revision,c.revisionInEarlierIntegration);
    if(c.decision==='HOLD_P07'){
      assert.deepEqual(c.allowedFields,[]);assert.deepEqual(b,next);
      assert.deepEqual(pick(read(source.Bsix,file)).expression,c.pendingAlternative.expression);
      for(const [field,v] of Object.entries(c.preserve))assert.deepEqual(b[field],v);
      held++;continue;
    }
    const changed=Object.keys(next).filter(k=>JSON.stringify(b[k])!==JSON.stringify(next[k]));
    assert.deepEqual([...c.allowedFields].sort(),changed.sort());
    for(const k of c.allowedFields){
      assert.deepEqual(b[k],c.before[k]);
      if(k!=='description'&&k!=='revision')assert.deepEqual(c.after[k],next[k]);
      if(proposedMode)e[k]=c.after[k];
    }
    if(c.sharedDescription){
      const joined=c.sharedDescription,oldPatch=ePatches.find(p=>p.stableId===c.id);
      assert.equal(digest({description:b.description}),oldPatch.beforeHash);
      assert.equal(joined.researchEExpectedOriginalHash,oldPatch.beforeHash);
      assert.equal(joined.researchE,oldPatch.fieldChanges.description.after);
      assert.equal(joined.baseline,b.description);assert.equal(joined.researchB,next.description);
      assert.equal(joined.proposal,c.after.description);
      assert.equal(c.after.revision,c.after.description===next.description?next.revision:String(Number(next.revision)+1));
    } else assert.equal(c.after.revision,next.revision);
    active++;
  }
  assert.deepEqual(actual,expected,'catalogue differs from approved batch including unrelated fields');
  count+=rows(actual).length;
}
assert.equal(active,5);assert.equal(held,1);assert.equal(count,49);
console.log(JSON.stringify({mode:proposedMode?'candidate-fixed-text':'specification-preflight',target,active,held,visibleCards:count}));
