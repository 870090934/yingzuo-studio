// Offline research. Execute from the research tree root using tsx; no provider client is imported.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { catalog, compileOwner, readOwners } from '../../../../../src/background/look-owners.ts';
import { generationPrompt } from '../../../../../src/shared/domain.ts';
import { DEFAULT_EVOLINK, EVOLINK_MODELS, evolinkInput, evolinkPrompt } from '../../../../../src/shared/evolink.ts';
import { freezeStoryboard, storyboardDirection } from '../../../../../src/shared/storyboard.ts';
import { DEFAULT_PRESERVE_OPTIONS } from '../../../../../src/shared/requirements.ts';

const base = '3a055f6a107a3521d0fa33ff3f2b60f87009fa1d';
const historical = '738c03c4ccf3481d3d0391c62fc218784922cf08';
const arFile = 'collaboration/research/night-20261126/AR/四例.json';
const ar = JSON.parse(execFileSync('git', ['show', historical + ':' + arFile], {encoding:'utf8'})).find(c => c.caseId === 'AR02');
const rows = {};
const digest = s => createHash('sha256').update(s).digest('hex');
const measure = s => ({utf16:s.length, codePoints:[...s].length, utf8Bytes:Buffer.byteLength(s), tokens:null, sha256:digest(s)});
const model45 = 'doubao-seedream-4.5';
function inspect(text, model = DEFAULT_EVOLINK.model, attachments = []) {
  const roles = attachments.map(a => ({role:a.role}));
  const body = evolinkPrompt(text, roles, '3:4');
  try {
    const input = evolinkInput(body, '3:4', attachments.map(a => 'https://example.invalid/' + a.id), {...DEFAULT_EVOLINK, model});
    assert.equal(input.prompt, body);
    return {model, local:'accepted', measured:measure(body), roles:attachments};
  } catch (error) {
    if (!(error instanceof Error) || error.code === 'ERR_ASSERTION') throw error;
    return {model, local:'rejected', reason:error.message, measured:measure(body), roles:attachments};
  }
}
const subject = '保持人物甲的五官、双层袖口与胸针。';
const english = 'Keep the left cuff double-layered and the brooch on the subject’s right lapel.';
const lines = [
  ['PB01', '靠近窗框时保留玻璃反射与脸部之间的一档明度差。', subject],
  ['PB02', 'Let the near cheek turn gradually into shadow. ', english],
  ['PB03', '保持画面左侧窗光。 Keep the brooch on the subject’s right lapel. ', subject + english],
  ['PB04', 'A🧵e\u0301', 'A🧵e\u0301'],
];
for (const [id, line, fixed] of lines) {
  const repeat = id === 'PB04' ? 1 : 54;
  const full = line.repeat(repeat) + '\n' + fixed;
  const short = line + '\n' + fixed;
  assert.ok(full.endsWith(fixed) && short.endsWith(fixed));
  rows[id] = {input:{line, repeat, fixed}, full:measure(full), originalEnd:fixed, candidate:short,
    candidateMethod:'仅折叠夹具预先标记为同一来源同一范围的重复展示行；明确要求逐字保留。',
    wrappedFull:inspect(full,model45), wrappedCandidate:inspect(short,model45)};
}
assert.deepEqual([measure(lines[3][1]).utf16,measure(lines[3][1]).codePoints,measure(lines[3][1]).utf8Bytes],[5,4,8]);
const repeats = [
  ['light','S1','人物左颊','只保留柔光过渡。'], ['light','S1','人物左颊','只保留柔光过渡。'],
  ['light','S2','人物左颊','只保留柔光过渡。'], ['light','S1','背景','只保留柔光过渡。'],
  ['manual','S1','人物左颊','只保留柔光过渡。'], ['light','S1','人物左颊','不要保留柔光过渡。'],
];
const unique = [...new Map(repeats.map(row=>[JSON.stringify(row),row])).values()];
assert.equal(unique.length,5);
rows.PB05 = {columns:['source','shot','region','literal'],before:repeats,after:unique,removedInputIndex:1};

const libs = await readOwners(async () => undefined);
const entries = catalog(libs);
const item = id => entries.find(e => !e.archived && e.summary.id === id);
const owners = Object.entries(item('PS01').modules).filter(([id])=>id !== 'female_body').map(([owner,choice])=>{
  const full = compileOwner(libs[owner],choice,false);
  const short = compileOwner(libs[owner],choice,true);
  assert.deepEqual(full.issues,[]); assert.deepEqual(short.issues,[]); assert.deepEqual(full.block.optionIds,short.block.optionIds);
  return {owner, version:libs[owner].lib.version, optionIds:full.block.optionIds, full:full.block.text, short:short.block.text};
});
const briefs = ['PS13','PS25','PS31','PS37','PS43'].map(id=>({id,...item(id).summary.brief,limitation:item(id).summary.limitation}));
assert.ok(briefs[4].full.includes('85mm') && !briefs[4].short.includes('85mm'));
assert.ok(briefs[0].full.includes('脸、手和识别性衣装') && !briefs[0].short.includes('脸、手和识别性衣装'));
rows.PB06 = {owners,briefs};

const attachments = [{id:'synthetic-scene',role:'source'},{id:'synthetic-person',role:'identity'}];
const snap = {prompt:subject+' 胸针在穿着者右襟，画面右侧仅留窗框。', mode:'reference', sourceId:attachments[0].id,
  identity:{referenceIds:[attachments[1].id]}, ratio:'3:4',batch:'single',count:1,
  preserveFrom:structuredClone(DEFAULT_PRESERVE_OPTIONS), modifications:'仅压低背景亮度一档。'};
snap.prompt += ' 仅允许在背景纸面保留网点，脸、头发和衣料均保持摄影。';
const original = JSON.stringify(snap);
const prompt = generationPrompt(snap);
const required = [snap.prompt, snap.modifications,...Object.values(snap.preserveFrom).map(list=>list.join('、')), '第2张图是人物原照','第1张图是画面参考'];
for(const lock of required) assert.ok(prompt.includes(lock),lock);
assert.equal(JSON.stringify(snap),original);
const protectedClauses = ['双层袖口','胸针在穿着者右襟','仅允许在背景纸面保留网点','脸、头发和衣料均保持摄影',...required.slice(1)];
const missingFrom = candidate => protectedClauses.filter(clause => !candidate.includes(clause));
assert.deepEqual(missingFrom(prompt),[]);
const deletionProbes = protectedClauses.map(clause => {const lost=missingFrom(prompt.replaceAll(clause,''));assert.ok(lost.includes(clause));return {deleted:clause,detected:lost};});
rows.PB07 = {original:snap,required,deletionProbes,finalPreview:evolinkPrompt(prompt,attachments,snap.ratio),local:inspect(prompt,DEFAULT_EVOLINK.model,attachments)};
rows.PB08 = EVOLINK_MODELS.map(profile => {
  const refs = Array.from({length:profile.maxImages+1},(_,index)=>({id:'ref-'+index,role:index===0?'identity':'source'}));
  const before = JSON.stringify(refs);
  const atLimit = inspect(subject,profile.id,refs.slice(0,-1));
  const over = inspect(subject,profile.id,refs);
  assert.equal(atLimit.local,'accepted');assert.match(over.reason,/最多接收/);assert.equal(JSON.stringify(refs),before);
  return {atLimit,over};
});

const plan = {schema:1,id:'PB09-AR02',revision:1,brief:{name:ar.name,theme:ar.intent,ratio:'3:4',ratioLocked:true,
  facts:{scene:{text:ar.scene,locked:true},look:{text:ar.locks.join('；'),locked:true}}},
  shots:ar.shots.map(s=>({...s,continuity:'保留窗框与沙发的相对位置。',exceptions:{},omit:[]}))};
const frozen = freezeStoryboard(plan);
assert.equal(frozen.length,9);
rows.PB09 = frozen.map(f=>{
  const state={...snap,preserveFrom:{identity:['人物','五官'],reference:['服装','背景']},modifications:'',prompt:'按本镜计划拍摄。',storyboard:f};
  const full = storyboardDirection(state);
  const short = storyboardDirection(state,true);
  const originalBody = generationPrompt(state);
  assert.ok(originalBody.includes(full));
  const visible = [f.shot.purpose,f.shot.camera,f.shot.performance,f.shot.focus,...ar.locks,ar.scene,f.shot.continuity];
  for (const clause of visible) assert.ok(full.includes(clause) && short.includes(clause),clause);
  for (const other of plan.shots.filter(s=>s.id!==f.shot.id)) assert.ok(!short.includes('本镜表演：'+other.performance+'\n'));
  assert.ok(!short.includes('不输出分镜板') && full.includes('不输出分镜板'));
  const candidate = short+'\n每镜一张完整静态照片。保留同一人物、身体比例、妆服与场景。已采用参数、明确保留与本次修改优先；其余取景和表演以本镜设计优先于共用配方或样片。禁止拼贴、分镜板及九宫格。';
  return {shotId:f.shot.id,revision:f.revision,position:f.position,visible,full,compactFromLibrary:short,protectedCandidate:candidate,
    fullRequest:inspect(originalBody,DEFAULT_EVOLINK.model,attachments),candidateRequest:inspect(originalBody.replace(full,candidate),DEFAULT_EVOLINK.model,attachments)};
});
plan.shots[0].camera='仅修改工作草稿';assert.equal(frozen[0].shot.camera,ar.shots[0].camera);

const protectedText = Array.from({length:140},(_,i)=>'第'+(i+1)+'个指定衣饰部件保留各自位置和轮廓。').join('\n');
const fail=inspect(protectedText,model45);
assert.match(fail.reason,/长度限制/);
rows.PB10={protectedText:measure(protectedText),last:protectedText.split('\n').at(-1),preview:fail,decision:'essential_over_budget；交用户缩小已确认范围或更换模型。'};
const retarget=inspect(protectedText);
assert.equal(retarget.local,'accepted');assert.deepEqual(retarget.measured,fail.measured);
rows.PB11={first:fail,next:retarget,firstStillRejected:fail.local==='rejected',serverBudget:'unknown'};
const history = {syntheticId:'PB12-OFFLINE',model:DEFAULT_EVOLINK.model,promptSha:retarget.measured.sha256,refs:[]};
rows.PB12=['server_rejected','result_unknown'].map(state=>({state,retained:structuredClone(history),next:state==='result_unknown'?'查询同一任务 ID':'保存原错误及现场，人工检查',retryCount:0,newJobs:0}));
assert.deepEqual(rows.PB12[0].retained,rows.PB12[1].retained);
assert.equal(Object.keys(rows).length,12);
writeFileSync(new URL('./逐项证据.json',import.meta.url), JSON.stringify({sourceBaseline:base,sourceAR:historical,mode:'OFFLINE_SYNTHETIC',serverObserved:false,rows},null,2)+'\n');
console.log('PB01–12 research fixtures recorded; PB09 9 independent frozen shots; PB12 synthetic state examples only.');
