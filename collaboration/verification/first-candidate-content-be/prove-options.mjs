// Compare both fixed sources through their own catalogue compiler and owner registry.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const ids=['PL-F07-01','PL-F07-02','PS25','PS37','PS43'];
const base='81fd564dfb815d5b5f3ecb886a67d74540bf3383';
const revised='1a9fe73cb34068ffd8472440a0c904af7376ab40';
async function read(revision){
  const root=resolve('dist','b-e-r1',revision);
  mkdirSync(root,{recursive:true});
  const archive=join(root,'base.tar');
  execFileSync('git',['archive','--format=tar','--output',archive,revision,'src']);
  execFileSync('tar',['-xf',archive,'-C',root]);
  const {readOwners,catalog,owners,optionGroups}=await import(pathToFileURL(join(root,'src/background/look-owners.ts')).href);
  const libraries=await readOwners(async()=>undefined),entries=catalog(libraries);
  const refs=owners.map(owner=>libraries[owner].ref);
  assert.equal(refs.length,6);
  const cards=ids.map(id=>{
    const {summary,modules}=entries.find(row=>row.summary.id===id&&!row.archived);
    const bindings=Object.entries(modules).flatMap(([owner,choice])=>optionGroups(libraries[owner],choice)
      .map(({v,ids})=>({owner,variableId:v.id,optionIds:ids})));
    assert.ok(bindings.length);
    return {summary,modules,bindings};
  });
  return {refs,cards};
}
const r1=await read(base),r2=await read(revised);
assert.deepEqual(r1.refs,r2.refs);
const cards=r1.cards.map((prior,i)=>{
  const next=r2.cards[i];
  assert.deepEqual(prior.modules,next.modules);
  assert.deepEqual(prior.bindings,next.bindings);
  const suffix=r1.refs.map(o=>o.libraryDigest).join('.');
  assert.equal(prior.summary.revision,'1.'+suffix);
  assert.equal(next.summary.revision,'2.'+suffix);
  return {id:prior.summary.id,source:prior.summary,current:next.summary,modules:prior.modules,bindings:prior.bindings};
});
console.log(JSON.stringify({base,revised,ownerRefs:r1.refs,cards},null,2));
