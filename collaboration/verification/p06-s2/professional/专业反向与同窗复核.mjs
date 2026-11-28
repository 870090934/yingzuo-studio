import { makeFixtures } from '../scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, okay, rpc, binding, read, records } = runtime;
  const f = await makeFixtures(runtime);
  await okay('portraitLook.open', {schema:2});
  const light = text => ({id:'lighting',name:'合成光位',text});
  const camera = text => ({id:'camera_variation',name:'合成镜头',text});
  const cameraBlock = camera('镜头核验_85mm');
  const set = async parameters => {
    const {draft} = await okay('state');
    const r = await okay('draft.save', {...draft, sourceId:f.source,
      inputs:{...draft.inputs, recipe:true, parameters}, expectedDraft:draft});
    assert.equal(r.saved, true);
    const [row] = await records([{table:'meta',key:'portraitLook:workbench:v2'}]);
    return row.value;
  };
  const find = (v,id) => v.editor.paragraphs.find(p=>p.source.contributionKey===id);
  const action = (action,p,more={}) => ({action,paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision,...more});
  const output = v => rpc('draft.target',{request:{op:'output',target:binding(v)}});
  const errors = [];
  async function run(name,fn) {
    try {report.cases[name]={passed:true,...await fn()};}
    catch(e){report.cases[name]={passed:false,error:e.message,at:e.stack};errors.push(name);}
  }
  await run('专业对照_镜头同文重采与光位无关修改',async()=>{
    const first=await set([light('光位_A'),cameraBlock]);
    const draft=await f.create('镜头来源的独立核对');
    const synced=(await f.byIntent(draft,{action:'sync'})).current;
    const cameraAtStart=find(synced,'camera_variation');
    const hidden=(await f.byIntent(draft,action('participate',find(synced,'lighting'),{value:false}))).current;
    const before=await output(hidden);
    assert.equal(before.ok,true,before.error);
    assert.match(before.data.compiled,/镜头核验_85mm/);
    const next=await set([light('光位_B'),cameraBlock]);
    const after=await output(hidden);
    assert.equal(after.ok,true,after.error);
    assert.equal(after.data.compiled,before.data.compiled);
    assert.doesNotMatch(after.data.compiled,/光位_[AB]/);
    assert.equal(first.paragraphSourceWrites.camera_variation,next.paragraphSourceWrites.camera_variation);
    assert.ok(next.paragraphSourceWrites.lighting>first.paragraphSourceWrites.lighting);
    await set([light('光位_B')]);
    const last=await set([light('光位_B'),cameraBlock]);
    assert.deepEqual(next.draft.inputs.parameters,last.draft.inputs.parameters);
    assert.equal(next.creationKey,last.creationKey);
    assert.ok(last.paragraphSourceWrites.camera_variation>next.paragraphSourceWrites.camera_variation);
    assert.equal(last.paragraphSourceWrites.lighting,next.paragraphSourceWrites.lighting);
    const stale=await output(hidden);
    assert.equal(stale.ok,false);
    assert.match(stale.error,/SOURCE_STALE/);
    const current=await read(draft);
    assert.equal(current.draftRevision,hidden.draftRevision);
    assert.deepEqual(current.editor,hidden.editor);
    const fresh=(await f.byIntent(draft,{action:'sync'})).current;
    const renewed=find(fresh,'camera_variation');
    assert.equal(renewed.paragraphId,cameraAtStart.paragraphId);
    assert.equal(renewed.source.version,cameraAtStart.source.version);
    assert.equal(renewed.source.generation,last.paragraphSourceWrites.camera_variation);
    const active=await output(fresh);
    assert.equal(active.ok,true,active.error);
    assert.equal(active.data.compiled,before.data.compiled);
    return {first:first.paragraphSourceWrites,lightChange:next.paragraphSourceWrites,cameraReadopted:last.paragraphSourceWrites,
      unchangedOutputAfterLightChange:true,oldActiveOutputRejected:stale.error,explicitSyncRestoredSameOutput:true};
  });
  await run('专业对照_同窗正常排除后即时显示',async()=>{
    const draft=await f.create('同窗本地正文核对');
    await f.byIntent(draft,{action:'insert',text:'保留_人物侧脸'});
    await f.byIntent(draft,{action:'insert',text:'排除_背景纸齿'});
    const region=await f.draftRegion(draft);
    const section=region.getByRole('region',{name:'段落与参与'});
    async function expand(){
      const open=section.getByRole('button',{name:'查看段落',exact:true});
      if(await open.isVisible())await open.click();
    }
    await expand();
    const button=section.getByRole('button',{name:'查看本地有效正文',exact:true});
    const display=section.locator('pre[aria-label="本地有效正文"]');
    await button.click();
    await display.filter({hasText:'排除_背景纸齿'}).waitFor();
    assert.match(await display.textContent(),/保留_人物侧脸/);
    await section.getByRole('group',{name:/^段落 2/}).getByRole('button',{name:'排除此段',exact:true}).click();
    const comparison=region.getByRole('region',{name:'确认差异'});
    await comparison.getByRole('button',{name:'确认修改',exact:true}).click();
    await region.getByRole('status').filter({hasText:'已核对原操作'}).waitFor();
    await expand();
    assert.equal(await display.textContent(),'');
    await button.click();
    await display.filter({hasText:'保留_人物侧脸'}).waitFor();
    assert.doesNotMatch(await display.textContent(),/排除_背景纸齿/);
    return {oldDisplayedBefore:true,displayAfterConfirmation:'',readAgain:await display.textContent()};
  });
  assert.deepEqual(errors,[]);
}
