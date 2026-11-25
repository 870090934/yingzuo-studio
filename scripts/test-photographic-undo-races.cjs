const assert=require('node:assert/strict');

// Two real extension windows share the worker. Only the selected RPC's delivery or reply is gated.
module.exports=async function verifyUndoRaces({page,peer,library,hand,checks}){
 const button=(p,name)=>p.getByRole('button',{name,exact:true});
 const undo=button(page,'撤销摄影色彩应用');
 const editor=page.getByLabel('创作提示词',{exact:true});
 const rpc=(p,m)=>p.evaluate(m=>chrome.runtime.sendMessage({portraitStudio:1,...m}),m);
 const state=async()=>{const r=await rpc(peer,{op:'state'});assert.ok(r.ok);return r.data;};
 const color=d=>d.inputs?.parameters?.find(b=>b.id==='photographic_color');
 const save=async(patch)=>{const d=(await state()).draft;const r=await rpc(peer,{op:'draft.save',...d,...patch,expectedDraft:d});assert.equal(r.data?.saved,true);};
 const savedText=text=>page.waitForFunction(async text=>(await chrome.runtime.sendMessage({portraitStudio:1,op:'state'})).data.draft.prompt===text,text);
 async function choose(p,i){
  await button(p,'摄影色彩').click();
  const dialog=p.locator('dialog.modal[open]');
  await dialog.getByLabel('快捷组合预设',{exact:true}).selectOption(library.presets[i].id);
  await button(dialog,'应用到本次生图').click();
  await dialog.waitFor({state:'hidden'});
 }
 async function arm(){
  await choose(page,2);
  const before=color((await state()).draft);
  await choose(page,1);await undo.waitFor();
  return {before,after:await state()};
 }
 async function stale(atApply){
  await undo.waitFor({state:'hidden'});
  const now=await state();
  assert.notEqual(now.colorRevision,atApply.colorRevision);
  // Fresh expected draft, same active color: only the stale mutation identity can reject this write.
  const r=await rpc(peer,{op:'draft.save',...now.draft,inputs:{...now.draft.inputs,parameters:[]},
   expectedDraft:now.draft,expectedColorRevision:atApply.colorRevision,colorAction:'undo'});
  assert.equal(r.data.saved,false);assert.deepEqual((await state()).draft,now.draft);
 }
 const first=await arm();
 await button(peer,'移除'+color(first.after.draft).name).click();
 await undo.waitFor({state:'hidden'});
 await choose(peer,1);
 assert.deepEqual(color((await state()).draft),color(first.after.draft));
 await stale(first.after);
 checks.push('ABA: removed and recreated the identical block in B; old receipt rejected with current draft CAS');
 const direct=await arm();await choose(peer,1);await stale(direct.after);
 const replaced=await arm();await choose(peer,3);await stale(replaced.after);
 checks.push('B re-applied identical color without removal, then separately replaced a color; old receipts retired');

 const source=await arm();
 await save({sourceId:'race-fixture-source'});await save({sourceId:source.after.draft.sourceId??null});
 await stale(source.after);
 const subject=await arm();
 for(const id of ['race-fixture-person',subject.after.prefs.quick.characterId]){
  const r=await rpc(peer,{op:'prefs.save',prefs:{quick:{characterId:id}}});assert.ok(r.ok);
 }
 await stale(subject.after);
 checks.push('Source and character each changed away and back; both old revisions rejected');

 async function gate(where){
  await page.evaluate(where=>{
   const original=chrome.runtime.sendMessage.bind(chrome.runtime);
   let release;
   const latch=new Promise(r=>{release=r;});
   const g=window.undoRace={calls:0,entered:false,finished:false,release,restore:()=>{chrome.runtime.sendMessage=original;}};
   chrome.runtime.sendMessage=async(...args)=>{
    if(args[0]?.colorAction!=='undo')return original(...args);
    g.calls++;
    if(where==='before'){g.entered=true;await latch;}
    const res=await original(...args);
    g.saved=res.data?.saved;
    if(where==='after'){g.entered=true;await latch;}
    g.finished=true;return res;
   };
  },where);
 }
 const delayed=await arm();await gate('after');
 await undo.evaluate(b=>{b.click();b.click();});
 await page.waitForFunction(()=>window.undoRace.entered);
 const typed=hand+' 撤销回执尚未返回时的新输入。';
 await editor.fill(typed);await editor.blur();
 assert.equal(await editor.inputValue(),typed);
 assert.deepEqual(color((await state()).draft),delayed.before);
 await page.evaluate(()=>window.undoRace.release());
 await savedText(typed);await undo.waitFor({state:'hidden'});
 assert.equal(await editor.inputValue(),typed);
 assert.equal(await page.evaluate(()=>window.undoRace.calls),1);
 assert.deepEqual(color((await state()).draft),delayed.before);
 await page.evaluate(()=>window.undoRace.restore());
 checks.push('Delayed real successful undo reply: two clicks caused one RPC, later handwriting persisted and only the target color reverted');

 const cas=await arm();await gate('before');await undo.click();
 await page.waitForFunction(()=>window.undoRace.entered);
 const remote='并发写入的远端正文';
 await save({prompt:remote});
 await page.evaluate(()=>window.undoRace.release());
 await page.waitForFunction(()=>window.undoRace.finished);
 await page.getByText('草稿已在其他窗口更新，本次撤销未写入',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.undoRace.saved),false);
 const now=await state();
 assert.equal(now.draft.prompt,remote);assert.deepEqual(color(now.draft),color(cas.after.draft));
 await page.evaluate(()=>window.undoRace.restore());
 checks.push('B changed draft after A read it and before worker CAS; rejected write retained remote text and color');

 const concurrent=await arm();await gate('after');await undo.click();
 await page.waitForFunction(()=>window.undoRace.entered);
 await button(page,'移除'+color(concurrent.after.draft).name).click();
 await page.evaluate(()=>window.undoRace.release());
 const useRemote=page.getByRole('button',{name:'载入最新草稿',exact:true});
 await useRemote.waitFor();
 assert.deepEqual(color((await state()).draft),concurrent.before);
 await useRemote.click();await useRemote.waitFor({state:'hidden'});
 await page.evaluate(()=>window.undoRace.restore());
 checks.push('Same-domain local removal during delayed successful undo retained the local conflict and allowed explicit load of the saved version');

 const cleanup=(await state()).draft;
 await save({prompt:hand,inputs:{...cleanup.inputs,parameters:cleanup.inputs.parameters.filter(b=>b.id!=='photographic_color')}});
 await savedText(hand);
};
