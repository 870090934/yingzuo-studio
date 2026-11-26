import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import { writeFileSync } from 'node:fs';
import source from '../collaboration/verification/first-install-budget/pb04/fixed-input.json';
import { JobManager, type JobBridge } from '../src/background/jobs';
import { prepareBudget, requireLocalBudget } from '../src/background/prompt-budget';
import { Store } from '../src/background/store';
import { DEFAULT_PREFS } from '../src/shared/defaults';
import { DEFAULT_EVOLINK, evolinkPrompt } from '../src/shared/evolink';
import { freezeStoryboard, type StoryboardPlan } from '../src/shared/storyboard';
import type { Snapshot } from '../src/shared/types';

const evidence: Record<string, unknown> = {};
const hash = (s:string) => createHash('sha256').update(s).digest('hex');
const refIds = ['synthetic-scene', 'synthetic-person'];
const cardVersion = 'synthetic-card-r7';
function snapshot():Snapshot {
  return {
    ...structuredClone(source.PB07), mode:'reference', batch:'variants', ratio:'3:4',
    preserve:[], variables:{}, provider:'evolink', evolink:{...DEFAULT_EVOLINK},
    identity:{cardId:'synthetic-card',name:'合成人物甲',versionId:cardVersion,description:'',referenceIds:[refIds[1]]},
  };
}
async function openStore(){
  const db = new Store('budget-protected-'+crypto.randomUUID());
  for(const id of refIds) await db.put('images',{id,blob:new Blob([id]),thumb:new Blob()});
  return db;
}
function cardAndRefs(s:Snapshot){
  assert.equal(s.identity?.cardId,'synthetic-card');
  assert.equal(s.identity?.versionId,cardVersion);
  assert.deepEqual([s.sourceId,...s.identity.referenceIds],refIds);
}
function assertFacts(body:string,facts:string[]){
  for(const fact of facts) assert.ok(body.includes(fact),'缺失原文：'+fact);
}
async function measured(db:Store,s:Snapshot,facts:string[]){
  const before=structuredClone(s);
  const {report,envelope}=await prepareBudget(db,s,{});
  requireLocalBudget(report);
  assert.equal(report.promptDigest,hash(envelope));
  assert.deepEqual(report.orderedImages.map(i=>[i.ordinal,i.assetId,i.role,i.actualByteLengthOrUnknown]),
    [[1,refIds[0],'source',refIds[0].length],[2,refIds[1],'identity',refIds[1].length]]);
  assert.equal(report.selectedModelOrUnknown,DEFAULT_EVOLINK.model);
  assert.deepEqual(s,before);
  cardAndRefs(s);
  assertFacts(envelope,facts);
  for(const fact of facts) assert.throws(()=>assertFacts(envelope.replaceAll(fact,''),facts),/缺失原文/);
  return {report,envelope};
}
const handFacts=['双层袖口','胸针在穿着者右襟','画面右侧仅留窗框','仅允许在背景纸面保留网点','脸、头发和衣料均保持摄影','仅压低背景亮度一档。'];
test('PB04 手写要求、穿着者方位、网点边界、卡版本与附件通过原队列；回执未知只核对原号',async()=>{
  const db=await openStore();
  const s=snapshot();
  const calls:{id:string;body:string}[]=[], queries:string[]=[];
  const bridge:JobBridge={
    upload:async blob=>blob.text(),
    submit:async(id,_,body,refs,ratio)=>{
      assert.deepEqual(refs.map(r=>r.key),refIds);
      calls.push({id,body:evolinkPrompt(body,refs,ratio!)});
      throw Error('合成本地回执断开');
    },
    query:async id=>{queries.push(id);throw Error('合成结果待核对')},
    cancel:async()=>{throw Error('unexpected')},download:async()=>{throw Error('unexpected')},
  };
  try{
    const m=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS),undefined,bridge);
    const ps43=source.briefs.find(b=>b.id==='PS43')!;
    // User explicitly pasted the full r1 brief as prose; this creates no storyboard.
    s.prompt+='\n'+ps43.full;
    const expected=await measured(db,s,[...handFacts,'50mm 拍摄眼平全身','85mm 独立单镜检视局部']);
    assert.throws(()=>assertFacts(expected.envelope.replace('穿着者右襟','画面右侧'),handFacts));
    assert.throws(()=>cardAndRefs({...s,identity:{...s.identity!,versionId:'synthetic-card-r8'}}));
    const snapshotBefore=structuredClone(s);
    const jobs=await m.create({kind:'generate'},s);
    assert.equal(jobs.length,1);
    s.prompt=ps43.short;s.identity!.versionId='synthetic-card-r8';
    const id=jobs[0].id;
    for(let i=0;i<500&&(await db.get('jobs',id))?.status!=='interrupted';i++) await new Promise(r=>setTimeout(r,10));
    const saved=await db.get('jobs',id);
    assert.equal(saved?.status,'interrupted'); assert.equal(calls.length,1);
    assert.equal(saved.effectivePrompt,expected.envelope);
    assert.equal(calls[0].body,saved.effectivePrompt);assert.equal(calls[0].id,saved.nativeId);
    assert.deepEqual(saved.snapshot,snapshotBefore);
    await assert.rejects(()=>m.reconcile(id),/合成结果待核对/);
    assert.deepEqual(queries,[calls[0].id]); assert.equal(calls.length,1);
    assert.equal((await db.all('jobs')).length,1);
    evidence.frozen={stage:expected.report.stage,sha256:expected.report.promptDigest,cardVersion,orderedRefs:expected.report.orderedImages,
      handFacts,oldBriefSHA:hash(ps43.full),submitted:calls.length,queries:queries.length,jobs:jobs.length};
  }finally{await db.close()}
});
test('PB04 历史 PS01/13/43 正文与精简内容分别计量；任何遗漏或超限均不替换原文',async()=>{
  const db=await openStore();
  try{
    const f=source.briefs.find(b=>b.id==='PS13')!,oil=source.briefs.find(b=>b.id==='PS43')!;
    const cases=[
      {id:'PS01',full:source.PS01.full,short:source.PS01.short,facts:['f/2.8光圈']},
      {id:'PS13',full:f.full,short:f.short,facts:['所有贴片避开脸、手和识别性衣装','字样仅在另有文字许可时放置']},
      {id:'PS43',full:oil.full,short:oil.short,facts:['85mm 独立单镜检视局部']},
    ];
    for(const c of cases){
      const frozen=snapshot();frozen.prompt=c.full;
      const full=await measured(db,frozen,c.facts);
      const short=await measured(db,{...frozen,prompt:c.short},[c.short]);
      assert.ok(c.facts.some(fact=>!c.short.includes(fact)));
      if(c.id==='PS13') for(const part of ['脸','手','识别性衣装','另有文字许可']){
        const altered=full.envelope.replace(c.full,c.full.replace(part,''));
        assert.throws(()=>assertFacts(altered,c.facts),/缺失原文/);
      }
      assert.equal(frozen.prompt,c.full);assert.equal(full.envelope.includes(c.full),true);
      const old={...frozen,prompt:(c.full+'\n').repeat(100),evolink:{...DEFAULT_EVOLINK,model:'doubao-seedream-4.5' as const}};
      const overflow=await prepareBudget(db,old,{});
      assert.throws(()=>requireLocalBudget(overflow.report),/超过/);
      assert.ok(overflow.envelope.includes(old.prompt.trimEnd()));
      evidence[c.id]={full:full.report.promptDigest,short:short.report.promptDigest,required:c.facts,
        historicalShortMissing:c.facts.filter(fact=>!c.short.includes(fact)),overflow:overflow.report.violations};
    }
    assert.equal((await db.all('jobs')).length,0);
  }finally{await db.close()}
});
test('PB04/PB09 固定 AR02 九镜各自保留原目的、取景、表演、焦点与位置连续性',async()=>{
  const db=await openStore();
  try{
    const ar=source.AR02;
    const plan:StoryboardPlan={schema:1,id:'PB09-AR02',revision:1,brief:{name:ar.name,theme:ar.intent,ratio:'3:4',ratioLocked:true,
      facts:{scene:{text:ar.scene,locked:true},look:{text:ar.locks.join('；'),locked:true}}},
      shots:ar.shots.map(s=>({...s,continuity:'保留窗框与沙发的相对位置。',exceptions:{},omit:[]}))};
    const frozen=freezeStoryboard(plan);
    assert.equal(frozen.length,9);
    const results=[];
    for(const sb of frozen){
      const exp=source.shotExpectations.find(e=>e.shotId===sb.shot.id)!;
      const s=snapshot();s.storyboard=sb;s.prompt='按本镜计划拍摄。';s.modifications='';
      s.preserveFrom={identity:['人物','五官'],reference:['服装','背景']};
      const {report,envelope}=await measured(db,s,exp.visible);
      assert.equal(sb.revision,exp.revision);assert.equal(report.shotId,exp.shotId);assert.ok(envelope.includes(exp.full));
      for(const other of frozen.filter(o=>o.shot.id!==sb.shot.id)){
        assert.ok(!envelope.includes('本镜表演：'+other.shot.performance+'\n'));
      }
      results.push({id:report.shotId,revision:sb.revision,digest:report.promptDigest,assertedFacts:exp.visible.length});
    }
    assert.equal(new Set(results.map(r=>r.digest)).size,9);assert.equal((await db.all('jobs')).length,0);
    evidence.nineShots=results;
  }finally{await db.close()}
});
after(()=>{
  if(process.env.YZ_PB04_EVIDENCE&&evidence.nineShots&&evidence.PS43&&evidence.frozen)
    writeFileSync(process.env.YZ_PB04_EVIDENCE,JSON.stringify(evidence,null,2)+'\n');
});

