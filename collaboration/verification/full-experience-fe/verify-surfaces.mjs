import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

async function waitForState(send,label,accepts){
  const deadline=Date.now()+8000;
  while(Date.now()<deadline){
    const state=await send('state');
    if(accepts(state))return state;
    await delay(50);
  }
  throw Error('状态未达到预期：'+label);
}

async function seedHistory(page,send,sourceId){
  let serial=0;
  const add=async name=>{
    const dataUrl=await page.evaluate(number=>{
      const canvas=document.createElement('canvas');
      canvas.width=32+number;canvas.height=28;
      const context=canvas.getContext('2d');
      context.fillStyle='#876091';context.fillRect(0,0,canvas.width,canvas.height);
      context.fillStyle='#f7cfaa';context.fillRect(number,6,12,14);
      return canvas.toDataURL('image/png');
    },++serial);
    return (await send('asset.add',{dataUrl,name,setDraft:false})).id;
  };
  const workId=await add('P07 合成当前作品');
  const parentId=await add('P07 合成父作品');
  const decomposeId=await add('P13 当前样片拆解');
  const whiteId=await add('P13 他源白模');
  const sketchId=await add('P13 当前样片线稿');
  const deletedId=await add('P13 已回收拆解');
  const links={workId,parentId,decomposeId,whiteId,sketchId,deletedId,sourceId};
  await page.evaluate(ids=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('portrait-studio-v1',1);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction(['assets','creations','jobs'],'readwrite');
      const assets=tx.objectStore('assets'),creations=tx.objectStore('creations'),jobs=tx.objectStore('jobs');
      const snapshot={mode:'prompt',ratio:'3:4',batch:'variants',prompt:'合成记录的冻结指令',count:1,
        variables:{},preserve:[],provider:'codex'};
      const now=Date.now();
      const creation=(id,assetId,options={})=>{
        creations.put({id,assetId,jobId:'job-'+id,snapshot,prompt:snapshot.prompt,createdAt:now,actualReferenceIds:[],...options});
        const read=assets.get(assetId);
        read.onsuccess=()=>assets.put({...read.result,kind:'result',creationId:id});
      };
      const job=(id,state,kind,source,results,extra={})=>{
        jobs.put({id,groupId:id,status:state,kind,index:0,snapshot:{...snapshot,sourceId:source},
          stage:state==='interrupted'?'P07 合成待核对':state==='queued'?'P07 合成进行中':'合成记录完成',
          resultIds:results,createdAt:now,updatedAt:now,...extra});
      };
      creation('fixture-parent',ids.parentId);
      creation('fixture-work',ids.workId,{parentId:'fixture-parent',actualReferenceIds:[ids.sourceId,'fixture-missing']});
      job('job-fixture-work','done','generate',ids.sourceId,[ids.workId]);
      job('fixture-pending','interrupted','generate',ids.sourceId,[],{nativeId:'fixture-original-native',hidden:true});
      job('fixture-queued','queued','generate',ids.sourceId,[],{hidden:true});
      job('fixture-decompose','done','decompose',ids.sourceId,[ids.decomposeId,ids.deletedId]);
      job('fixture-white','done','white',ids.parentId,[ids.whiteId]);
      job('fixture-sketch','done','sketch',ids.sourceId,[ids.sketchId]);
      const removed=assets.get(ids.deletedId);
      removed.onsuccess=()=>assets.put({...removed.result,deletedAt:now});
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),links);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  return links;
}

async function seedLateReverse(page,sourceId){
  await page.evaluate(source=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('portrait-studio-v1',1);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('jobs','readwrite'),time=Date.now();
      tx.objectStore('jobs').put({
        id:'fixture-reverse-late',groupId:'fixture-reverse-late',status:'done',kind:'reverse',index:0,
        snapshot:{mode:'prompt',ratio:'3:4',batch:'variants',prompt:'',count:1,sourceId:source,
          variables:{},preserve:[],provider:'codex'},
        stage:'P13 合成迟到反推',reversePrompt:'P13 不应填回的迟到正文',resultIds:[],createdAt:time,updatedAt:time,
      });
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),sourceId);
}

export async function verifySurfaces({page,send,sourceId,out,full,localRequest,extended}){
  const checks=[];
  const requestSnapshots=[];
  const seriesSnapshots=[];
  page.setDefaultTimeout(9000);
  const button=name=>page.getByRole('button',{name,exact:true});
  const modal=name=>page.getByRole('dialog',{name,exact:true});
  const keyboard=page.keyboard;
  const close=async dialog=>{await keyboard.press('Escape');await dialog.waitFor({state:'hidden'});};
  const textbox=page.getByRole('textbox',{name:'创作提示词',exact:true});
  const top=page.getByRole('navigation',{name:'主导航',exact:true});
  const tab=name=>page.getByRole('tab',{name,exact:true});
  const waitDraft=(field,value)=>waitForState(send,'草稿 '+field,({draft})=>
    (field==='prompt'?draft.prompt:draft.inputs?.[field])===value);

  await textbox.fill('P06 合成手写正文');
  await waitDraft('prompt','P06 合成手写正文');
  await tab('画面配方').focus();
  await keyboard.press('ArrowRight');
  assert.equal(await tab('修改要求').getAttribute('aria-selected'),'true');
  await keyboard.press('ArrowRight');
  await button('最大化创作编辑').click();
  assert.equal(await tab('执行预览').getAttribute('aria-selected'),'true');
  await button('查看当前执行预检').click();
  const budget=modal('提示词与参考预算');
  await budget.waitFor();
  await budget.getByRole('button',{name:'核对本次输入',exact:true}).click();
  await budget.locator('.creative-budget-measures').waitFor();
  await close(budget);
  await tab('画面配方').click();
  assert.equal(await textbox.inputValue(),'P06 合成手写正文');
  await page.screenshot({path:join(out,'创作编辑-工作台.png')});
  await keyboard.press('Escape');
  checks.push('P06 三页签键盘切换、最大化保持同草稿、原预算面板');

  await top.getByRole('button',{name:'专业库',exact:true}).click();
  const librarySearch=page.getByRole('searchbox',{name:'搜索专业库'});
  await librarySearch.fill('不会命中的库');
  await page.getByText('没有符合条件的专业库。',{exact:true}).waitFor();
  await librarySearch.fill('camera_variation');
  await button('打开原配置器').click();
  const configurator=modal('提示词参数配置器');
  await configurator.waitFor();
  await configurator.getByText('正在读取参数库…',{exact:true}).waitFor({state:'hidden'});
  const libraryView=(await configurator.locator('.modal-body').innerText()).trim();
  assert.match(libraryView,/镜头/);
  await close(configurator);
  await page.screenshot({path:join(out,'专业库-镜头.png')});
  await button('返回工作台').click();
  await button('镜头方案').click();
  await configurator.waitFor();
  await configurator.getByText('正在读取参数库…',{exact:true}).waitFor({state:'hidden'});
  assert.equal((await configurator.locator('.modal-body').innerText()).trim(),libraryView);
  await close(configurator);
  assert.equal(await textbox.inputValue(),'P06 合成手写正文');
  checks.push('P09 真库检索与空态，共用镜头配置器，取消保留草稿');

  const refs=await seedHistory(page,send,sourceId);
  await button('最大化作品与任务').click();
  const work=page.getByRole('button',{name:'查看作品：P07 合成当前作品',exact:true});
  await work.click();
  await button('双图').click();
  await page.getByText('父作品 · P07 合成父作品',{exact:true}).waitFor();
  await page.getByLabel('对照来源').selectOption('reference-1');
  await page.getByText('关联图片不可用',{exact:true}).waitFor();
  await button('网格').click();
  await page.getByText('归档参考 1 · P02 明确选择样片',{exact:true}).waitFor();
  await button('作品列表').click();
  await work.waitFor({state:'hidden'});
  const record=page.getByRole('complementary',{name:'作品冻结记录',exact:true});
  if(extended){
    await record.getByText('查看作品冻结方案与差异',{exact:true}).click();
    await record.getByText('P02 明确选择样片 · 上传状态未知 · 通道用途未知',{exact:true}).waitFor();
    await page.screenshot({path:join(out,'作品冻结-归档与对照.png')});
  }
  await button('冻结记录').click();
  await record.waitFor({state:'hidden'});
  await page.getByText('归档参考 1 · P02 明确选择样片',{exact:true}).waitFor();
  await button('作品列表').click();
  await button('冻结记录').click();
  if(extended){
    await record.getByText('与已保存工作台比较',{exact:true}).waitFor();
    checks.push('P07 冻结方案和归档图与双侧收起并存，未知通道证据保留，恢复后仍展开原记录');
  }
  await page.getByRole('button',{name:/^查看原任务/}).click();
  const task=modal('任务详情');
  await task.waitFor();
  await close(task);
  await button('查看作品详情').click();
  const detail=modal('作品与创作记录');
  await detail.getByRole('button',{name:'修改这张',exact:true}).click();
  await modal('修改这张').locator('img[data-preview-asset="'+refs.workId+'"]').waitFor();
  await close(modal('修改这张'));
  await button('查看作品详情').click();
  await detail.getByRole('button',{name:'继续创作',exact:true}).click();
  await modal('继续创作').locator('img[data-preview-asset="'+refs.workId+'"]').waitFor();
  await close(modal('继续创作'));
  await page.screenshot({path:join(out,'作品检视-归档对照.png')});
  await tab('任务').click();
  await page.getByText('进行中 1 · 待核对 1',{exact:true}).waitFor();
  await page.getByRole('button',{name:'查看已隐藏的待核对任务',exact:true}).click();
  await button('核对原任务').waitFor();
  const job=(await send('state')).jobs.find(item=>item.id==='fixture-pending');
  assert.equal(job.nativeId,'fixture-original-native');
  assert.equal(job.status,'interrupted');
  await keyboard.press('Escape');
  checks.push('P07 父作、归档及缺图，收起双侧保留对照，原任务、唯一局改底图、隐藏进行中与待核对');

  const dock=page.getByRole('region',{name:'全局生成控制栏'});
  await dock.getByText('配方、参考与生成设置',{exact:true}).click();
  await dock.getByRole('button',{name:/生图模型/}).click();
  await button('API 快速配置').click();
  const api=modal('API 快速配置');
  const model=api.getByRole('combobox',{name:'EvoLink 生图模型',exact:true});
  await model.selectOption('gpt-image-2');
  await waitForState(send,'EvoLink 模型',({prefs})=>prefs.evolink?.model==='gpt-image-2');
  await close(api);
  await dock.getByText('配方、参考与生成设置',{exact:true}).click();
  checks.push('API 快速配置沿原模型偏好保存，无鉴权检查、调用或费用');

  if(full){
    await button('搜索').click();
    const search=modal('搜索本机资料');
    await search.getByRole('searchbox').fill('P02 明确选择样片');
    await search.getByRole('button',{name:'P02 明确选择样片',exact:true}).waitFor();
    await close(search);
    await page.waitForFunction(()=>document.activeElement?.textContent==='搜索');
    await button('通知').click();
    const notices=modal('任务通知');
    await notices.getByText('进行中 1 · 待核对 1 · 失败 0',{exact:true}).waitFor();
    await close(notices);
    checks.push('P02 本机搜索与任务通知均使用当前真实 AppState');

    const shortcut=page.getByRole('combobox',{name:'定位生成按钮的快捷键'});
    assert.equal(await shortcut.inputValue(),'off');
    await shortcut.selectOption('KeyG');
    await textbox.focus();
    await keyboard.press('Alt+Shift+G');
    assert.equal((await page.evaluate(()=>document.activeElement?.getAttribute('aria-label'))),'创作提示词');
    await tab('画面配方').focus();
    await keyboard.press('Alt+Shift+G');
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-keyshortcuts')==='Alt+Shift+G');
    await shortcut.selectOption('KeyJ');
    await tab('画面配方').focus();
    await keyboard.press('Alt+Shift+J');
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-keyshortcuts')==='Alt+Shift+J');
    await shortcut.selectOption('off');
    checks.push('P01 快捷定位默认关闭，可改键，编辑焦点不被抢占，零提交');

    const participate=page.getByRole('checkbox',{name:'参与生图',exact:true});
    await participate.uncheck();
    await textbox.fill('P13 明确排除后的编辑');
    await waitDraft('recipe',false);
    assert.equal(await participate.isChecked(),false);
    const source=page.getByRole('checkbox',{name:'使用样片参考',exact:true});
    await source.check();
    await waitDraft('source',true);
    await source.uncheck();
    await waitDraft('source',false);
    assert.equal(await page.getByText('样片传入设置',{exact:true}).count(),0);
    await source.check();
    await waitDraft('source',true);
    async function budgetRead(){
      await tab('执行预览').click();
      await button('查看当前执行预检').click();
      await budget.getByRole('button',{name:'核对本次输入',exact:true}).click();
      const measures=budget.locator('.creative-budget-measures');
      await measures.waitFor();
      const attachments=budget.getByRole('list',{name:'参考图实际顺序',exact:true});
      const result={measures:await measures.innerText(),attachments:await attachments.count()?await attachments.innerText():''};
      await close(budget);
      await tab('画面配方').click();
      return result;
    }
    const masked=await budgetRead();
    assert.ok(masked.attachments.includes(sourceId));
    await textbox.fill('P13 仍然排除的长文字'.repeat(8));
    assert.deepEqual(await budgetRead(),masked);
    await source.uncheck();
    await participate.check();
    await waitDraft('recipe',true);
    assert.equal((await budgetRead()).attachments,'');
    await participate.uncheck();
    await waitDraft('recipe',false);
    const referenceNames={decompose:'拆解参考',white:'白模参考',sketch:'线稿参考'};
    for(const [kind,label] of Object.entries(referenceNames)){
      await button('添加'+label).click();
      const picker=modal('添加'+label);
      await picker.getByRole('button',{name:'加工历史',exact:true}).waitFor();
      await picker.getByLabel('样片来源').selectOption('current');
      const historical=picker.getByRole('button',{name:/^选作/});
      if(kind==='white'){
        assert.equal(await historical.count(),0);
        await picker.getByLabel('样片来源').selectOption('other');
      }
      assert.equal(await historical.count(),1);
      if(kind==='decompose'){
        const before=(await send('state')).assets.length;
        await picker.locator('.reference-dropzone').evaluate(zone=>{
          const transfer=new DataTransfer();
          transfer.items.add(new File(['拒绝不支持的类型'],'非图片.txt',{type:'text/plain'}));
          transfer.items.add(new File([new Uint8Array([0])],'合成.png',{type:'image/png'}));
          zone.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
        });
        await picker.getByText('请选择 PNG、JPG 或 WebP 图片。',{exact:true}).waitFor();
        assert.equal((await send('state')).assets.length,before);
        await close(picker);
        assert.equal((await send('state')).draft.inputs.decomposeId,undefined);
        await button('添加'+label).click();
      }
      await historical.click();
      await picker.waitFor({state:'hidden'});
      await waitDraft(kind+'Id',refs[kind+'Id']);
      assert.equal(Boolean((await send('state')).draft.inputs[kind]),false);
    }
    await textbox.fill('');
    await waitDraft('prompt','');
    assert.equal((await send('state')).draft.promptEdited,true);
    await seedLateReverse(page,sourceId);
    await page.reload();
    await textbox.waitFor();
    await page.getByRole('button',{name:/已有反推结果/}).waitFor();
    assert.equal(await textbox.inputValue(),'');
    const afterReload=(await send('state')).draft;
    assert.equal(afterReload.inputs.recipe,false);
    assert.equal(afterReload.sourceId,sourceId);
    checks.push('P13 单样片主控、本地请求预检的实际正文计量和附件、排除及清空重开、三类历史分源、取消零写、选择不自动发送');
    checks.push('P01 三类参考共用选择器内混合格式拖放被拒绝，按非拖放入口仍可选用同栏历史图');
    if(extended){
      const before=await send('state');
      await page.locator('.experience-references').evaluate(async zone=>{
        const canvas=document.createElement('canvas');
        canvas.width=47;canvas.height=53;
        const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        const transfer=new DataTransfer();
        transfer.items.add(new File([png],'合法合成图.png',{type:'image/png'}));
        transfer.items.add(new File(['这不是图'],'无效.txt',{type:'text/plain'}));
        zone.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
      });
      await page.getByText('请仅拖入 PNG、JPG 或 WebP 图片',{exact:true}).waitFor();
      const after=await send('state');
      assert.deepEqual(after.draft,before.draft);
      assert.deepEqual(after.assets,before.assets);
      checks.push('P01 工作台混合拖入有效 PNG 与无效文本，整个操作拒绝且资产与草稿均零写');
    }

    if(localRequest){
      assert.ok(!page.url().includes('embedded'));
      assert.equal((await send('state')).prefs.quick.provider??'codex','codex');
      async function submitAndRead(known){
        await button('生成').click();
        const state=await waitForState(send,'原生成入口实际入队',({jobs})=>
          jobs.some(job=>!known.includes(job.id)&&job.kind==='generate'));
        const job=state.jobs.find(record=>!known.includes(record.id)&&record.kind==='generate');
        assert.equal(job.snapshot.provider??'codex','codex');
        return job;
      }
      await textbox.fill('P13 排除正文的实际冻结');
      await source.check();
      const known=(await send('state')).jobs.map(job=>job.id);
      const imageOnly=await submitAndRead(known);
      assert.equal(imageOnly.snapshot.mode,'reference');
      assert.equal(imageOnly.snapshot.inputs.source,true);
      assert.equal(imageOnly.snapshot.inputs.recipe,false);
      assert.equal(imageOnly.snapshot.sourceId,sourceId);
      assert.equal(imageOnly.snapshot.prompt,'');
      requestSnapshots.push({mode:'reference',source:true,recipe:false,frozenPromptLength:0});

      await source.uncheck();
      await participate.check();
      await textbox.fill('P13 启用正文的实际冻结');
      const textOnly=await submitAndRead([...known,imageOnly.id]);
      assert.equal(textOnly.snapshot.mode,'prompt');
      assert.equal(textOnly.snapshot.inputs.source,false);
      assert.equal(textOnly.snapshot.inputs.recipe,true);
      assert.equal(textOnly.snapshot.prompt,'P13 启用正文的实际冻结');
      requestSnapshots.push({mode:'prompt',source:false,recipe:true,frozenPromptLength:textOnly.snapshot.prompt.length});
      checks.push('P13 原生成按钮经真实 JobManager 冻结两组互反请求，仅使用断开的隔离 Codex 通道');
    }

    if(extended){
      assert.ok(localRequest,'选镜任务只在显式的本机断开通道验收中执行');
      await dock.getByText('配方、参考与生成设置',{exact:true}).click();
      await button('拍一套 · 编辑分镜').click();
      const storyboard=modal('拍一套 · 静态摄影分镜');
      await storyboard.locator('.storyboard-preset').first().click();
      const initialPlanState=await waitForState(send,'预设分镜已保存',({draft})=>draft.storyboard?.shots.length>=3);
      const plan=initialPlanState.draft.storyboard;
      const selectedIds=[plan.shots[0].id,plan.shots[2].id];
      const shotCheckbox=index=>storyboard.getByRole('checkbox',{name:'选择第 '+index+' 镜参与生成',exact:true});
      assert.equal(await storyboard.getByRole('button',{name:'生成选中镜头',exact:true}).isDisabled(),true);
      await shotCheckbox(1).check();
      await shotCheckbox(3).check();
      await storyboard.getByRole('navigation',{name:'逐镜顺序',exact:true}).getByRole('button').first().click();
      await storyboard.getByRole('button',{name:'下移',exact:true}).click();
      await waitForState(send,'保存重排后的分镜',({draft})=>draft.storyboard?.shots[1].id===selectedIds[0]);
      assert.equal(await shotCheckbox(1).isChecked(),false);
      assert.equal(await shotCheckbox(2).isChecked(),true);
      assert.equal(await shotCheckbox(3).isChecked(),true);
      await storyboard.getByRole('button',{name:'预览本镜',exact:true}).click();
      await storyboard.getByRole('region',{name:'有效预览',exact:true}).waitFor();
      await page.screenshot({path:join(out,'系列选镜-重排与预览.png')});
      const original=(await send('state')).jobs.map(job=>job.id);
      await storyboard.getByRole('button',{name:'生成选中的 2 镜',exact:true}).click();
      const after=await waitForState(send,'两镜实际入队',({jobs})=>
        jobs.filter(job=>!original.includes(job.id)&&job.snapshot.storyboard).length===2);
      const shots=after.jobs.filter(job=>!original.includes(job.id)).map(job=>job.snapshot.storyboard);
      assert.deepEqual(shots.map(shot=>shot.position).sort(),[2,3]);
      assert.deepEqual(shots.map(shot=>shot.shot.id).sort(),[...selectedIds].sort());
      assert.ok(shots.every(shot=>shot.revision===after.draft.storyboard.revision));
      seriesSnapshots.push(...shots.map(shot=>({position:shot.position,revision:shot.revision,shotId:shot.shot.id})));
      await close(storyboard);
      checks.push('系列重排按稳定镜头 ID 保留勾选，逐镜预览可读，仅将选中的两镜冻结到原队列');
    }
  }
  const end=await send('state');
  assert.equal(end.jobs.length,(full?7:6)+requestSnapshots.length+seriesSnapshots.length);
  assert.equal(end.creations.length,2);
  return {checks,requestSnapshots,seriesSnapshots,modelDispatches:0,seed:'合成作品资产通过 asset.add 后以本机 IndexedDB 注入有血缘的隔离历史'};
}
