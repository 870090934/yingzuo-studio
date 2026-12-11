(() => {
  if(window.parent===window)return;
  const routes=new Set(['workbench','editor','series']);
  const route=()=>location.hash.slice(1).split('?')[0]||'workbench';
  const send=message=>window.parent.postMessage(message,location.origin);
  const element=(tag,className,text)=>{
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(text!==undefined)node.textContent=text;
    return node;
  };
  const setText=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const button=(text,action)=>{
    const node=element('button','studio-control',text);
    node.type='button';
    node.addEventListener('click',action);
    return node;
  };

  let serial=0,readId=0,inFlight,saveTimer,view,dirty=false,blocked=false,error='',tab='提示词';
  const panel=element('section','yz-live-prompt');
  panel.setAttribute('aria-label','正式创作编辑');
  const tabs=element('div','panel-tabs');
  tabs.setAttribute('aria-label','创作编辑视图');
  const tabButtons=['提示词','修改要求','执行预览'].map(label=>button(label,()=>{
    tab=label;
    update();
    if(label==='修改要求')inline.querySelector('[data-yz-modification]')?.setAttribute('open','');
  }));
  tabs.append(...tabButtons);
  const meta=element('div','editor-meta');
  const origin=element('strong');
  const recipeSwitch=element('label','yz-prompt-use','参与生成');
  const use=element('input');
  use.type='checkbox';
  use.addEventListener('change',()=>write({op:'participate',checked:use.checked}));
  recipeSwitch.append(use);
  meta.append(origin,recipeSwitch);
  const box=element('div','editor-box yz-prompt-box');
  const input=element('textarea','home-sync-draft');
  input.setAttribute('aria-label','创作提示词');
  input.placeholder='写下你想拍的画面，或载入当前样片的反推结果。';
  input.maxLength=48000;
  input.spellcheck=false;
  const footer=element('footer','editor-tools');
  const count=element('span');
  const actions=element('div');
  const copy=button('复制',async()=>{
    try{await navigator.clipboard.writeText(input.value);error='已复制提示词';}
    catch{input.focus();input.select();error='已选中正文，可按 Ctrl+C 复制';}
    update();
  });
  const recipe=button('存为生图配方',()=>write({op:'recipe'}));
  actions.append(copy,recipe);
  footer.append(count,actions);
  box.append(input,footer);
  const reverse=element('details','yz-prompt-reverse');
  const reverseHeading=element('summary','', '原反推正文');
  const reverseText=element('pre');
  const apply=button('核对并载入反推',()=>write({op:'reverse',id:view.reverse.id,updatedAt:view.reverse.updatedAt}));
  reverse.append(reverseHeading,reverseText,apply);
  const status=element('p','yz-prompt-status');
  status.setAttribute('role','status');
  const reload=button('载入已保存草稿',()=>{
    if(dirty&&!window.confirm('放弃此窗口尚未保存的正文，载入已保存的草稿？'))return;
    clearTimeout(saveTimer);
    markDirty(false);
    blocked=false;
    error='';
    read();
    update();
  });
  const retry=button('重试保存',()=>{
    blocked=false;
    error='';
    flush();
  });
  const recovery=element('div','yz-prompt-recovery');
  recovery.append(retry,reload);
  const handoff=element('div','yz-prompt-handoff');
  const inline=element('div','yz-inline-requirements');
  inline.dataset.yzInlineRequirements='';

  function openTool(tool){
    if(dirty||inFlight){flush();error='草稿正在保存，保存后可打开此工具。';update();return;}
    send({type:'yingzuo:open-tool',tool});
  }
  const configuration=button('本次生图配置',()=>openTool('editor-configuration'));
  const configurationRow=element('div','yz-live-configurations');
  const fixedPrompt=button('固定附加提示词',()=>openTool('editor-fixed-prompt'));
  const compact=button('自动精简',()=>write({op:'compact'}));
  compact.title='调用导演对话模型精简当前正文，只发送文字';
  const undoCompact=button('撤销精简',()=>write({op:'compact-undo'}));
  configurationRow.append(configuration,fixedPrompt,compact,undoCompact);
  const openDraft=button('打开真实系列草稿',()=>openTool('draft'));
  const budget=button('打开执行预览',()=>openTool('editor-budget'));
  handoff.append(openDraft,budget);
  panel.append(tabs,meta,box,configurationRow,status,recovery,reverse,inline,handoff);

  function markDirty(value){
    if(dirty===value)return;
    dirty=value;
    send({type:'yingzuo:editor-pending',pending:value});
  }
  input.addEventListener('input',()=>{
    markDirty(true);
    error='';
    if(!blocked){clearTimeout(saveTimer);saveTimer=setTimeout(flush,220);}
    update();
  });
  input.addEventListener('blur',flush);
  input.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){
      event.preventDefault();
      flush();
    }
  });
  window.addEventListener('beforeunload',event=>{
    if(!dirty)return;
    event.preventDefault();
    event.returnValue=true;
  });

  function flush(){
    clearTimeout(saveTimer);
    if(dirty&&!blocked&&!inFlight&&view&&!view.scoped)
      write({op:'replace',text:input.value});
  }
  function read(){
    if(!routes.has(route()))return;
    readId=++serial;
    send({type:'yingzuo:editor-read',route:route(),request:readId});
  }
  function write(action){
    if(!view||view.scoped||inFlight||blocked||(dirty&&action.op!=='replace'))return;
    const address=route();
    if(!routes.has(address))return;
    inFlight={id:++serial,action,address};
    error='';
    send({type:'yingzuo:editor-action',route:address,request:inFlight.id,token:view.token,action});
    update();
  }
  function adopt(next){
    view=next;
    if(!dirty&&!next.scoped&&input.value!==next.text)input.value=next.text;
    update();
  }
  function update(){
    const scoped=route()==='series'||view?.scoped===true;
    for(const node of tabButtons)node.setAttribute('aria-pressed',String(node.textContent===tab));
    const editing=tab==='提示词'&&!scoped;
    meta.hidden=!editing;
    box.hidden=!editing;
    input.disabled=!view||scoped;
    configurationRow.hidden=!editing;
    configuration.disabled=!view||dirty||!!inFlight||blocked;
    fixedPrompt.disabled=!view||dirty||!!inFlight||blocked;
    compact.disabled=fixedPrompt.disabled||!input.value.trim();
    setText(compact,inFlight?.action.op==='compact'?'导演精简中…':'自动精简');
    undoCompact.hidden=!view?.canUndoCompaction;
    undoCompact.disabled=fixedPrompt.disabled;
    const configurationCharacters=view?.configurationCharacters??0;
    const fixedCharacters=view?.fixedPromptCharacters??0;
    setText(count,(input.value.length+configurationCharacters+fixedCharacters).toLocaleString()+' 字'+
      (configurationCharacters?' · 配置 +'+configurationCharacters.toLocaleString():'')+
      (fixedCharacters?' · 附加 +'+fixedCharacters.toLocaleString():''));
    count.title=configurationCharacters||fixedCharacters?'包含本次生图的配置和附加提示词':'';
    setText(origin,view&&!scoped?[view.source,dirty?'本地编辑':view.origin].filter(Boolean).join(' · '):'当前草稿');
    use.disabled=!view?.participation?.available||dirty||!!inFlight||blocked;
    use.checked=inFlight?.action.op==='participate'?inFlight.action.checked:view?.participation?.checked??false;
    copy.disabled=!input.value;
    recipe.disabled=!view||!input.value.trim()||dirty||!!inFlight||blocked;
    const result=editing?view?.reverse:undefined;
    reverse.hidden=!result;
    if(result){
      setText(reverseHeading,result.applied?'原反推正文':'当前样片已有反推结果');
      setText(reverseText,result.text);
      apply.hidden=result.applied;
      apply.disabled=dirty||!!inFlight||blocked;
    }else{
      reverse.open=false;
      setText(reverseHeading,'原反推正文');
      setText(reverseText,'');
    }
    openDraft.hidden=!scoped;
    inline.hidden=scoped||tab==='执行预览';
    budget.hidden=scoped||tab!=='执行预览';
    handoff.hidden=openDraft.hidden&&budget.hidden;
    retry.hidden=!dirty||!blocked;
    reload.hidden=!blocked;
    recovery.hidden=retry.hidden&&reload.hidden;
    setText(status,error||(blocked?'草稿尚未保存。':inFlight?.action.op==='compact'?'导演正在精简提示词…':inFlight?'正在保存或核对…':dirty?'正在保存草稿…':
      !view?'正在读取本机草稿…':scoped?'请在原创作草稿中选择系列或镜头。':editing?'草稿已保存':''));
    status.hidden=!status.textContent;
  }

  let inlineAttached=false;
  function mount(){
    const address=route();
    if(!routes.has(address))panel.remove();
    else{
      const compact=document.querySelector('#root [data-zone="editor"]');
      const expanded=address==='editor'?document.querySelector('#root .editing-layout'):null;
      if(compact&&address!=='editor'){
        if(panel.parentElement!==compact)compact.append(panel);
      }else if(expanded&&expanded.parentElement){
        if(panel.previousElementSibling!==expanded)expanded.after(panel);
      }
    }
    const attached=panel.isConnected&&address!=='series';
    if(attached!==inlineAttached){
      inlineAttached=attached;
      send({type:'yingzuo:inline-requirements'});
    }
    document.body.toggleAttribute('data-live-prompt',panel.isConnected);
  }
  let scheduled=false;
  const root=document.getElementById('root');
  if(root)new MutationObserver(()=>{
    if(scheduled)return;
    scheduled=true;
    queueMicrotask(()=>{scheduled=false;mount();});
  }).observe(root,{subtree:true,childList:true});
  window.addEventListener('hashchange',()=>{
    if(!dirty&&!inFlight)view=undefined;
    tab='提示词';
    mount();update();read();
  });
  window.addEventListener('message',event=>{
    if(event.source!==window.parent||event.origin!==location.origin)return;
    const message=event.data;
    if(message?.type==='yingzuo:catalogue-changed'||message?.type==='yingzuo:draft-changed'){read();return;}
    if(message?.type==='yingzuo:editor-blocked'){
      flush();error='草稿尚未保存，保存后再打开执行确认。';update();return;
    }
    if(message?.type==='yingzuo:editor-view'&&message.route===route()&&message.request===readId){
      if(message.view&&!dirty&&!inFlight)adopt(message.view);
      else if(message.error&&!dirty){error=message.error;update();}
      return;
    }
    if(message?.type!=='yingzuo:editor-result'||message.request!==inFlight?.id||message.route!==inFlight.address)return;
    const {action,address}=inFlight;
    inFlight=undefined;
    if(message.error){
      error=message.error;
      blocked=action.op==='replace';
      if(!dirty)read();
      else if(!blocked)flush();
      update();
      return;
    }
    if(message.notice&&!dirty)error=message.notice;
    if(action.op==='replace')markDirty(input.value!==action.text);
    if(message.view&&(route()===address||route()!=='series'&&address!=='series'))adopt(message.view);
    else update();
    if(dirty)flush();
    else read();
  });
  mount();update();read();
})();
