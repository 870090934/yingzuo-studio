// Offline research joins. Run from the repository root at the documented baseline.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {workspaceParameterLibraries as libraries} from '../../../../../../src/shared/parameter-catalog.ts';
import {preview,validateChoice} from '../../../../../../src/shared/configurator.ts';
import {freezeStoryboard,storyboardShotIssue} from '../../../../../../src/shared/storyboard.ts';
import {ART_STYLE_ID,ART_STYLE_VERSION} from '../../../../../../src/shared/art-style/catalog.ts';

const base='3a055f6a107a3521d0fa33ff3f2b60f87009fa1d', spec='8b36233395c14604fdb1643c3962e277638d422a';
const ar='738c03c4ccf3481d3d0391c62fc218784922cf08', n4='14725b3f6fe5888cabbdc3e90907b280d73ab8e1';
const pb='48b35e5a461bb25b3c923275eb97cd26aa0981dd', boundary='91d9edc22c42a516d3371b16f54f6fa386e85cff';
const packagePath='collaboration/specifications/ar-director-preparation/2026-11-27/v1/';
const night='collaboration/research/night-20261126/';
const pbPath='collaboration/research/prompt-budget-01/visual-semantics/evidence/逐项证据.json';
const cmd=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:12000000});
cmd('diff','--quiet',base,'--','src');
const get=(rev,path)=>cmd('show',rev+':'+path);
const fromGit=(rev,path)=>JSON.parse(get(rev,path).replace(/^\uFEFF/,''));
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8').replace(/^\uFEFF/,''));
const save=(name,obj)=>writeFileSync(new URL(name,import.meta.url),JSON.stringify(obj,null,2)+'\n');
const evidencePaths=new Set();
function cite(rev,path,slice){
  const ref=rev+':'+path;
  evidencePaths.add(ref);
  return {rev,path,slice};
}
const knowledge=fromGit(spec,packagePath+'knowledge_manifest.json');
const contract=fromGit(spec,packagePath+'review_contract.json');
const cases=fromGit(n4,night+'N4/evidence/cases.json');
const coverage=get(n4,night+'N4/coverage.tsv').trim().split(/\r?\n/).slice(1).map(line=>{
  const [id,status,owner,code,support,limit]=line.split('\t');
  return {id,status,owner,code,support,limit};
});
const classification=read('规则判断.json');
const ruleMap=new Map(classification.rules.map(r=>[r.id,r]));
const extraMap=new Map(classification.additional.map(r=>[r.id,r]));
const rules=coverage.map(original=>{
  const entry=ruleMap.get(original.id);
  assert.ok(entry && contract.categories.includes(entry.category));
  const [path,symbol]=original.code.split('#');
  // Some old pointers cite conceptual symbols rather than an export; record that explicitly.
  const present=get(base,path).includes(symbol);
  return {...entry,historicalCoverage:original,currentPointer:cite(base,path,symbol),symbolLiteralPresent:present,
    source:cite(n4,night+'N4/coverage.tsv',original.id)};
});
const results=cases.map(c=>{
  const [rule,side]=c.id.split('-'), entry=ruleMap.get(rule);
  const extra=extraMap.get(c.id);
  const category=extra?.category ?? (side==='P'?entry.positiveCategory:entry.negativeCategory);
  assert.ok(contract.categories.includes(category));
  return {id:c.id,category,judgment:extra?.judgment??(side==='P'?entry.positive:entry.negative),
    source:cite(n4,night+'N4/evidence/cases.json',c.id),exactInputs:c.inputs,scenario:c.scenario,priorOfflineResult:c.offlineActual,
    historicalEvidence:c.relatedEvidence,historicalLimit:c.coverageBoundary,productUnifiedDiagnostic:c.productUnifiedDiagnostic,agentAction:'advisory_only'};
});
assert.deepEqual(new Set(ruleMap.keys()),new Set(coverage.map(r=>r.id)));
assert.equal(rules.length,24);assert.equal(results.length,56);assert.equal(new Set(results.map(r=>r.id)).size,56);
for(const r of rules)for(const side of ['P','N'])assert.ok(results.some(c=>c.id===r.id+'-'+side));
assert.equal(extraMap.size,8);
save('N4逐项溯源.json',{rules,cases:results});

const prior=fromGit(ar,night+'AR/四例.json'), designs=read('四例设计.json'), budget=fromGit(pb,pbPath);
const versions=Object.fromEntries(Object.entries(libraries).map(([id,l])=>[id,l.version]));
const index=read('知识分面.json').map((row,i)=>{
  assert.equal(row.domain,knowledge.domains[i]);
  for(const id of row.libraries)assert.ok(libraries[id]);
  const anchor=row.anchor;
  const authority=anchor.startsWith('PF')?cite(n4,night+'N4/coverage.tsv',anchor):anchor.startsWith('PB')?cite(pb,pbPath,anchor):cite(ar,night+'AR/四例.json',anchor);
  if(anchor.startsWith('PF'))assert.ok(ruleMap.has(anchor)); else if(anchor.startsWith('PB'))assert.ok(budget.rows[anchor]);else assert.ok(prior.some(c=>c.caseId===anchor));
  return {...row,authority,host:cite(base,row.path,row.domain),versions:Object.fromEntries(row.libraries.map(id=>[id,versions[id]])),
    special:row.domain==='艺术表现'?{owner:ART_STYLE_ID,version:ART_STYLE_VERSION,route:'专用区域选择器'}:row.libraries.length?null:{route:'独立宿主；版本随所引代码提交，仅作来源索引'}};
});
assert.equal(index.length,15);assert.equal(Object.keys(versions).length,12);
const companionFiles = {
  B:[night+'B-style-audit/逐项审查.json','48 套的历史限制、真实摄影底与手动技法'],
  M:[night+'M/link_status.md','LINK-001 至 LINK-010，旧方案与版本限制'],
  X:['collaboration/research/YZ-NIGHT-20261126/X/architecture.md','展示权、模型输入权与实例包数据为独立判断'],
  'PB-VA':['collaboration/specifications/next-research/2026-11-27/v1/04_visual_acceptance.md','仅据获准的实际图像做独立观察'],
};
const companions=knowledge.sources.filter(s=>companionFiles[s.id]).map(s=>{
  const [path,topic]=companionFiles[s.id];
  return {name:s.id,use:topic,location:cite(s.sha,path,topic)};
});
companions.push({name:'PB 联合定稿',use:'复用最终长短稿与角色保护',location:cite(pb,pbPath,'PB06/07/09')});
save('知识索引.json',{baseline:base,index,companions});

const proposalFields=fromGit(spec,packagePath+'tool_contract.json').proposal.required;
const visible=read('参数可见判据.json');
const practice=designs.map((design,i)=>{
  const c=prior.find(e=>e.caseId===design.source);
  assert.equal(c.referenceAssetIds.length,0);
  const proposals=c.candidates.map((p,j)=>{
    const lib=libraries[p.owner],variable=lib.variables.find(v=>v.id===p.variable);
    assert.ok(variable?.options.some(o=>o.id===p.option));
    const choice={selections:{[p.variable]:[p.option]},custom_values:{}};
    validateChoice(lib,choice);
    const full=preview(lib,choice,false),short=preview(lib,choice,true);
    assert.ok(full.text.trim()&&short.text.trim());
    const view=visible[p.option]; assert.ok(view?.visible);
    const shots=c.shots.filter((s,k)=>(!view.positions||view.positions.includes(k+1))&&(p.variable!=='CR'||s.proposedLightContrast===p.option)).map(s=>s.id);
    assert.ok(shots.length);
    const proposal={proposalId:'research-'+c.caseId+'-'+(j+1),sourceScope:'synthetic:'+c.caseId,owner:p.owner,before:null,after:{variableId:p.variable,optionId:p.option},
      evidence:[cite(ar,night+'AR/四例.json',c.caseId+'/candidates/'+j),cite(base,'src/shared/parameter-catalog.ts',p.owner)],versionBindings:{baseline:base,libraryVersion:lib.version,authorizationRevision:null},
      intent:design.direction,optionLabel:variable.options.find(o=>o.id===p.option).name,expectedEffect:view.visible,unknowns:['真实用户当前值、采用范围和授权修订未提供'],requiredConfirmations:['由原 owner 核对作用镜、当前选择与锁后逐项确认'],
      applicableShots:shots,state:'原 owner 预览',adoptable:false,ownerPreview:{full:full.text,short:short.text,fullIssues:full.issues,shortIssues:short.issues,fullMissing:full.missing,shortMissing:short.missing}};
    for(const f of proposalFields)assert.ok(f in proposal);
    return proposal;
  });
  const plan={schema:1,id:'prep-'+c.caseId,revision:1,brief:{name:c.name,theme:c.intent,ratioLocked:false,
    facts:{look:{text:c.locks.join('；'),locked:true},scene:{text:c.scene,locked:true}}},
    shots:c.shots.map(s=>({...s,exceptions:{},omit:[],continuity:c.locks.join('；')}))};
  const frozen=freezeStoryboard(plan);
  const shots=frozen.map(({shot,position})=>{
    const direction=[shot.camera,shot.performance,shot.focus].join('；');
    const full=design.direction+' '+c.scene+' '+c.performance+' '+design.manual+' 本镜：'+direction+'。共享事实：'+shot.continuity+'。独立输出一张。';
    const short=design.short+' 本镜：'+direction+'。保留项：'+shot.continuity+'。独立单张。';
    for(const fact of c.locks)assert.ok(full.includes(fact)&&short.includes(fact));
    for(const phrase of [shot.camera,shot.performance,shot.focus])assert.ok(full.includes(phrase)&&short.includes(phrase));
    if(c.caseId==='AR04')for(const phrase of ['双层袖口','主体左胸'])assert.ok(full.includes(phrase)&&short.includes(phrase));
    return {id:shot.id,position,planRevision:1,full,short,expectedVisible:shot.focus};
  });
  if(c.caseId==='AR02'){
    assert.deepEqual(shots.map(s=>s.id),budget.rows.PB09.map(s=>s.shotId));
    const f=structuredClone(frozen[0]);f.shot.exceptions.scene={mode:'omit'};
    assert.match(storyboardShotIssue(f),/锁定/);
  }
  return {original:c.caseId,acceptance:design.acceptance,source:cite(ar,night+'AR/四例.json',c.caseId),...design,sharedFacts:c.locks,
    references:[],proposals,shots,questions:c.questions,visibleCriteria:c.criteria,relevantRules:c.pf,visualStatus:'NOT_RUN',runtimeStatus:'NOT_RUN'};
});
assert.deepEqual(practice.map(c=>c.shots.length),[1,9,6,3]);
assert.equal(practice.flatMap(c=>c.proposals).length,18);
save('四例逐镜与参数.json',practice);

const dirs=[[spec,packagePath],[ar,night+'AR/'],[n4,night+'N4/'],[pb,'collaboration/research/prompt-budget-01/']];
for(const [rev,dir] of dirs)for(const path of cmd('-c','core.quotepath=false','ls-tree','-r','--name-only',rev,'--',dir).trim().split('\n'))cite(rev,path.trim(),'full blob');
for(const path of ['AGENTS.md','CONTRIBUTING.md','collaboration/REVIEW_PROTOCOL.md','src/background/index.ts','src/shared/parameter-catalog.ts','src/shared/domain.ts','tests/identity-purpose.test.ts','tests/parameter-locks.test.ts'])cite(base,path,'fixed input');
cite(boundary,'collaboration/specifications/night-implementation/2026-11-27/v1/10_agent_boundary.md','owner boundaries');
const hashes=[...evidencePaths].sort().map(ref=>{
  const colon=ref.indexOf(':');const data=Buffer.from(get(ref.slice(0,colon),ref.slice(colon+1)),'utf8');
  return {ref,sha256:createHash('sha256').update(data).digest('hex')};
});
save('来源表.json',{sourcePackage:spec,baseline:base,hashes});
console.log(JSON.stringify({knowledge:index.length,standardLibraries:Object.keys(versions).length,rules:rules.length,cases:results.length,proposals:practice.flatMap(c=>c.proposals).length,
  shots:practice.map(c=>c.shots.length),fixedFiles:hashes.length,runtime:'NOT_RUN'}));
