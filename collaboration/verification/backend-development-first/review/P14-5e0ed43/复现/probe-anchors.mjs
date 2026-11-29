import {pathToFileURL} from 'node:url';

export async function verify(h){
 const {assert,page,okay,records,report,rpc,openWorkbench}=h;
 page.setDefaultTimeout(7000);
 const source=process.argv[2].replace(/[\\/]dist[\\/]extension$/,'');
 const from=file=>import(pathToFileURL(source+'/'+file).href);
 const {archive}=await from('collaboration/verification/backend-development-first/dev-b/frozen-workbench.mjs');
 const {freezeStoryboard}=await from('src/shared/storyboard.ts');
 const {newStoryboard,storyboardPresets}=await from('src/shared/storyboard-presets.ts');
 const plan=newStoryboard(storyboardPresets[0]),[first,second,third]=plan.shots;
 const frame=await archive(h,'P14 锚点候选','#5a2572',freezeStoryboard(plan)[0]);
 const old=(await okay('state')).draft;
 assert.equal((await okay('draft.save',{...old,expectedDraft:old,storyboard:plan,batch:'series'})).saved,true);
 await page.reload();
 await page.getByRole('button',{name:/^编辑分镜 · [0-9]+ 镜$/}).click();
 const panel=page.locator('details').filter({has:page.getByText('系列锚点与依赖',{exact:true})});
 await panel.getByText('系列锚点与依赖',{exact:true}).click();
 await panel.getByRole('button',{name:'读取依赖状态',exact:true}).click();
 await panel.getByLabel(/依赖目标镜/).selectOption(second.id);
 await panel.getByLabel(/锚点来源镜/).selectOption(first.id);
 await panel.getByLabel(/来源候选版本/).selectOption(frame.creation.id);
 const bound={planId:plan.id,planRevision:plan.revision};
 const snapshot=()=>records(['assets','images','cards','templates','jobs','creations','meta'].map(table=>({table})));
 const before=await snapshot();
 await panel.getByRole('button',{name:'预览锚点变更',exact:true}).click();
 await panel.getByRole('region',{name:'锚点变更差异'}).waitFor();
 assert.deepEqual(await snapshot(),before);
 await panel.getByRole('button',{name:'确认锚点变更',exact:true}).click();
 const receipt=await panel.getByRole('status').filter({hasText:/已核对锚点原号/}).innerText();
 const operationId=receipt.match(/[a-f0-9]{8}(?:-[a-f0-9]+){4}/i)?.[0];
 assert.ok(operationId);
 const peer=await openWorkbench();
 const view=await okay('series.dependencies',{request:{op:'read',...bound}},peer);
 assert.equal(view.edges[0].edge.candidate.attemptId,frame.job.nativeId);
 assert.equal(view.edges[0].edge.candidate.jobId,frame.job.id);
 assert.equal(view.shots.find(row=>row.shotId===third.id).state,'independent');
 assert.equal(view.shots.find(row=>row.shotId===second.id).state,'local-ready');
 assert.equal((await okay('series.dependencies',{request:{op:'check',planId:plan.id,operationId}},peer)).operationId,operationId);
 const after=await snapshot();
 const cycle=await rpc('series.dependencies',{request:{op:'preview',...bound,expectedRevision:view.revision,
  choice:{action:'bind',sourceShotId:second.id,targetShotId:first.id}}},peer);
 assert.equal(cycle.ok,false);
 assert.deepEqual(await snapshot(),after);
 report.cases.anchors={planId:plan.id,operationId,originalJob:frame.job.id,originalAttempt:frame.job.nativeId,
  positive:'真实分镜入口选候选并确认，另窗按原号读同收据，独立镜仍独立',cyclicRejection:cycle.error,cycleZeroWrites:true};
}
