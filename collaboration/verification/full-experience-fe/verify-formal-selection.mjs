import assert from 'node:assert/strict';
import {join} from 'node:path';

const scope={planId:'audit-plan',shotId:'audit-shot'};

async function seedCandidates(page,send){
  const labels=['合成正式片候选甲','合成正式片候选乙'];
  const ids=[];
  for(const [index,name] of labels.entries()){
    const dataUrl=await page.evaluate(i=>{
      const canvas=document.createElement('canvas');
      canvas.width=36+i;canvas.height=45;
      const ink=canvas.getContext('2d');
      ink.fillStyle=i?'#7b4b94':'#395e82';ink.fillRect(0,0,canvas.width,canvas.height);
      ink.fillStyle='#efc6a1';ink.fillRect(10,6,15,28);
      return canvas.toDataURL('image/png');
    },index);
    ids.push((await send('asset.add',{name,dataUrl,setDraft:false})).id);
  }
  assert.notEqual(...ids);
  await page.evaluate(({scope,ids})=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('portrait-studio-v1',1);
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction(['assets','creations','jobs'],'readwrite');
      const works=tx.objectStore('creations'),jobs=tx.objectStore('jobs'),assets=tx.objectStore('assets');
      for(const [index,assetId] of ids.entries()){
        const createdAt=Date.now()+index,creationId='series-candidate-'+index,jobId='job-'+creationId;
        const storyboard={schema:1,planId:scope.planId,revision:index+1,
          brief:{name:'隔离选片',theme:'两稿同镜',ratioLocked:false,facts:{}},
          shot:{id:scope.shotId,purpose:'本镜',camera:'中景',performance:'静坐',focus:'人物',
            continuity:'保持场景',exceptions:{},omit:[]},position:1,total:1};
        const snapshot={mode:'prompt',ratio:'3:4',count:1,batch:'series',prompt:'合成候选',
          variables:{},preserve:[],storyboard,provider:'codex'};
        jobs.put({id:jobId,groupId:'series-fixture-group',snapshot,kind:'generate',status:'done',stage:'已归档',
          index:0,createdAt,updatedAt:createdAt,resultIds:[assetId],nativeId:'fixture-attempt-'+index});
        works.put({id:creationId,jobId,assetId,createdAt,snapshot,prompt:'合成候选',actualReferenceIds:[]});
        const asset=assets.get(assetId);
        asset.onsuccess=()=>assets.put({...asset.result,kind:'result',creationId});
      }
      tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),{scope,ids});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  return {labels,ids};
}

async function traceReceipt(view,dropApply){
  await view.evaluate(drop=> {
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.__seriesReceiptTrace=[];
    chrome.runtime.sendMessage=(message,...args)=>{
      const result=send(message,...args);
      if(message.op!=='series.finalSelection'||!['select','check'].includes(message.request?.op))return result;
      const {op,requestId}=message.request;
      window.__seriesReceiptTrace.push({op,requestId});
      return op==='select'&&drop?result.then(answer=>{
        if(answer?.ok)throw new Error('离线验收：模拟已提交回执丢失');
        return answer;
      }):result;
    };
  },dropApply);
}

export async function verifyFormalSelection({page,send,out,resume}){
  const {labels,ids}=await seedCandidates(page,send);
  const read=()=>send('series.finalSelection',{request:{op:'read',...scope}});
  const before=await send('state');
  const action=(page,name)=>page.getByRole('button',{name,exact:true});
  const confirm=page=>page.getByRole('button',{name:'确认保存正式片',exact:true});
  async function openCandidate(view,label){
    await action(view,'最大化作品与任务').click();
    await action(view,'查看作品：'+label).click();
    const panel=view.getByRole('region',{name:'本镜正式片',exact:true});
    await action(panel,'核对本镜正式片').click();
    return panel;
  }

  const first=await openCandidate(page,labels[0]);
  await action(first,'设为本镜正式片').click();
  const dialog=page.getByRole('dialog',{name:'确认设为本镜正式片',exact:true});
  await action(dialog,'取消选片').click();
  assert.equal((await read()).selection,undefined);
  assert.equal((await read()).reviewRevision,0);
  await action(first,'设为本镜正式片').click();
  const peer=await page.context().newPage();
  const peerErrors=[];
  peer.on('pageerror',error=>peerErrors.push(error.message));
  try{
    await peer.goto(page.url());
    let second=await openCandidate(peer,labels[1]);
    await action(second,'设为本镜正式片').click();
    await page.bringToFront();
    await confirm(page).click();
    await first.getByText('当前正式片 · '+labels[0]+' · 评片修订 1',{exact:true}).waitFor();
    assert.equal((await read()).selection.assetId,ids[0]);
    await peer.bringToFront();
    await confirm(peer).click();
    await second.getByRole('alert').getByText(/正式片或候选已变化/).waitFor();
    assert.equal((await read()).selection.assetId,ids[0]);
    await action(second,'核对本镜正式片').click();
    await action(second,'替换正式片').click();
    await peer.screenshot({path:join(out,'正式片-替换确认.png')});

    await traceReceipt(peer,true);
    await confirm(peer).click();
    await second.getByText(/结果待核对 · 原操作号/).waitFor();
    assert.equal((await read()).selection.assetId,ids[1]);
    const priorTrace=resume?await peer.evaluate(()=>window.__seriesReceiptTrace):[];
    if(resume){
      await peer.reload();
      second=await openCandidate(peer,labels[1]);
      await second.getByText(/结果待核对 · 原操作号/).waitFor();
      await traceReceipt(peer,false);
    }
    await action(second,'核对原选片回执').click();
    await second.getByText(/正式片操作号.*原正式片/).waitFor();
    const trace=[...priorTrace,...await peer.evaluate(()=>window.__seriesReceiptTrace)];
    assert.equal(trace.length,2);
    assert.deepEqual(trace.map(item=>item.op),['select','check']);
    assert.equal(trace[0].requestId,trace[1].requestId);
    await action(second,'核对本镜正式片').click();
    await second.getByText('当前正式片 · '+labels[1]+' · 评片修订 2',{exact:true}).waitFor();
    await peer.screenshot({path:join(out,'正式片-原号核对与保留原片.png')});
    const after=await send('state');
    assert.deepEqual(after.jobs,before.jobs);
    assert.deepEqual(after.creations,before.creations);
    assert.deepEqual(after.assets,before.assets);
    assert.deepEqual(peerErrors,[]);
    return {initialRevision:1,replacementRevision:2,curatedWithoutMutatingWorks:true,
      secondWindowConflictRefused:true,lostReceiptRecovered:trace,resumedAfterReload:resume,queuedJobs:0};
  }finally{await peer.close();}
}
