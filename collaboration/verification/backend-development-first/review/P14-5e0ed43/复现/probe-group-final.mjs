import {pathToFileURL} from 'node:url';

export async function verify({assert,report,page,worker,okay,records,rpc}) {
  const source = process.argv[2].replace(/[\\/]dist[\\/]extension$/, '');
  const from = file => import(pathToFileURL(source + '/src/' + file).href);
  const {DEFAULT_PREFS, DEFAULT_TEMPLATES} = await from('shared/defaults.ts');
  const {photographyLibraries} = await from('shared/parameter-catalog.ts');
  const {blank,initialConfig} = await from('shared/configurator.ts');
  const prefs = structuredClone(DEFAULT_PREFS);
  prefs.quick.ratio = '1:1';
  const ledger = {schema:2,creationKey:'p14-group',epoch:'p14-initial',revision:3,colorRevision:'original',
    draft:{prompt:'保留 P14 手写正文',inputs:prefs.quick.inputs},prefs,journal:[],keys:{},results:[],pending:[]};
  const camera='camera_variation',lighting='lighting';
  const meta=[{id:'portraitLook:workbench:v2',value:ledger},...[camera,lighting].map(id=>({id:'parameter-library:'+id,
    value:{id,version:2,config:{...initialConfig(photographyLibraries[id]),choice:blank(),preset:''}}}))];
  const save = (name, choices) => okay('template.save',{template:{...DEFAULT_TEMPLATES[0],id:'',kind:'generation',name, isDefault:false,
    photography:{schema:1,modules:choices.map(([id,field,value])=>({id,libraryVersion:photographyLibraries[id].version,preset:'',
      choice:{selections:{[field]:[value]},custom_values:{}}}))}}});
  const primary=await save('P14 主方案 A',[[camera,'aspect_ratio','R02'],[lighting,'CR','CR03']]);
  const auxiliary=await save('P14 辅助方案 B',[[camera,'aspect_ratio','R03']]);
  await worker.evaluate(async rows=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('portrait-studio-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    try { await new Promise((resolve,reject)=>{const tx=db.transaction('meta','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      for(const row of rows)tx.objectStore('meta').put(row);}); } finally {db.close();}
  },meta);
  await page.reload();
  await page.getByRole('button',{name:'专业库',exact:true}).click();
  await page.getByRole('button',{name:'打开方案库',exact:true}).click();
  await page.getByRole('button',{name:'生图配方',exact:true}).click();
  const card=page.locator('article').filter({has:page.getByRole('heading',{name:/P14 主方案 A/})});
  await card.getByRole('button',{name:'只读预检',exact:true}).click();
  const view=page.getByRole('region',{name:'镜头与光影组合',exact:true});
  const read=()=>view.getByRole('button',{name:'读取可组合字段',exact:true}).click();
  const choose=async(name,key)=>view.getByLabel(new RegExp(name)).selectOption(key);
  await read();
  await view.getByText(/镜头字段|请先|方案已变化|组合操作失败/).first().waitFor({timeout:10000});
  report.groupSetup = await view.innerText();
  await choose('镜头字段','camera_variation/aspect_ratio');
  await choose('光影字段','lighting/CR');
  const snapshot=()=>records(['assets','images','cards','templates','jobs','creations','meta'].map(table=>({table})));
  const before=await snapshot();
  await view.getByRole('button',{name:'核对两项差异',exact:true}).click();
  await view.getByRole('button',{name:'确认采用组合',exact:true}).waitFor();
  await view.getByRole('button',{name:'取消核对',exact:true}).click();
  await view.getByRole('button',{name:'取消核对',exact:true}).waitFor({state:'hidden'});
  assert.deepEqual(await snapshot(),before);
  report.cases.mainOnly={main:primary.id,previewWorks:true,cancelNoWrites:true};
  await choose('辅助方案',auxiliary.id);
  await read();
  const enabled=await view.getByLabel(/镜头字段/).locator('option').evaluateAll(nodes=>nodes.map(n=>({key:n.value,disabled:n.disabled,text:n.textContent})));
  const row=enabled.find(r=>r.key==='camera_variation/aspect_ratio');
  assert.equal(row?.disabled,false);
  await choose('镜头字段','camera_variation/aspect_ratio');
  await choose('光影字段','lighting/CR');
  const preview=view.getByRole('button',{name:'核对两项差异',exact:true});
  const winner=view.getByLabel(/画幅比例采用值/);
  assert.equal(await preview.isDisabled(),true);
  assert.deepEqual(await winner.locator('option').evaluateAll(xs=>xs.map(x=>x.value)),['','R02','R03']);
  const apply=view.getByRole('button',{name:'确认采用组合',exact:true});
  const waitText=(fragment)=>view.getByText('camera_variation /').filter({hasText:fragment}).waitFor();
  const edits=()=>records([{table:'meta',key:'portraitLook:workbench:v2'},{table:'meta',key:'parameter-library:camera_variation'},
    {table:'meta',key:'parameter-library:lighting'}]);
  const [original,originalCamera,originalLight]=await edits();
  const probeWinner=process.env.P14_TEST_WINNER??'R03';
  const expectedOutput=probeWinner==='R02'?'3:4':'auto';
  await winner.selectOption('R03');
  await view.getByText(/2:3.*仅登记为镜头描述.*当前输出画幅 1:1/).waitFor();
  assert.equal(await preview.isDisabled(),true);
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(await edits(),[original,originalCamera,originalLight]);
  report.cases.unsupportedUi={selected:'R03',currentOutput:'1:1',previewDisabled:true,sevenTablesUnchanged:true};
  await winner.selectOption('R02');
  await preview.click();
  await apply.waitFor();
  await waitText('R02');
  assert.deepEqual(await snapshot(),before);
  await view.getByRole('button',{name:'取消核对',exact:true}).click();
  await apply.waitFor({state:'hidden'});
  assert.deepEqual(await snapshot(),before);
  await winner.selectOption(probeWinner);
  await preview.click();
  await apply.waitFor();
  await waitText(probeWinner);
  await view.getByText(/camera_variation.*输出画幅 1:1 → 3:4/).waitFor();
  const shownBeforeConfirmation=await view.getByText('camera_variation /').innerText();
  assert.deepEqual(await snapshot(),before);
  await apply.click();
  await view.getByRole('status').filter({hasText:'组合事务已保存'}).waitFor({timeout:8000});
  const applied=await edits();
  assert.equal(applied[0].value.revision,original.value.revision+1);
  assert.equal(applied[0].value.prefs.quick.ratio,expectedOutput);
  report.cases.outputRatio={winner:probeWinner,shownBeforeConfirmation,previousOutput:original.value.prefs.quick.ratio,actualOutput:applied[0].value.prefs.quick.ratio};
  assert.equal(applied[0].value.draft.prompt,original.value.draft.prompt);
  assert.deepEqual(applied[1].value.config.choice.selections.aspect_ratio,[probeWinner]);
  assert.deepEqual(applied[2].value.config.choice.selections.CR,['CR03']);
  const ops=await view.getByRole('button',{name:/核对原操作/}).allTextContents();
  assert.equal(ops.length,1);
  for(const checkbox of await view.getByRole('checkbox').all()) await checkbox.check();
  await view.getByRole('button',{name:'核对撤销所选来源',exact:true}).click();
  await view.getByRole('button',{name:'确认撤销所选来源',exact:true}).click();
  await view.getByRole('status').filter({hasText:'组合事务已保存'}).waitFor();
  const after=await edits();
  assert.equal(after[0].value.revision,original.value.revision+2);
  assert.equal(after[0].value.prefs.quick.ratio,original.value.prefs.quick.ratio);
  assert.equal(after[0].value.draft.prompt,original.value.draft.prompt);
  assert.deepEqual(after[1].value.config.choice.selections,originalCamera.value.config.choice.selections);
  assert.deepEqual(after[2].value.config.choice.selections,originalLight.value.config.choice.selections);
  assert.deepEqual(await records([{table:'jobs'}]),[[]]);
  const backend=await okay('professionalMix.group',{request:{op:'open',sources:[
    {id:primary.id,version:primary.version,role:'main'},{id:auxiliary.id,version:auxiliary.version,role:'auxiliary'}]}});
  const rows=['camera_variation/aspect_ratio','lighting/CR'];
  const request={scope:'single',creationKey:backend.creationKey,draftRevision:backend.draftRevision,selected:rows,
    resolutions:{[rows[0]]:'R02'},sources:[{id:primary.id,version:primary.version,role:'main',
      targets:[{owner:camera,field:'aspect_ratio'},{owner:lighting,field:'CR'}]}]};
  const prior=await snapshot();
  const omitted=await rpc('professionalMix.group',{request:{op:'preview',visitId:backend.visitId,request}});
  assert.equal(omitted.ok,false);
  assert.match(omitted.error,/字段来源已变化/);
  assert.deepEqual(await snapshot(),prior);
  const withAuxiliary={...request,resolutions:{[rows[0]]:'R03'},sources:[...request.sources,
    {id:auxiliary.id,version:auxiliary.version,role:'auxiliary',targets:[{owner:camera,field:'aspect_ratio'}]}]};
  const unsupported=await rpc('professionalMix.group',{request:{op:'preview',visitId:backend.visitId,request:withAuxiliary}});
  assert.equal(unsupported.ok,false);
  assert.match(unsupported.error,/BLOCKED_MAPPING/);
  assert.deepEqual(await snapshot(),prior);
  report.cases.unsupportedHost={allSourcesPresent:true,reason:unsupported.error,sevenTablesUnchanged:true,preservedOutput:'1:1'};
  report.cases.mainAuxConflict={row,twoWinnerValues:true,requiresExplicitChoice:true,previewCancelZeroWrites:true,
    chosenRatio:applied[0].value.prefs.quick.ratio,operationId:ops[0].split(' ').at(-1),revision:applied[0].value.revision,
    undoRevision:after[0].value.revision,restoredRatio:after[0].value.prefs.quick.ratio,handwrittenTextUnchanged:true,
    omittedSourceRejected:omitted.error,omittedSourceZeroWrites:true,jobs:0};
}
