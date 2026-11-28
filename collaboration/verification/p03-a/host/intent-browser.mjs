export async function verify({page,report,assert,records,okay}) {
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2;canvas.height = 2;
    canvas.getContext('2d').fillRect(0,0,2,2);
    return canvas.toDataURL();
  });
  await okay('asset.add',{name:'面板意图合成样片.png',dataUrl:image,setDraft:true});
  await page.reload();
  const button=(root,name)=>root.getByRole('button',{name,exact:true}).first();
  await button(page,'分类反推').click();
  const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
  await button(panel,'使用当前样片').click();
  const overall=panel.getByRole('checkbox',{name:'整体提示词反推',exact:true});
  await overall.check();
  await page.evaluate(()=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.intentProbe={hold:true};
    chrome.runtime.sendMessage=async(message,...args)=>{
      const test=window.intentProbe;
      if(message.op==='categoryReverse.request'&&message.request.op==='preview'&&test.hold){
        test.hold=false;test.id=message.request.intentId;
        await new Promise(resolve=>{test.release=resolve;});
        const reply=await send(message,...args);
        test.reply=reply;return reply;
      }
      const reply=await send(message,...args);
      if(message.request?.op==='start'){
        test.starts=(test.starts??0)+1;test.operation=message.request.operationId;test.batch=reply.data;
      }
      if(message.request?.op==='invalidate-preview'&&message.request.intentId===test.id)test.invalidated=reply.ok;
      return reply;
    };
  });
  const queries=['assets','cards','creations','images','jobs','meta','templates'].map(table=>({table}));
  const before=await records(queries);
  await button(panel,'预检调用及费用').click();
  await page.waitForFunction(()=>window.intentProbe.release!==undefined);
  await overall.uncheck();
  await overall.check();
  await page.waitForFunction(()=>window.intentProbe.invalidated);
  await button(panel,'预检调用及费用').click();
  await button(panel,'核对离线任务').waitFor();
  await page.evaluate(()=>window.intentProbe.release());
  await page.waitForFunction(()=>window.intentProbe.reply!==undefined);
  const probe=await page.evaluate(()=>({reply:window.intentProbe.reply,invalidated:window.intentProbe.invalidated}));
  report.cases.reorderedPreflight={invalidated:probe.invalidated,obsoleteReply:probe.reply,newApprovalVisible:await button(panel,'核对离线任务').isVisible()};
  assert.equal(probe.reply.ok,false,'取消已由宿主确认，迟到的预检请求仍不应重新得到批准');
  assert.deepEqual(await records(queries),before);
  await button(panel,'核对离线任务').click();
  const confirm=page.getByRole('dialog',{name:'确认运行离线任务',exact:true});
  await button(confirm,'确认运行离线任务').click();
  await page.waitForFunction(()=>window.intentProbe.batch);
  const accepted=await page.evaluate(()=>({count:window.intentProbe.starts,operation:window.intentProbe.operation,batch:window.intentProbe.batch}));
  const receipt=await okay('categoryReverse.request',{request:{op:'query-operation',operationId:accepted.operation}});
  assert.equal(accepted.count,1);
  assert.equal(receipt.batchId,accepted.batch.batchId);
  assert.deepEqual(accepted.batch.children.map(row=>[row.categoryId,row.attempts.map(a=>a.track)]),[['overall',['text']]]);
  assert.deepEqual(await records([{table:'jobs'}]),[[]]);
  report.cases.replacementConfirmed={starts:accepted.count,operationId:accepted.operation,batchId:receipt.batchId,ordinaryJobs:0};
}
