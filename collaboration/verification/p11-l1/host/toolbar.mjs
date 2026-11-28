import assert from 'node:assert/strict';

// Real workbench handlers. The clipboard input and the time at which the real RPC reply reaches the UI are controlled.
export async function exerciseToolbar(context,page,url){
 const second=await context.newPage();
 await second.goto(url);
 const rpc=(op,args={})=>second.evaluate(async msg=>{
  const reply=await chrome.runtime.sendMessage(msg);if(!reply.ok)throw Error(reply.error);return reply.data;
 },{portraitStudio:1,op,...args});
 const cases=[];
 try{
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'工作台',exact:true}).click();
  for(const [kind,conflict] of [['drop',true],['paste',true],['clipboard',true],['drop',false],['paste',false],['clipboard',false]]){
   const name=kind+'-'+(conflict?'late':'current');
   const initial=(await rpc('state')).draft;
   const original={sourceId:'sibling',prompt:'甲 '+name,promptEdited:true,inputs:{source:false,white:false,recipe:true,identity:false,decompose:false}};
   assert.equal((await rpc('draft.save',{...original,expectedDraft:initial})).saved,true);
   await page.bringToFront();
   await page.evaluate(()=>window.dispatchEvent(new FocusEvent('focus')));
   await page.waitForFunction(text=>document.querySelector('.prompt-editor')?.value===text,original.prompt);
   const base=await rpc('state');
   const pngs=await page.evaluate(async({kind,index})=>{
    const files=[];
    for(let i=0;i<2;i++){
     const canvas=document.createElement('canvas');canvas.width=canvas.height=4;
     const ctx=canvas.getContext('2d');ctx.fillStyle='rgb('+index+','+(i+31)+',133)';ctx.fillRect(0,0,4,4);
     const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
     files.push(new File([blob],'合成-'+index+'-'+i+'.png',{type:'image/png'}));
    }
    const gate={uploads:[],saves:[]};window.l1Toolbar=gate;
    const original=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=async(msg,...args)=>{
     const reply=await original(msg,...args);
     if(msg.op==='asset.add'&&reply.ok){
      gate.uploads.push(reply.data.id);
      if(kind!=='clipboard'&&gate.uploads.length===1)await new Promise(resolve=>{gate.resume=resolve;});
     }
     if(msg.op==='draft.save')gate.saves.push({reply:reply.ok,accepted:reply.data?.saved,source:msg.expectedDraft?.sourceId});
     return reply;
    };
    gate.restore=()=>{chrome.runtime.sendMessage=original;};
    if(kind==='clipboard'){
     Object.defineProperty(navigator,'clipboard',{configurable:true,value:{read:async()=>{
      await new Promise(resolve=>{gate.resume=resolve;});
      return files.map(file=>({types:[file.type],getType:async()=>file}));
     }}});
    }else{
     const data=new DataTransfer();for(const f of files)data.items.add(f);
     if(kind==='drop'){
      const target=document.querySelector('.experience-references')??document.querySelector('.creator-panel');
      target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));
     }else window.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
    }
    return files.length;
   },{kind,index:cases.length+1});assert.equal(pngs,2);
   if(kind==='clipboard')await page.locator('.source-toolbar button[title*="剪贴板"]').click();
   await page.waitForFunction(()=>typeof window.l1Toolbar.resume==='function');
   let target=base;
   if(conflict){
    const next={...base.draft,prompt:'乙 '+name,...(kind==='drop'?{sourceId:'restored'}:{})};
    assert.equal((await rpc('draft.save',{...next,expectedDraft:base.draft})).saved,true);
    await page.evaluate(()=>window.dispatchEvent(new FocusEvent('focus')));
    await page.waitForFunction(text=>document.querySelector('.prompt-editor')?.value===text,next.prompt);
    target=await rpc('state');
   }
   await page.evaluate(()=>window.l1Toolbar.resume());
   await page.waitForFunction(()=>window.l1Toolbar.uploads.length===2&&!document.querySelector('.source-toolbar button')?.disabled);
   const trace=await page.evaluate(()=>{const t=window.l1Toolbar;t.restore();return {uploads:t.uploads,saves:t.saves};});
   const end=await rpc('state');
   assert.equal(new Set(trace.uploads).size,2);
   assert(trace.uploads.every(id=>end.assets.some(x=>x.id===id&&!x.deletedAt)));
   if(conflict){
    assert.deepEqual(end.draft,target.draft);assert.deepEqual(trace.saves,[]);
   }else{
    assert.equal(trace.saves.length,1);assert.equal(trace.saves[0].accepted,true);assert.equal(end.draft.inputs.source,true);
    assert.deepEqual(end.draft.inputs.extraSourceIds,trace.uploads);assert.equal(end.draft.sourceId,original.sourceId);
   }
   assert.deepEqual(end.jobs,target.jobs);assert.deepEqual(end.creations,target.creations);
   cases.push({kind,conflict,...trace,activeSource:end.draft.sourceId,body:end.draft.prompt,sourceMask:end.draft.inputs.source,
    extras:end.draft.inputs.extraSourceIds??[],unchangedJobCount:end.jobs.length,unchangedCreationCount:end.creations.length});
  }
  return cases;
 }finally{await second.close();}
}
