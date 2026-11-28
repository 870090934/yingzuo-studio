import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const {page, worker, assert, report, okay, records}=runtime;
  const {source, fixtureRows}=await makeFixtures(runtime);
  const [sourceRow]=await records([{table:'assets',key:source}]);
  const current=(await okay('state')).draft;
  await okay('draft.save',{...current,expectedDraft:current,sourceId:source,
    inputs:{...current.inputs,source:true,identity:false}});
  const pageLabel='G01 分页样片';
  const liveId='g01-current';
  const materialKey=id=>'category-reverse:material:'+id+':1';
  const grantKey=id=>'category-reverse:grant:'+id;
  const rows=[];
  const ordinary=[];
  function asset(id,name,tags=[],marker) {
    return {...sourceRow,id,name,tags,...(marker?{categoryReverseMaterial:marker}:{})};
  }
  function material(id,name,referenceOnly,scopes,revoked=false) {
    const key=materialKey(id);
    const grant={outputId:id,outputRevision:1,sourceId:source,sourceRevision:sourceRow.createdAt,grantRevision:1,scopes,revoked};
    rows.push({table:'assets',value:asset(id,name,[pageLabel],{key,referenceOnly})},
      {table:'meta',value:{id:key,value:{outputId:id,outputRevision:1,outputSetId:'G01',track:'image',categoryId:'white',
        sourceId:source,sourceRevision:sourceRow.createdAt,callId:id,attemptId:id,digest:'a'.repeat(64),assetId:id,
        listed:!referenceOnly,revision:1,grantRevision:1}}},
      {table:'meta',value:{id:grantKey(id),value:grant}});
    return grant;
  }
  for(let i=0;i<24;i++) {
    const id='g01-ordinary-'+String(i).padStart(2,'0');
    ordinary.push(id);
    rows.push({table:'assets',value:asset(id,pageLabel)});
  }
  material('g01-a','G01 撤权样片',false,['localPreview'],true);
  material('g01-z','G01 引用专用',true,['localPreview','currentReference']);
  material('g01-b','G01 仅可引用',false,['currentReference']);
  const grant=material(liveId,'G01 已准预览',false,['localPreview']);
  // Establish the synthetic selection while its rows are ordinary, then change rights independently.
  await fixtureRows(rows.filter(row=>row.table==='assets').map(({value})=>{
    const {categoryReverseMaterial,...original}=value;
    return {table:'assets',value:original};
  }));
  // Every material has a real thumbnail copied from the locally created 2x2 fixture.
  await worker.evaluate(async ({source,ids})=>{
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('portrait-studio-v1');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    try {
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('images','readwrite');
        tx.oncomplete=resolve;
        tx.onabort=()=>reject(tx.error);
        const store=tx.objectStore('images');
        const read=store.get(source);
        read.onsuccess=()=>{for(const id of ids) store.put({...read.result,id});};
      });
    } finally {db.close();}
  },{source,ids:rows.filter(r=>r.table==='assets').map(r=>r.value.id)});
  const scopeOnly=process.env.P11_ORDINARY_ONLY==='1';
  if(!scopeOnly) {
    const draft=(await okay('state')).draft;
    const result=await okay('draft.save',{...draft,expectedDraft:draft,inputs:{...draft.inputs,source:true,
      extraSourceIds:[liveId,'g01-a','g01-b','g01-z']}});
    assert.equal(result.saved,true);
  }
  await fixtureRows(rows);
  async function session(entry,catalogue) {
    await page.reload();
    await page.evaluate(()=>{
      const send=chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage=async (...args)=>{
        const result=await send(...args);
        if(args[0]?.op==='agent.open'&&result.ok)window.g01Opened=result.data;
        return result;
      };
    });
    await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
    const panel=page.getByRole('complementary',{name:'创作助手',exact:true});
    const grantBox=panel.getByLabel('允许本次会话搜索本地目录元数据');
    await grantBox.setChecked(catalogue);
    const connect=panel.getByRole('button',{name:/^(连接本地助手|更新本地会话)$/});
    await connect.click();
    await panel.getByRole('button',{name:entry,exact:true}).waitFor();
    const opened=await page.evaluate(()=>window.g01Opened);
    assert.ok(opened.sessionId);
    assert.ok(opened.role.readTools.includes('search_assets')&&opened.role.readTools.includes('read_asset'));
    const call=request=>okay('agent.read',{sessionId:opened.sessionId,request});
    const capabilities=await call({tool:'list_capabilities'});
    assert.equal(capabilities.ok,true);
    assert.ok(['search_assets','read_asset'].every(t=>capabilities.data.some(c=>c.operations.includes(t)&&c.availability==='available')));
    const search=async(query,pageNumber=0)=>{
      const result=await call({tool:'search_assets',query,page:pageNumber});
      assert.equal(result.ok,true);
      return result.data;
    };
    const inspect=(assetRef,purpose='inspect')=>call({tool:'read_asset',assetRef:{id:assetRef.id,revision:assetRef.revision},purpose});
    return {panel,call,search,inspect,role:{id:opened.role.id,version:opened.role.version},openEntry:async()=>{
      await panel.getByRole('button',{name:entry,exact:true}).click();
      await page.getByRole('dialog').last().waitFor();
    }};
  }
  const inspectShape=x=>assert.deepEqual(Object.keys(x).sort(),['id','kind','name','revision']);
  for(const [index,entry] of ['与导演讨论创作草稿','查看创作草稿建议'].entries()) {
    const catalogue=index===1;
    const s=await session(entry,catalogue);
    const matching=await s.search(sourceRow.name);
    const sourceRef=matching.items.find(x=>x.id===source);
    assert.ok(sourceRef);
    const detail=await s.inspect(sourceRef);
    assert.equal(detail.ok,true,JSON.stringify(detail));
    inspectShape(detail.data);
    assert.deepEqual(detail.data,sourceRef);
    assert.equal((await s.inspect(sourceRef,'synthetic-export')).ok,false);
    if(!catalogue) {
      const selected=await s.search(pageLabel);
      assert.deepEqual(selected.items.map(item=>item.id),scopeOnly?[]:[liveId]);
      assert.equal(selected.nextPage,null);
    }
    await s.openEntry();
    assert.equal((await s.inspect(sourceRef)).ok,true);
    report.cases[entry]={passed:true,catalogue,role:s.role,registered:['search_assets','read_asset'],ordinaryMetadataFields:Object.keys(detail.data),exportDenied:true};
    if(!catalogue||scopeOnly)continue;
    const stableMeta=async ()=>(await records([{table:'meta'}]))[0].filter(row=>row.id!==grantKey(liveId));
    const metaBefore=await stableMeta();
    const before=await records(['jobs','creations','templates','cards','assets'].map(table=>({table})));
    const first=await s.search(pageLabel);
    const second=await s.search(pageLabel,1);
    assert.equal(first.items.length,24);
    assert.equal(first.nextPage,1);
    assert.equal(second.items.length,1);
    assert.equal(second.nextPage,null);
    assert.deepEqual([...first.items,...second.items].map(x=>x.id).sort(),[...ordinary,liveId].sort());
    const ref=(await s.search('G01 已准预览')).items[0];
    assert.equal(ref.id,liveId);
    assert.deepEqual((await s.inspect(ref)).data,ref);
    for(const hidden of ['G01 撤权样片','G01 引用专用','G01 仅可引用']) {
      assert.deepEqual(await s.search(hidden),{items:[],nextPage:null});
    }
    // Observe the actual asset-search component before and after the same user's next query.
    await page.keyboard.press('Escape');
    await s.panel.getByText('查询授权资产',{exact:true}).click();
    const searchBox=s.panel.getByRole('searchbox',{name:'名称、类型或标签'});
    const go=s.panel.getByRole('button',{name:'搜索资产',exact:true});
    await searchBox.fill('G01 已准预览');
    await go.click();
    await s.panel.getByRole('list',{name:'资产结果'}).getByText('G01 已准预览',{exact:true}).waitFor();
    await fixtureRows([{table:'meta',value:{id:grantKey(liveId),value:{...grant,revoked:true,grantRevision:2}}}]);
    const disclosure=s.panel.getByText('查询授权资产',{exact:true});
    await disclosure.click();
    await disclosure.click();
    const cachedNameOnSectionReopen=await s.panel.getByRole('list',{name:'资产结果'}).getByText('G01 已准预览',{exact:true}).isVisible();
    const grantState=(revoked,grantRevision)=>fixtureRows([{table:'meta',value:{
      id:grantKey(liveId),value:{...grant,revoked,grantRevision}
    }}]);
    const nameRow=s.panel.getByRole('list',{name:'资产结果'}).getByText('G01 已准预览',{exact:true});
    async function repopulate(revision) {
      await grantState(false,revision);
      await searchBox.fill('G01 已准预览');
      await go.click();
      await nameRow.waitFor();
    }
    await repopulate(3);
    await grantState(true,4);
    await s.panel.getByRole('button',{name:'收起侧栏',exact:true}).click();
    await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
    const cachedNameOnReopen=await s.panel.getByRole('list',{name:'资产结果'}).getByText('G01 已准预览',{exact:true}).isVisible();
    report.cases.cachedView={cachedNameOnReopen,cachedNameOnSectionReopen,revocation:'synthetic ledger transaction; no UI notification injected'};
    const revised=await s.search(pageLabel);
    assert.deepEqual(revised.items.map(x=>x.id).sort(),ordinary);
    assert.equal(revised.nextPage,null);
    assert.deepEqual(await s.search(pageLabel,1),{items:[],nextPage:null});
    assert.deepEqual(await s.search('G01 已准预览'),{items:[],nextPage:null});
    if(!await go.isVisible()) await disclosure.click();
    await searchBox.fill('G01 已准预览');
    await go.click();
    await s.panel.getByText('当前范围没有匹配的资产。',{exact:true}).waitFor();
    assert.equal(await s.panel.getByRole('list',{name:'资产结果'}).count(),0);
    assert.equal(await s.panel.getByRole('button',{name:'下一页资产'}).count(),0);
    await repopulate(5);
    await grantState(true,6);
    const start=Date.now();
    await nameRow.waitFor({state:'hidden',timeout:8000});
    report.cases.openResult={clearedWithoutUserAction:true,elapsedMs:Date.now()-start,uiNotificationInjected:false};
    const denied=await s.inspect(ref);
    assert.equal(denied.ok,false);
    const absent=await s.inspect({id:'g01-absent',revision:ref.revision});
    assert.equal(denied.code,absent.code);
    assert.equal((await s.inspect(sourceRef)).ok,true);
    assert.deepEqual(await records(['jobs','creations','templates','cards','assets'].map(table=>({table}))),before);
    assert.deepEqual(await stableMeta(),metaBefore);
    report.cases.live={passed:true,before:[first.items.length,second.items.length],after:[revised.items.length,0],
      uiRefreshClearedCachedResult:true,hiddenNameMatches:0,staleReference:denied.code,ordinaryReadableAfterRevocation:true,unchanged:['jobs','creations','templates','cards','assets','meta except fixture grant']};
  }
  assert.equal((await records([{table:'jobs'}]))[0].length,0);
  if(!scopeOnly) {
    const cache=report.cases.cachedView;
    assert.deepEqual([cache.cachedNameOnSectionReopen,cache.cachedNameOnReopen],[false,false],
      '重新打开授权资产列表或导演侧栏时，不应继续展示撤权前缓存名称');
  }
}
