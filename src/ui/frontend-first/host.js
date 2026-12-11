(() => {
const routeLinks={
  library:['专业库','libraries'],
  people:['人物卡','characters'],
  assets:['我的资产','assets'],
  series:['系列分镜','series'],
  recipes:['配方管理','recipes'],
  settings:['工作台设置','settings'],
  'category-reverse':['分类反推','category-reverse'],
  'color-studio':['色彩工作室','color-studio'],
  structure:['画面结构分析','structure'],
  'person-builder':['人物卡制作','person-builder'],
  roles:['导演岗位管理'],
  schemes:['方案保存与混合','recipes','在配方库选择具体方案，再用原核对流程采用。'],
  preflight:['执行预览','budget'],
  conflicts:['冲突审核','libraries','请先选择需要核对的方案或专业配置，再查看对应差异。'],
  retouch:['局部修改','assets','从本机作品打开详情，再选择「修改这张」。'],
};
const livePages=new Set(['workbench','series','library','people','assets','recipes']);
const retiredColumnRoutes={references:'workbench',editor:'workbench',professional:'library',works:'assets'};
const shortcuts=['series','recipes','settings','category-reverse','color-studio','structure','person-builder','roles','schemes','preflight','conflicts','retouch'];
const currentRoute=()=>location.hash.slice(1).split('?')[0]||'workbench';
const send=message=>window.parent.postMessage(message,location.origin);
const openTool=tool=>send({type:'yingzuo:open-tool',tool});
const element=(tag,className,value)=>{
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(value)node.textContent=value;
  return node;
};
const button=(label,action)=>{
  const node=element('button','studio-control',label);node.type='button';node.addEventListener('click',action);return node;
};
const root=document.getElementById('root');
const notice=element('aside');
notice.id='integration-notice';
notice.setAttribute('aria-label','本机资料状态');
const label=element('strong',undefined,'本机工作台');
const noticeMessage=element('span');
noticeMessage.setAttribute('role','status');
const counters=element('small',undefined,'读取本机资料…');
notice.append(label,noticeMessage,counters);
document.body.prepend(notice);
document.body.dataset.installedUi='true';

if(window.parent===window){
  counters.textContent='请从映作扩展图标打开本机工作台';
}else{
  const gateway=element('main','yz-route-gateway');
  gateway.hidden=true;
  document.body.append(gateway);
  let gatewayRoute,modeRequest=0,activeTasks,context,statusRefresh,frameUpdate,toolOpener,directorMount,directGenerating=false;
  const toolsMenu=element('dialog','yz-tool-menu');
  toolsMenu.setAttribute('aria-label','工作台与管理工具');
  const menuHead=element('div','dialog-head');
  menuHead.append(element('h2',undefined,'工作台与管理工具'),button('关闭',()=>toolsMenu.close()));
  const menuBody=element('div','dialog-body flow-tool-list');
  for(const key of shortcuts){
    const [title,tool,description]=routeLinks[key];
    menuBody.append(button(title,()=>{
      toolsMenu.close();
      if(key==='roles'||description)location.hash=key;
      else openTool(tool);
    }));
  }
  toolsMenu.append(menuHead,menuBody);
  toolsMenu.addEventListener('close',()=>{if(toolOpener?.isConnected)toolOpener.focus({preventScroll:true});});
  document.body.append(toolsMenu);

  function renderRoute(){
    const route=currentRoute();
    const replacement=Object.hasOwn(retiredColumnRoutes,route)?retiredColumnRoutes[route]:undefined;
    if(replacement){location.replace('#'+replacement);return;}
    const supported=livePages.has(route);
    gateway.hidden=supported;
    document.body.toggleAttribute('data-live-gateway',!supported);
    if(supported||gatewayRoute===route)return;
    gatewayRoute=route;
    gateway.replaceChildren();
    const row=routeLinks[route];
    const title=element('h1',undefined,row?.[0]??'工作台');
    const actions=element('div','local-actions');
    if(row?.[1])actions.append(button('打开'+row[0],()=>openTool(row[1])));
    actions.append(button('返回五栏工作台',()=>{location.hash=context?.series?'series':'workbench';}));
    gateway.append(title);
    if(row?.[2])gateway.append(element('p',undefined,row[2]));
    gateway.append(actions);
    if(route==='roles'){
      const manager=element('section','yz-director-profiles');
      manager.id='yz-director-profiles';
      manager.setAttribute('aria-label','本机导演岗位');
      gateway.append(manager);
      send({type:'yingzuo:director-profiles'});
    }
  }
  function updateDecorations(){
    const director=root?.querySelector('[data-zone=director]');
    if(director){
      if(!directorMount){
        directorMount=element('div','yz-live-director');
        director.append(directorMount);
        send({type:'yingzuo:inline-director'});
      }else if(directorMount.parentElement!==director)director.append(directorMount);
      directorMount.hidden=false;
    }else if(directorMount&&directorMount.parentElement!==document.body){
      directorMount.hidden=true;
      document.body.append(directorMount);
    }
    const subbar=root?.querySelector('.subbar');
    if(subbar){
      let title=subbar.querySelector(':scope > .yz-current-context');
      if(!title){
        title=element('strong','yz-current-context');
        subbar.querySelector('.mode-tabs')?.after(title);
      }
      const text=currentRoute()==='series'?(context?.series&&context.shots?('当前系列 · '+context.shots+' 镜'):'系列分镜待选'):'当前单张草稿';
      if(title.textContent!==text)title.textContent=text;
    }
    const summary=root?.querySelector('.dock-summary');
    if(summary){
      let line=summary.querySelector('.yz-live-dock');
      if(!line){line=element('span','yz-live-dock');summary.append(line);}
      const current=context?[context.hasSource?'已有样片':'未选样片',
        context.hasPrompt?(context.promptEnabled?'正文已选':'正文未参与'):'草稿正文为空'].join(' / '):'读取当前草稿…';
      if(line.textContent!==current)line.textContent=current;
    }
    const actions=root?.querySelector('.run-actions');
    if(actions&&!actions.querySelector('.yz-quick-recipes')){
      const quick=element('button','yz-quick-recipes');
      quick.type='button';
      quick.append(element('strong',undefined,'快速配置'));
      actions.prepend(quick);
    }
    const generate=[...actions?.querySelectorAll('button:has(strong)')??[]]
      .find(item=>item.querySelector('strong').textContent.trim()==='生成');
    if(generate&&directGenerating)generate.setAttribute('aria-busy','true');
    else generate?.removeAttribute('aria-busy');
    const task=root?.querySelector('.top-end .task-link'),count=task?.querySelector('b');
    if(count){
      const text='任务 '+(activeTasks??'—');
      if(count.textContent!==text)count.textContent=text;
      if(task.getAttribute('aria-label')!==text)task.setAttribute('aria-label',text);
    }
  }
  function scheduleDecorations(){
    if(frameUpdate!==undefined)return;
    frameUpdate=requestAnimationFrame(()=>{frameUpdate=undefined;updateDecorations();});
  }
  function refreshStatus(){
    clearTimeout(statusRefresh);
    statusRefresh=setTimeout(()=>send({type:'yingzuo:request-ui-status'}),75);
  }
  window.addEventListener('hashchange',()=>{gatewayRoute=undefined;noticeMessage.textContent='';renderRoute();scheduleDecorations();});
  document.addEventListener('click',event=>{
    const target=event.target instanceof Element?event.target.closest('button'):null;
    if(!target||target.disabled)return;
    const text=target.textContent.trim();
    let tool;
    if(target.closest('.top-end')){
      tool=target.matches('.top-search')?'search':target.matches('.task-link')?'queue':({通知:'notices',设置:'settings'})[text];
    }else if(target.matches('.shooting-trigger'))tool='workbench-shooting';
    else if(target.matches('[data-zone=director] .open-column'))tool='workbench-director';
    else if(target.matches('.track-toggle'))tool='series';
    else if(target.closest('.sub-actions'))tool=({草稿:'draft',保存方案:'editor-recipe',历史:'queue'})[text];
    else if(target.closest('.run-actions'))tool=({快速配置:'quick-recipes',确认输出:'prepare',一键生成:'pipeline',生成:'generate'})[target.querySelector('strong')?.textContent.trim()];
    if(target.matches('.tools-toggle')){
      event.preventDefault();event.stopPropagation();
      toolOpener=target;toolsMenu.showModal();return;
    }
    if(target.closest('.mode-tabs')&&['单张','系列'].includes(text)&&['workbench','series'].includes(currentRoute())){
      event.preventDefault();event.stopPropagation();
      send({type:'yingzuo:mode-select',request:++modeRequest,mode:text==='系列'?'series':'variants'});return;
    }
    if(typeof tool!=='string')return;
    event.preventDefault();event.stopPropagation();openTool(tool);
  },true);
  window.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!event.isComposing){
      event.preventDefault();event.stopPropagation();openTool('search');
    }
  },true);
  if(root)new MutationObserver(scheduleDecorations).observe(root,{subtree:true,childList:true,characterData:true});
  window.addEventListener('message',event=>{
    if(event.source!==window.parent||event.origin!==location.origin)return;
    const data=event.data;
    if(data?.type==='yingzuo:mode-result'&&data.request===modeRequest){
      if(data.error){noticeMessage.textContent=data.error;return;}
      noticeMessage.textContent='';
      location.hash=data.mode==='series'?'series':'workbench';
      if(data.needsPlan)openTool('series');
      return;
    }
    if(data?.type==='yingzuo:direct-generate-state'){
      directGenerating=data.pending===true;
      if(data.error)noticeMessage.textContent=data.error;
      scheduleDecorations();
      return;
    }
    if(data?.type==='yingzuo:catalogue-changed'||data?.type==='yingzuo:draft-changed'){refreshStatus();return;}
    if(data?.type!=='yingzuo:ui-status')return;
    activeTasks=Number.isSafeInteger(data.data?.activeTasks)&&data.data.activeTasks>=0?data.data.activeTasks:undefined;
    context=data.data?.context;
    scheduleDecorations();
    counters.textContent=data.data?'素材 '+data.data.assets+' · 人物卡 '+data.data.people+' · 任务记录 '+data.data.tasks:'本机资料暂不可读';
  });
  renderRoute();
  scheduleDecorations();
  refreshStatus();
}
})();
