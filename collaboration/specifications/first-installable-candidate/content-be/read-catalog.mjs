// Pure host readback: no custom library, user card, database, job or network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readOwners,catalog,visibleLooks} from '../../../../src/background/look-owners.ts';
const plan=JSON.parse(readFileSync(new URL('./card-changes.json',import.meta.url),'utf8'));
const owners=await readOwners(async()=>undefined);
const looks=visibleLooks(catalog(owners));
assert.equal(looks.length,49);
const willApply=process.argv[2]==='--candidate';
const rows=plan.cards.map(c=>{
  const expected=c.decision==='HOLD_P07'?c.preserve:willApply?c.after:c.before;
  const look=looks.find(l=>l.id===c.id);
  assert.ok(look);
  if(expected.expression)assert.deepEqual(look.brief,{full:expected.expression.full,short:expected.expression.short});
  if(expected.description!==undefined)assert.equal(look.description,expected.description);
  const revision=willApply?c.plannedRevision:c.revisionInCandidate;
  const suffix=Object.values(owners).map(o=>o.ref.libraryDigest).join('.');
  assert.equal(look.revision,revision+'.'+suffix);
  return {id:look.id,revision:look.revision,description:look.description,full:look.brief.full,short:look.brief.short};
});
console.log(JSON.stringify({stage:willApply?'candidate':'baseline',owners:Object.keys(owners),rows},null,2));
