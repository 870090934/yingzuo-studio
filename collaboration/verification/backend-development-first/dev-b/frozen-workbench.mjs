import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {strFromU8,unzipSync} from 'fflate';
import {freezeStoryboard} from '../../../../src/shared/storyboard.ts';
import {newStoryboard,storyboardPresets} from '../../../../src/shared/storyboard-presets.ts';
import {defaultGenerationInputs} from '../../../../src/shared/preparation.ts';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function archive({okay,page,worker},name,color,storyboard) {
  const dataUrl=await page.evaluate(color=>{
    const canvas=Object.assign(document.createElement('canvas'),{width:12,height:12});
    const context=canvas.getContext('2d');context.fillStyle=color;context.fillRect(0,0,12,12);
    return canvas.toDataURL('image/png');
  },color);
  const {id:assetId}=await okay('asset.add',{name,dataUrl,setDraft:false});
  const id='creation-'+crypto.randomUUID(),jobId='job-'+crypto.randomUUID();
  const createdAt=Date.now();
  const snapshot={mode:'prompt',ratio:'3:4',count:1,batch:storyboard?'series':'variants',variables:{},preserve:[],
    prompt:'原冻结配方',panelPrompt:'原冻结手写正文',storyboard,
    inputs:{...defaultGenerationInputs('prompt'),recipe:true,includePanelPrompt:true}};
  const creation={id,jobId,assetId,createdAt,snapshot,prompt:snapshot.prompt,actualReferenceIds:[]};
  const job={id:jobId,groupId:'offline-synthetic',nativeId:'attempt-'+jobId,kind:'generate',status:'done',stage:'已完成',
    snapshot,resultIds:[assetId],index:0,createdAt,updatedAt:createdAt};
  await worker.evaluate(async ({assetId,creation,job})=>{
    const db=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('portrait-studio-v1');open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);
    });
    try {
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(['assets','creations','jobs'],'readwrite');
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        const assets=tx.objectStore('assets');
        const req=assets.get(assetId);
        req.onsuccess=()=>assets.put({...req.result,kind:'result',creationId:creation.id});
        tx.objectStore('creations').put(creation);
        tx.objectStore('jobs').put(job);
      });
    } finally {db.close();}
  },{assetId,creation,job});
  return {name,creation,job,sha256:sha(Buffer.from(dataUrl.split(',')[1],'base64'))};
}

export async function verify(h) {
  const {assert,page,okay,command,target,binding,read,records,report,openWorkbench}=h;
  page.setDefaultTimeout(10000);
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
  const storage=tab=>tab.evaluate(()=>chrome.storage.local.get(['draft','prefs']));
  const ledger=()=>records(['assets','images','jobs','creations','templates','cards','meta'].map(table=>({table})));
  const first=await archive(h,'联验单张归档','#a53d50');
  const scope={kind:'single'};
  const {draftId}=await command('create',{operationId:crypto.randomUUID(),name:'冻结正文恢复目标',scope});
  const address={draftId,scope};
  const base=await read(address);
  const seed=await command('preview',{target:binding(base),change:{kind:'paragraph',intent:{action:'insert',text:'后继工作台手写'}}});
  await okay('draft.save',{target:binding(base),previewId:seed.previewId,previewDigest:seed.previewDigest,operationId:crypto.randomUUID()});
  await page.reload();
  const nav=page.getByRole('navigation',{name:'主导航',exact:true});
  await button('我的资产',nav).click();
  await button(first.name).click();
  await page.getByText('查看作品冻结方案与差异',{exact:true}).click();
  const view=page.getByRole('region',{name:'作品冻结正文恢复'});
  await button('选择还原作品正文',view).click();
  await view.getByLabel(/作品正文片段/).selectOption('panel');
  await view.getByLabel(/还原到草稿/).selectOption(draftId);
  const before=await ledger();
  const previousDraft=await storage(page);
  await button('预览追加正文的差异',view).click();
  const difference=view.getByRole('region',{name:'正文恢复差异'});
  assert.deepEqual(await difference.locator('pre').allTextContents(),['后继工作台手写','后继工作台手写\n\n原冻结手写正文']);
  await button('取消恢复',difference).click();
  assert.deepEqual(await ledger(),before);
  await button('预览追加正文的差异',view).click();
  await button('确认此差异',difference).click();
  await view.getByText(/已核对原操作 .*草稿修订 2/).waitFor();
  const peer=await openWorkbench();
  assert.equal((await read(address,peer)).text,'后继工作台手写\n\n原冻结手写正文');
  await button('预览撤销',view).click();
  await button('确认此差异',difference).click();
  await view.getByText(/已核对原操作 .*草稿修订 3/).waitFor();
  assert.equal((await read(address,peer)).text,'后继工作台手写');
  assert.deepEqual((await ledger()).slice(0,-1),before.slice(0,-1));
  assert.deepEqual(await storage(page),previousDraft);
  report.cases.creationRestore={creationId:first.creation.id,jobId:first.job.id,selected:'panel',
    cancelZeroWrites:true,exactPreviousText:true,peerReadConfirmed:true,undoRevision:3,originalSixTablesUnchanged:true};

  const initial=newStoryboard(storyboardPresets[0]);
  const frozen=freezeStoryboard(initial);
  const selection=[];
  for(const [i,index] of [0,2].entries()){
    const frame=await archive(h,'联验正式片 '+index,['#32579e','#35734b'][i],frozen[index]);
    const identity={planId:initial.id,shotId:frozen[index].shot.id,creationId:frame.creation.id};
    const selected=await okay('series.finalSelection',{request:{op:'read',...identity}});
    await okay('series.finalSelection',{request:{op:'select',...identity,creationVersion:selected.candidate.creationVersion,
      expectedReviewRevision:selected.reviewRevision,requestId:crypto.randomUUID()}});
    selection.push({...identity,sha256:frame.sha256,jobId:frame.job.id});
  }
  const plan={...initial,revision:initial.revision+1,shots:[...initial.shots].reverse()};
  const prior=(await okay('state')).draft;
  const saved=await okay('draft.save',{...prior,expectedDraft:prior,storyboard:plan,batch:'series'});
  assert.equal(saved.saved,true);
  await page.reload();
  await page.getByRole('button',{name:/^编辑分镜 · [0-9]+ 镜$/}).click();
  const board=page.getByRole('region',{name:'静态摄影分镜',exact:true});
  const ready=await ledger();
  await button('按镜序导出正式片',board).click();
  await board.getByText(/第 [0-9]+ 镜还没有正式片/).waitFor();
  const checkboxes=board.getByRole('checkbox',{name:/选择第 [0-9]+ 镜参与生成/});
  if(await checkboxes.count()!==plan.shots.length) {
    report.seriesDiagnostics=await board.locator('input[type=checkbox]').evaluateAll(nodes=>nodes.map(input=>[
      input.getAttribute('aria-label'),input.closest('label')?.textContent,input.title]));
  }
  assert.equal(await checkboxes.count(),plan.shots.length);
  for(const selected of selection) await checkboxes.nth(plan.shots.findIndex(shot=>shot.id===selected.shotId)).check();
  const download=page.waitForEvent('download',{timeout:8000});
  await button('按镜序导出已选正式片',board).click();
  const item=await download;
  assert.match(item.suggestedFilename(),/\.zip$/);
  const zip=await readFile(await item.path()),files=unzipSync(zip);
  const manifest=JSON.parse(strFromU8(files['series.json']));
  const ordered=[...selection].reverse();
  assert.deepEqual(manifest.shots.map(({shotId,creationId,jobId,sha256})=>({shotId,creationId,jobId,sha256})),
    ordered.map(({shotId,creationId,jobId,sha256})=>({shotId,creationId,jobId,sha256})));
  for(const row of manifest.shots) assert.equal(sha(files[row.name]),row.sha256);
  assert.deepEqual(await ledger(),ready);
  report.cases.formalZip={planId:plan.id,planRevision:plan.revision,ordered,zipSha256:sha(zip),
    browserDownload:true,noncontiguous:true,sevenTablesUnchanged:true};

  const clipped=board.getByRole('checkbox',{name:'锁定此镜内容与顺序',exact:true});
  await clipped.check();
  async function waitForLock(expected) {
    for(let attempt=0;attempt<40;attempt++){
      const draft=(await okay('state',{},peer)).draft;
      if(draft.storyboard.shots.find(shot=>shot.id===plan.shots[0].id)?.locked===expected)return draft;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.fail('Did not observe the persisted editor lock');
  }
  const locked=await waitForLock(true);
  const illegal={...locked.storyboard,revision:locked.storyboard.revision+1,
    shots:locked.storyboard.shots.map((shot,index)=>index?shot:{...shot,purpose:'另一窗口试改锁定镜'})};
  const denied=await h.rpc('draft.save',{...locked,expectedDraft:locked,storyboard:illegal},peer);
  assert.equal(denied.ok,false);
  assert.match(denied.error,/锁定/);
  assert.deepEqual((await okay('state',{},peer)).draft,locked);
  await clipped.uncheck();
  await waitForLock(undefined);
  report.cases.shotLock={shotId:plan.shots[0].id,lockSavedFromOriginalUi:true,blockedOtherWindow:true,draftUnchanged:true,
    explicitUnlockSaved:true};
}
