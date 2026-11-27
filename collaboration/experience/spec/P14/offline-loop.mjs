import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp, mkdtemp, readFile, realpath, writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const [sourceArg, outputArg, commit] = process.argv.slice(2);
assert.match(commit ?? '', /^[a-f0-9]{40}$/);
assert.ok(sourceArg && outputArg && process.env.PLAYWRIGHT_CORE && process.env.CHROMIUM_PATH);
const source = await realpath(sourceArg);
const output = await realpath(outputArg);
for (const value of [source, output]) assert.match(value, /^[A-Z]:\\YingzuoStudio\\verification\\full-experience-spec\\/i);
const base = await realpath(join(source,'dist','extension'));
const root = await mkdtemp(join(output,'offline-loop-'));
const extension = join(root,'extension');
await cp(base,extension,{recursive:true});
const readJSON = async file=>JSON.parse(await readFile(file,'utf8'));
const manifest = await readJSON(join(extension,'manifest.json'));
manifest.permissions = manifest.permissions.filter(permission=>permission!=='nativeMessaging');
await writeFile(join(extension,'manifest.json'),JSON.stringify(manifest));
const requireSource = createRequire(join(source,'package.json'));
const {build}=requireSource('esbuild');
let replacements=0;
await build({
  entryPoints:[join(source,'src','background','index.ts')],
  outfile:join(extension,manifest.background.service_worker),
  bundle:true,format:'esm',platform:'browser',target:'chrome120',
  define:{__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'},
  plugins:[{name:'p14-offline-only',setup(builder){
    builder.onResolve({filter:/^\.\/native$/},args=>{
      if (!args.importer.endsWith('index.ts') || dirname(args.importer)!==join(source,'src','background')) return;
      replacements++;
      return {path:fileURLToPath(new URL('offline-loop-native.mjs',import.meta.url))};
    });
  }}]
});
assert.equal(replacements,1);
const hash = value=>createHash('sha256').update(value).digest('hex');
const id = hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,x=>'abcdefghijklmnop'[parseInt(x,16)]);
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const context = await chromium.launchPersistentContext(join(root,'profile'),{
  headless:true,executablePath:process.env.CHROMIUM_PATH,offline:true,viewport:{width:1440,height:960},
  args:['--disable-sync','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND','--load-extension='+extension,'--disable-extensions-except='+extension]
});
const external=[], errors=[];
await context.route(/^https?:/i,route=>{external.push(route.request().method());return route.abort();});
const page = await context.newPage();
page.setDefaultTimeout(9000);
page.on('pageerror',error=>errors.push(error.message));
const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
const openQueue=()=>button('任务',page.getByRole('region',{name:'全局生成控制栏'})).click();
const send=async (op,args={})=>{
  const result=await page.evaluate(msg=>chrome.runtime.sendMessage({portraitStudio:1,...msg}),{op,...args});
  assert.equal(result?.ok,true,result?.error??op);
  return result.data;
};
const state=()=>send('state');
const set=async(name,value)=>page.evaluate(({name,value})=>chrome.storage.local.set({['p14.audit.'+name]:value}),{name,value});
const attempts=()=>page.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([key])=>key.startsWith('p14.audit.job.')).map(([,record])=>record));
async function until(label,predicate,ms=18000){
  const untilTime=Date.now()+ms;
  do {
    const current=await state();
    const result=predicate(current);
    if(result) return result;
    await delay(80);
  } while(Date.now()<untilTime);
  throw Error('超时等待 '+label+' '+JSON.stringify((await state()).jobs.map(j=>[j.id,j.kind,j.status,j.error])));
}
const uri='chrome-extension://'+id+'/index.html?standalone=1';
let milestone='startup';
try{
  await page.goto(uri);
  await button('工作台').waitFor();
  const sourceData=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=40;canvas.height=52;
    const context=canvas.getContext('2d');context.fillStyle='#557584';context.fillRect(0,0,40,52);
    context.fillStyle='#93886d';context.fillRect(5,12,20,22);
    return canvas.toDataURL('image/png');
  });
  const {id:sourceId}=await send('asset.add',{dataUrl:sourceData,name:'P14 合成侧光样片',setDraft:false});
  const template=await send('template.save',{template:{
    id:'',kind:'generation',name:'P14 合成摄影配方',description:'仅离线验证',category:'测试',
    instruction:'P14 配方确认标记：窗边静物，留白构图。',preserve:[],change:[],variables:[],
    mode:'reference',count:1,ratio:'3:4',batch:'variants',identityStrategy:'none',
    version:0,sortOrder:0,isDefault:false,createdAt:1,updatedAt:1
  }});
  const continuation=await send('template.save',{template:{
    ...template,id:'',kind:'continue',name:'P14 合成无人物续作',
    instruction:'保持原作品的主体与光向，改用灰色背景。',version:0,
    identityStrategy:'none',mode:'reference'
  }});
  assert.equal((await state()).jobs.length,0);
  milestone='select source and professional settings';
  const sourceChooser=page.getByTitle('从资产库选样片',{exact:true});
  await sourceChooser.click();
  await button('选作样片',page.locator('[data-asset-id="'+sourceId+'"]')).click();
  await until('UI chose synthetic source',s=>s.draft.sourceId===sourceId);
  await button('镜头方案').click();
  const configurator=page.getByRole('dialog',{name:'提示词参数配置器',exact:true});
  await configurator.waitFor();
  const camera=configurator.getByLabel('镜头焦距',{exact:true});
  await camera.selectOption('F13');
  await button('应用到本次生图',configurator).click();
  const chosenBlock=await until('professional block',s=>s.draft.inputs?.parameters?.find(p=>p.id==='camera_variation'));
  assert.match(chosenBlock.text,/85/);
  const controls=page.getByText('配方、参考与生成设置',{exact:true});
  await controls.click();
  const beforeAdoption=await state();
  await page.getByLabel('本次生图配方',{exact:true}).selectOption(template.id);
  const usesExactAdoption=commit!=='992d87cb4f877a3c714411342c81b992f0583a86';
  if(usesExactAdoption){
    milestone='confirm exact recipe revision';
    const review=page.getByRole('dialog',{name:'确认采用指定方案版本',exact:true});
    await review.waitFor();
    await review.getByText(template.name+' · v'+template.version,{exact:true}).waitFor();
    await review.getByText(template.id,{exact:true}).waitFor();
    const awaiting=await state();
    assert.deepEqual(awaiting.draft,beforeAdoption.draft);
    assert.equal(awaiting.jobs.length,0);
    await button('采用此版本',review).click();
    await review.waitFor({state:'detached'});
  }
  await until('recipe selection',s=>s.draft.inputs?.generationRecipeId===template.id);
  assert.equal((await state()).jobs.length,0);

  milestone='generation, queue and result';
  await set('hold',true);
  await button('生成').click();
  const queued=await until('original generation reached queue',s=>s.jobs.find(j=>j.kind==='generate'&&j.nativeId&&j.status==='generating'));
  assert.equal(queued.snapshot.sourceId,sourceId);
  assert.equal(queued.snapshot.generationRecipe?.id,template.id);
  assert.equal(queued.snapshot.generationRecipe?.version,template.version);
  assert.deepEqual(queued.snapshot.inputs.parameters.find(p=>p.id===chosenBlock.id),chosenBlock);
  await openQueue();
  await page.getByRole('dialog',{name:'任务中心',exact:true}).locator('article.generating').waitFor();
  await set('hold',false);
  const first=await until('first result recovered',s=>s.creations.find(c=>c.jobId===queued.id));
  const queue=page.getByRole('dialog',{name:'任务中心',exact:true});
  await button('打开结果',queue).click();
  await page.getByRole('heading',{name:'创作记录',exact:true}).waitFor();
  const originalAttempt=(await attempts()).find(a=>a.id===queued.nativeId);
  assert.match(originalAttempt.prompt,/P14 配方确认标记/);
  assert.match(originalAttempt.prompt,/85mm/);
  assert.equal(originalAttempt.inputs[0]?.role,'source');
  assert.deepEqual(first.actualReferenceIds,[sourceId]);
  await button('继续创作').click();

  milestone='continuation and same-attempt reconciliation';
  const continueDialog=page.getByRole('dialog',{name:'继续创作',exact:true});
  await continueDialog.waitFor();
  await continueDialog.getByLabel('继续创作方案',{exact:true}).selectOption(continuation.id);
  await set('faultNext',true);
  await button('开始继续创作',continueDialog).click();
  try { await continueDialog.waitFor({state:'detached',timeout:4000}); }
  catch(error) {
    throw Error('继续创作未离开表单：'+await page.locator('.toast').allTextContents(),{cause:error});
  }
  const pending=await until('continuation interrupted',s=>s.jobs.find(j=>j.snapshot.parentCreationId===first.id&&j.status==='interrupted'));
  const siblings=(await state()).jobs.filter(j=>j.snapshot.parentCreationId===first.id);
  assert.equal(siblings.length,1);
  await page.reload();
  await button('工作台').waitFor();
  await openQueue();
  await button('核对原任务',page.getByRole('dialog',{name:'任务中心',exact:true})).click();
  const continued=await until('same child attempt recovered',s=>s.creations.find(c=>c.jobId===pending.id));
  assert.equal(continued.parentId,first.id);
  const child=(await state()).jobs.find(j=>j.id===pending.id);
  assert.equal(child.nativeId,pending.nativeId);
  assert.equal((await attempts()).find(a=>a.id===pending.nativeId).submits,1);
  assert.equal((await state()).creations.filter(c=>c.jobId===pending.id).length,1);
  assert.deepEqual((await state()).creations.find(c=>c.id===first.id).snapshot,first.snapshot);
  await page.keyboard.press('Escape');

  milestone='P12 single and parallel fixed preparation';
  const outputs=['反推','拆解','白模','线稿'];
  async function selectOutputs(names){
    if(!await page.getByLabel('输出白模',{exact:true}).isVisible()) await controls.click();
    for(const name of outputs)await page.getByLabel('输出'+name,{exact:true}).setChecked(names.includes(name));
  }
  await selectOutputs(['白模']);
  await button('确认输出').click();
  const white=await until('one isolated white preparation',s=>s.jobs.find(j=>j.kind==='white'&&j.status==='done'));
  assert.equal((await state()).jobs.length,3);
  assert.equal(white.snapshot.preparation.referencePolicy,'source-only');
  assert.equal(white.snapshot.sourceId,sourceId);

  await selectOutputs(['反推','线稿']);
  await set('hold',true);
  await button('一键生成').click();
  const pendingGroup=await until('two preparation branches start before final',s=>{
    const final=s.jobs.find(j=>j.dependencies?.length===2);
    if(!final) return false;
    const branches=final.dependencies.map(d=>s.jobs.find(j=>j.id===d.jobId));
    return final.status==='queued' && !final.nativeId && branches.every(j=>j?.status==='reversing'||j?.status==='generating') && {final,branches};
  });
  assert.deepEqual(pendingGroup.final.dependencies.map(j=>j.kind).sort(),['reverse','sketch']);
  assert.equal(pendingGroup.branches.every(j=>j.snapshot.sourceId===sourceId&&j.snapshot.preparation.referencePolicy==='source-only'),true);
  const reverse=pendingGroup.branches.find(j=>j.kind==='reverse');
  assert.ok(reverse.snapshot.reverseTemplate?.id && reverse.snapshot.reverseTemplate.version);
  assert.equal((await attempts()).find(a=>a.id===pendingGroup.final.nativeId),undefined);
  await set('hold',false);
  const completed=await until('process then generate',s=>s.jobs.find(j=>j.id===pendingGroup.final.id&&j.status==='done'),25000);
  const saved=await state();
  const sketch=saved.jobs.find(j=>j.id===pendingGroup.branches.find(b=>b.kind==='sketch').id);
  assert.equal(completed.dependenciesResolved,true);
  assert.equal(completed.snapshot.inputs.sketchId,sketch.resultIds[0]);
  assert.equal(completed.snapshot.inputs.sketchId===white.resultIds[0],false);
  const finalAttempt=(await attempts()).find(a=>a.id===completed.nativeId);
  assert.ok(finalAttempt.inputs.length>=1);
  assert.ok(saved.creations.some(c=>c.jobId===completed.id));
  const allAttempts=await attempts();
  assert.ok(allAttempts.every(a=>a.submits===1));
  const prepare={request:{kind:'generate',provider:'codex',sourceId},outputs:['white'],generateAfter:false};
  const reject=[
    ['no-source','job.prepare',{...prepare,request:{kind:'generate',provider:'codex'}},/选择要加工的样片/],
    ['empty-output','job.prepare',{...prepare,outputs:[]},/至少选择一项加工输出/],
    ['source-missing','job.prepare',{...prepare,request:{...prepare.request,sourceId:'p14-no-such-source'}},/图片已丢失/],
    ['professional-entry','job.prepare',{...prepare,request:{...prepare.request,reverseMode:'professional'}},/独立单图分析入口|专业/],
    ['provider-missing','job.prepare',{...prepare,request:{...prepare.request,provider:'p14-unregistered'}},/通道无效/],
    ['arbitrary-dag','recipe.invoke',{request:prepare.request},/不支持/]
  ];
  for(const [,op,fields,error] of reject) await assert.rejects(send(op,fields),error);
  assert.equal((await state()).jobs.length,saved.jobs.length);
  assert.equal((await attempts()).length,allAttempts.length);
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  const report={commit,browser:context.browser()?.version()??'persistent Chromium',manifest:manifest.version,
    transport:'test-only local Native bridge; real UI/worker/JobManager/IndexedDB',sourceId,
    first:{job:queued.id,attempt:queued.nativeId,creation:first.id,template:template.id,revision:template.version,confirmedInVersionDialog:usesExactAdoption,professional:chosenBlock.id,roles:originalAttempt.inputs.map(i=>i.role)},
    continued:{job:child.id,attempt:child.nativeId,creation:continued.id,parent:continued.parentId,
      submits:allAttempts.find(a=>a.id===child.nativeId).submits,queries:allAttempts.find(a=>a.id===child.nativeId).queries},
    fixedPreparation:{single: white.id,parallel:pendingGroup.final.dependencies,final:completed.id,boundSketch:sketch.resultIds[0],
      reverseTemplate:{id:reverse.snapshot.reverseTemplate.id,revision:reverse.snapshot.reverseTemplate.version}},
    jobs:saved.jobs.length,creations:saved.creations.length,attempts:allAttempts.length,rejectedWithoutDispatch:reject.map(([name])=>name),externalRequests:0,pageErrors:0,nativePermission:false,
    digests:{worker:hash(await readFile(join(extension,manifest.background.service_worker))),ui:hash(await readFile(join(extension,'index.html')))}};
  await writeFile(join(root,'result.json'),JSON.stringify(report,null,2));
  console.log(root, JSON.stringify(report));
}catch(error){
  console.error('P14 stopped at:',milestone);
  await page.screenshot({path:join(root,'failure.png')}).catch(()=>{});
  await writeFile(join(root,'failure.txt'),String(await page.locator('body').innerText().catch(()=>'')));
  throw error;
}finally{await context.close();}
