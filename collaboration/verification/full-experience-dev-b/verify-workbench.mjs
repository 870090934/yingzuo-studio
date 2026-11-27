import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {build} from 'esbuild';
import {artOptions,artPreset,artVariables} from '../../../src/shared/art-style/catalog.ts';
import {makeArtStyleBlock,newArtChoice,previewArtStyle} from '../../../src/shared/art-style/recipe.ts';

const root=resolve(import.meta.dirname,'../../..');
assert.match(root,/^D:\\YingzuoStudio\\worktrees\\/i);
const evidenceRoot='D:/YingzuoStudio/verification/full-experience-dev-b';
await mkdir(evidenceRoot,{recursive:true});
const out=await mkdtemp(join(evidenceRoot,'p04-p08-'));
const extension=join(out,'extension');
await cp(join(root,'dist/extension'),extension,{recursive:true});
const manifest=JSON.parse(await readFile(join(extension,'manifest.json'),'utf8'));
manifest.permissions=['storage','unlimitedStorage'];
delete manifest.host_permissions;
delete manifest.content_scripts;
delete manifest.web_accessible_resources;
manifest.content_security_policy.extension_pages=
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'";
await writeFile(join(extension,'manifest.json'),JSON.stringify(manifest));
await build({
  entryPoints:[join(root,'src/background/index.ts')],outfile:join(extension,manifest.background.service_worker),
  bundle:true,platform:'browser',format:'esm',target:'chrome120',
  define:{__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'},
  plugins:[{name:'offline-p04-p08',setup(builder){
    builder.onResolve({filter:/^\.\/(native|chatgpt|evolink)$/},args=>
      /[\\/]src[\\/]background$/.test(dirname(args.importer))?{path:'memory-bridge',namespace:'fixture'}:undefined);
    builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',contents:[
      "const images = new Map(), attempts = new Map();",
      "class MemoryBridge {",
      "  connection = {connected:true, loggedIn:true};",
      "  async status(){ return this.connection; }",
      "  async upload(blob){ const key=crypto.randomUUID(); images.set(key,blob); return key; }",
      "  async submit(id,kind,prompt,refs){",
      "    if(kind!=='generate'||!prompt||!refs.length||refs.some(r=>!images.has(r.key))) throw Error('合成桥只接收本地生成与真实图片 Blob');",
      "    const image=images.get(refs[0].key); const job={id,kind,state:'done',stage:'离线合成',createdAt:Date.now(),inputRoles:refs,outputs:[{key:refs[0].key,mime:image.type,size:image.size}]};",
      "    attempts.set(id,job); return job;",
      "  }",
      "  async query(id){ if(!attempts.has(id))throw Error('没有对应合成任务'); return attempts.get(id); }",
      "  async download(output){ if(!images.has(output.key))throw Error('没有对应合成文件'); return images.get(output.key); }",
      "  async cancel(){}",
      "  async forgetTab(){}",
      "  ownsTab(){ return false; }",
      "}",
      "export const native=new MemoryBridge(); export {MemoryBridge as ChatGPTBridge,MemoryBridge as EvolinkBridge};",
    ].join('\n')}));
  }}],
});
const id=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
  .replace(/[0-9a-f]/g,letter=>'abcdefghijklmnop'[parseInt(letter,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const chromiumPath=process.env.CHROMIUM_PATH;
assert.ok(chromiumPath,'Configure CHROMIUM_PATH for an isolated Chromium');
const context=await chromium.launchPersistentContext(join(out,'profile'),{
  executablePath:chromiumPath,headless:true,offline:true,viewport:{width:1440,height:900},
  args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-extensions-except='+extension,'--load-extension='+extension],
});
const external=[],errors=[];
try{
  await context.route(/^https?:/i,route=>{external.push(new URL(route.request().url()).origin);return route.abort();});
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const send=async(op,fields={})=>{
    const result=await page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...fields});
    assert.equal(result?.ok,true,result?.error);
    return result.data;
  };
  const image=(color)=>page.evaluate(background=>{
    const canvas=document.createElement('canvas');
    canvas.width=28;canvas.height=32;
    const draw=canvas.getContext('2d');
    draw.fillStyle=background;draw.fillRect(0,0,28,32);
    draw.fillStyle='#deaf91';draw.fillRect(7,5,14,22);
    return canvas.toDataURL('image/png');
  },color);
  const base=await send('asset.add',{dataUrl:await image('#5c518a'),name:'P04/P08 工作台原样片'});
  const {id:sourceId}=await send('asset.add',{dataUrl:await image('#44666e'),name:'P08 系列样片',setDraft:false});
  assert.notEqual(sourceId,base.id);
  const initial=await send('state');
  assert.equal(initial.draft.sourceId,base.id);
  const navigation=page.getByRole('navigation',{name:'主导航',exact:true});
  const openAsset=async(assetId)=>{
    const card=page.locator('[data-asset-id="'+assetId+'"] button.image-button');
    await card.click();
  };
  await navigation.getByRole('button',{name:'我的资产',exact:true}).click();
  await openAsset(sourceId);
  await page.getByRole('button',{name:'用这张图拍一套'}).click();
  const preset=(name)=>page.getByRole('region',{name:'静态摄影分镜',exact:true}).getByRole('button',{name:new RegExp(name)});
  await preset('窗边的安静三刻').click();
  const shared=page.getByRole('region',{name:'共享分镜设定'});
  const proposed='保留窗景，缩短为一段安静的清晨。';
  await shared.getByLabel('选择共享设定文件').setInputFiles({name:'shared.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({
    kind:'storyboard-shared',schema:1,brief:{name:'共享来源',theme:proposed,ratioLocked:false,facts:{scene:{text:'对照场景',locked:false}}},
  }))});
  assert.ok(await shared.getByRole('checkbox',{name:'场景与道具（已锁定）'}).isDisabled());
  await shared.getByRole('checkbox',{name:'创作命题',exact:true}).check();
  await shared.getByRole('button',{name:'采用所选共享设定'}).click();
  assert.equal(await page.getByLabel('全组创作命题',{exact:true}).inputValue(),proposed);
  const downloading=page.waitForEvent('download');
  await shared.getByRole('button',{name:'导出共享设定'}).click();
  const copy=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
  assert.equal(copy.kind,'storyboard-shared');
  assert.equal(copy.brief.theme,proposed);
  assert.equal(copy.shots,undefined);
  const select=(number)=>page.getByRole('checkbox',{name:'选择第 '+number+' 镜参与生成',exact:true});
  await select(3).check();
  await select(1).check();
  await page.getByRole('button',{name:'下移',exact:true}).click();
  assert.equal(await select(1).isChecked(),false);
  assert.equal(await select(2).isChecked(),true);
  assert.equal(await select(3).isChecked(),true);
  await page.getByRole('button',{name:'上移',exact:true}).click();
  assert.equal(await select(1).isChecked(),true);
  assert.equal(await select(2).isChecked(),false);
  await page.getByRole('button',{name:'预览本镜',exact:true}).click();
  await page.getByRole('region',{name:'有效预览'}).getByText(/拟用参考\s+1 张/).waitFor();
  await page.screenshot({path:join(out,'selected-shots.png')});
  const beforeDispatch=await send('state');
  assert.deepEqual(beforeDispatch.draft,initial.draft);
  assert.deepEqual(beforeDispatch.jobs,[]);
  await page.getByRole('button',{name:'生成选中的 2 镜',exact:true}).click();
  await page.getByRole('button',{name:/查看本镜任务/}).waitFor();
  let first;
  for(let index=0;index<50;index++){
    first=await send('state');
    if(first.jobs.length===2&&first.jobs.every(job=>job.status==='done'))break;
    if(first.jobs.some(job=>job.status==='failed'))throw new Error(JSON.stringify(first.jobs.map(job=>job.error)));
    await new Promise(wait=>setTimeout(wait,100));
  }
  assert.equal(first.jobs.length,2);
  assert.ok(first.jobs.every(job=>job.status==='done'),JSON.stringify(first.jobs.map(job=>[job.status,job.error])));
  const shots=first.jobs.map(job=>job.snapshot.storyboard).sort((a,b)=>a.position-b.position);
  assert.deepEqual(shots.map(shot=>shot.position),[1,3]);
  assert.equal(shots[0].planId,shots[1].planId);
  assert.notEqual(shots[0].shot.id,shots[1].shot.id);
  assert.ok(first.jobs.every(job=>job.snapshot.sourceId===sourceId&&!job.snapshot.parentCreationId));
  assert.deepEqual(first.draft,initial.draft);
  assert.equal(first.creations.length,2);
  assert.ok(first.creations.every(creation=>creation.actualReferenceIds.join()===sourceId));
  assert.ok(shots.every(shot=>shot.brief.theme===proposed&&shot.brief.facts.scene.locked));

  await page.getByRole('button',{name:'只拍本镜',exact:true}).click();
  let repeated;
  for(let index=0;index<50;index++){
    repeated=await send('state');
    if(repeated.jobs.length===3&&repeated.jobs.every(job=>job.status==='done'))break;
    await new Promise(wait=>setTimeout(wait,100));
  }
  assert.equal(repeated.jobs.length,3);
  assert.ok(repeated.jobs.every(job=>job.status==='done'));
  const sameShot=repeated.creations.filter(item=>item.snapshot.storyboard?.shot.id===shots[0].shot.id);
  assert.equal(sameShot.length,2);
  assert.notEqual(sameShot[0].jobId,sameShot[1].jobId);

  await page.getByRole('button',{name:'返回素材',exact:true}).click();
  await page.getByRole('button',{name:'返回资产库',exact:true}).click();
  const artwork=sameShot[0];
  await openAsset(artwork.assetId);
  const candidates=page.getByLabel('同镜候选记录',{exact:true});
  await candidates.getByText('同镜候选 · 2 张可核对',{exact:true}).click();
  assert.equal(await candidates.getByRole('listitem').count(),2);
  await page.getByText('查看作品冻结方案与差异',{exact:true}).click();
  const review=page.locator('.frozen-plan-review');
  await review.getByText('P08 系列样片 · 上传状态未知 · 通道用途未知',{exact:true}).waitFor();
  await review.getByLabel('专业配置范围').selectOption('changes');
  const afterReview=await send('state');
  for(const key of ['draft','jobs','creations','assets','templates','prefs'])
    assert.deepEqual(afterReview[key],repeated[key],key+' changed on review');

  await page.getByRole('button',{name:'用这张图拍一套',exact:true}).click();
  await preset('窗边的安静三刻').click();
  await select(2).check();
  await page.getByRole('button',{name:'生成选中的 1 镜',exact:true}).click();
  let continuation;
  for(let index=0;index<50;index++){
    continuation=await send('state');
    if(continuation.jobs.length===4&&continuation.jobs.every(job=>job.status==='done'))break;
    await new Promise(wait=>setTimeout(wait,100));
  }
  assert.equal(continuation.jobs.length,4);
  assert.ok(continuation.jobs.every(job=>job.status==='done'),JSON.stringify(continuation.jobs.map(job=>[job.status,job.error])));
  const child=continuation.jobs.find(job=>job.snapshot.parentCreationId===artwork.id);
  assert.equal(child.snapshot.sourceId,artwork.assetId);
  assert.equal(child.snapshot.storyboard.position,2);
  assert.deepEqual(continuation.draft,initial.draft);

  const art=newArtChoice(artPreset('screenprint'),'background',{kind:'background'});
  const locked=previewArtStyle(art).rows.find(row=>row.variable==='V25');
  assert.ok(locked?.value);
  art.locks[locked.key]=locked.value;
  const artBlock=makeArtStyleBlock(art);
  const pose={id:'pose_expression',name:'姿态与表演',text:'既有姿态',optionIds:['PE_BASE_SIT'],
    poseSceneTargets:{support_target:{id:'S01',name:'沙发'}}};
  assert.equal((await send('draft.save',{...continuation.draft,expectedDraft:continuation.draft,
    inputs:{...continuation.draft.inputs,parameters:[artBlock,pose]}})).saved,true);
  const diffBaseline=await send('state');
  if(!await review.evaluate(element=>element.open))await page.getByText('查看作品冻结方案与差异',{exact:true}).click();
  const owner=review.getByText(/艺术表现 · 一侧缺少记录/);
  await owner.click();
  await review.getByText('锁定 · '+artVariables[locked.variable],{exact:true}).waitFor();
  await review.getByText('作品：未知 · 工作台：'+artOptions[locked.variable][locked.value],{exact:true}).waitFor();
  await review.getByText(/姿态与表演 · 一侧缺少记录/).click();
  await review.getByText(/沙发.*已不在当前场景/).waitFor();
  await review.getByRole('button',{name:'查看关联场景配置'}).waitFor();
  await page.screenshot({path:join(out,'frozen-difference.png')});
  const afterDiff=await send('state');
  for(const key of ['draft','jobs','creations','assets','templates','prefs'])
    assert.deepEqual(afterDiff[key],diffBaseline[key],key+' changed on locked comparison');
  await navigation.getByRole('button',{name:'工作台',exact:true}).click();
  await page.getByRole('button',{name:'最大化作品与任务',exact:true}).click();
  const works=page.locator('.yz-x-works-expanded');
  await works.getByRole('button',{name:/查看作品：/}).filter({visible:true}).first().click();
  const inspector=works.getByRole('complementary',{name:'作品冻结记录'});
  await inspector.getByText('查看作品冻结方案与差异',{exact:true}).click();
  await inspector.getByText(/上传状态未知 · 通道用途未知/).waitFor();
  const afterInspector=await send('state');
  for(const key of ['draft','jobs','creations','assets','templates','prefs'])
    assert.deepEqual(afterInspector[key],diffBaseline[key],key+' changed in the expanded work inspector');
  let formalSelection;
  if(process.argv.includes('--series-final-rpc')){
    const scope={planId:shots[0].planId,shotId:shots[0].shot.id};
    const request=(fields)=>send('series.finalSelection',{request:{...scope,...fields}});
    const prepare=async(creation,requestId)=>{
      const view=await request({op:'read',creationId:creation.id});
      return {op:'select',creationId:creation.id,creationVersion:view.candidate.creationVersion,
        expectedReviewRevision:view.reviewRevision,requestId};
    };
    const stale=await prepare(sameShot[0],'stale-pick');
    const photo=afterInspector.assets.find(asset=>asset.id===sameShot[0].assetId);
    await works.getByRole('button',{name:'查看作品：'+photo.name,exact:true}).first().click();
    await works.getByRole('heading',{name:photo.name,exact:true}).waitFor();
    const formalPanel=works.getByRole('region',{name:'本镜正式片'});
    await formalPanel.getByRole('button',{name:'核对本镜正式片',exact:true}).click();
    await formalPanel.getByRole('button',{name:'设为本镜正式片',exact:true}).click();
    await page.getByRole('button',{name:'确认保存正式片',exact:true}).click();
    const operation=await formalPanel.getByText(/^正式片操作号 /).textContent();
    const requestId=operation.match(/^正式片操作号 (\S+)/)[1];
    const start=await request({op:'check',requestId});
    assert.ok(start,'The normal inspector must save a receipt on the original shot');
    const replacement=sameShot.find(item=>item.id!==start.selection.creationId);
    assert.ok(replacement);
    await assert.rejects(request(stale),/已变化|重新核对/);
    const selected=await request(await prepare(replacement,'replacement-pick'));
    assert.deepEqual(selected.previousSelection,start.selection);
    assert.equal(selected.selection.jobId,replacement.jobId);
    assert.deepEqual(await request({op:'check',requestId}),start);
    assert.equal(await request({op:'check',requestId:'unrecorded'}),null);
    assert.equal((await request({op:'read'})).selection.creationId,replacement.id);
    const afterSelection=await send('state');
    for(const key of ['draft','jobs','creations','assets','templates','prefs'])
      assert.deepEqual(afterSelection[key],diffBaseline[key],key+' changed in formal selection');
    formalSelection={first:start.selection,latest:selected.selection,usedNormalInspector:true,originalReceiptRecovered:true};
  }
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  await writeFile(join(out,'evidence.json'),JSON.stringify({
    head:process.env.TEST_SOURCE_SHA??null,chromium:context.browser()?.version()??null,offline:true,externalRequests:external,
    pageErrors:errors,distinctAssetAndDraftSource:true,previewDraftAndJobsUnchanged:true,stableSelectionOnReorder:true,
    reviewStateKeys:['draft','jobs','creations','assets','templates','prefs'],recordedOwnerLockShown:true,
    linkedSceneConflictShown:true,expandedInspectorUsesSameReview:true,
    localSharedFile:{selectedConditionApplied:true,localLockPreserved:true,exportContainsNoShot:true},
    sequentialCandidates:sameShot.map(item=>({creationId:item.id,jobId:item.jobId})),
    formalSelection,
    sourceShots:shots.map(shot=>({position:shot.position,shotId:shot.shot.id,planId:shot.planId})),
    continuation:{position:child.snapshot.storyboard.position,parentMatches:true,sourceMatches:true},unknownTransportShown:true,
  },null,2)+'\n');
  console.log(join(out,'evidence.json'));
}catch(error){
  const page=context.pages().at(-1);
  if(page)await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});
  console.error(out);
  throw error;
}finally{
  await context.close();
}
