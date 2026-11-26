// Compare shipped editorial content and offline fixtures with the pinned research sources.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const fixed='117b6a4cf6e40af42cce18c6d4742de86e3d0ef1';
const sourcePath='collaboration/research/ar-prep/2026-11-27/art-director/';
const blob=path=>JSON.parse(execFileSync('git',['show',fixed+':'+sourcePath+path],{encoding:'utf8',maxBuffer:3000000}));
const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
const localCases=read(new URL('./shots.json',import.meta.url));
const originals=blob('evidence/四例逐镜与参数.json');
assert.equal(localCases.length,originals.length);
for(const [i,original] of originals.entries()){
  const local=localCases[i];
  assert.equal(local.caseId,original.original);
  assert.deepEqual(local.sharedFacts,original.sharedFacts);
  assert.deepEqual(local.shots,original.shots.map(s=>({id:s.id,position:s.position,revision:s.planRevision,full:s.full,short:s.short,criterion:s.expectedVisible})));
  assert.deepEqual(local.suggestions,original.proposals.map(p=>({owner:p.owner,libraryVersion:p.versionBindings.libraryVersion,variableId:p.after.variableId,optionId:p.after.optionId,shots:p.applicableShots,visible:p.expectedEffect})));
}
const root='src/shared/global-agent-professional/';
const notes=read(root+'review-notes.json');
const previousNotes=blob('evidence/N4逐项溯源.json').cases;
assert.deepEqual(notes.map(n=>[n.id,n.category]),previousNotes.map(n=>[n.id,n.category]));
const revisedNotes=notes.filter((n,i)=>n.advice!==previousNotes[i].judgment).map(n=>n.id);
assert.deepEqual(revisedNotes,['PF07-N']);
const facets=read(root+'facets.json');
const previousFacets=blob('知识分面.json');
assert.deepEqual(facets.map(({guidance,...metadata})=>metadata),previousFacets.map(({guidance,...metadata})=>metadata));
const revisedFacets=facets.filter((f,i)=>f.guidance!==previousFacets[i].guidance).map(f=>f.domain);
assert.deepEqual(revisedFacets,['服装配饰','镜头构图']);
console.log(JSON.stringify({source:fixed,facets:facets.length,revisedFacets,n4Notes:notes.length,revisedNotes,shots:localCases.flatMap(c=>c.shots).length,ownerOptions:localCases.flatMap(c=>c.suggestions).length}));
