import {zipSync} from 'fflate';
import {downloadBlob} from './api';
import {ART_STYLE_ID,ART_STYLE_VERSION,artPresets,artVariables} from '../shared/art-style/catalog';
import {portraitLookSchema} from '../shared/portrait-look';
import {listProfessionalDirectory} from '../shared/professional-directory';
import {professionalNavigationOperation} from '../shared/professional-navigation';
import {draftSignature} from '../shared/draft-comparison';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {otherReferenceName} from '../shared/preparation';
import {preparePromptEditorSave,projectPromptEditor,promptEditorBudgetRequest,promptEditorRoutes} from './frontend-first/live-prompt';
import {referenceInputs,referenceSelectionPatch,removeWorkbenchReference} from './frontend-first/live-reference';

const requested = new URL(location.href);
const params = requested.searchParams;
const extensionPage = location.protocol === 'chrome-extension:' && location.hostname === globalThis.chrome?.runtime?.id;
const standalone = window.top === window && params.get('standalone') === '1' &&
  !params.has('token') && !params.has('embedded') && !params.has('tool');


const resourcePages = new Set(['people','assets','recipes','references']);
const knownTools=new Set(['libraries','characters','assets','search','notices','prepare','pipeline','generate',
  'draft','queue','series','recipes','settings','category-reverse','structure','budget','color-studio',
  'workbench-director','workbench-shooting','quick-recipes','reference-source','reference-white','reference-sketch','reference-depth',
  'reference-decompose','reference-other','references-current','person-builder','editor-recipe']);
const rpc = async (op,fields={})=>{
  const reply=await chrome.runtime.sendMessage({portraitStudio:1,op,...fields});
  if(!reply?.ok)throw new Error(reply?.error||'本机资料暂不可读');
  return reply.data;
};


const workbenchPages=new Set(['workbench','series']);
const professionalPages=new Set([...workbenchPages,'professional','library']);

async function readProfessionalDirectory(readState) {
  const [libraries,look,state]=await Promise.all([
    rpc(professionalNavigationOperation,{request:{op:'list'}}),
    rpc('portraitLook.open',{schema:portraitLookSchema}),
    readState('professional'),
  ]);
  const byOwner=new Map(libraries.map(entry=>[entry.library.owner,entry]));
  const applied=new Set(state.applied);
  return listProfessionalDirectory().flatMap(({id,name,category})=>{
    if(id===ART_STYLE_ID)return [{id,name,category,version:ART_STYLE_VERSION,
      fieldCount:Object.keys(artVariables).length,presetCount:artPresets.length,applied:applied.has(id)}];
    if(id==='portrait-look')return [{id,name,category,version:null,
      fieldCount:0,presetCount:look.looks.length,applied:state.lookActive}];
    const entry=byOwner.get(id);
    return entry?[{id,name:entry.name,category,version:entry.library.libraryVersion,
      fieldCount:entry.fields.length,presetCount:entry.presets.length,applied:applied.has(id)}]:[];
  });
}
if (extensionPage && standalone && params.get('ui') !== 'connected' && params.get('ui') !== 'legacy') {
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    if (link.getAttribute('href') === 'ui.css') link.remove();
  }
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = 'next-ui.css';
  document.head.append(style);
  const program = document.createElement('script');
  program.src = 'next-ui.js';
  document.head.append(program);
} else if (extensionPage && standalone && params.get('ui') === 'legacy') {
  const frame = document.createElement('iframe');
  frame.title = '映作新版工作台';
  frame.sandbox = 'allow-scripts allow-same-origin allow-modals allow-downloads';
  frame.src = new URL('workbench-v2/index.html' + requested.hash, requested).href;
  frame.style.cssText = 'display:block;border:0;width:100%;height:100dvh';
  document.title = '映作 · 新版工作台';
  document.getElementById('root').append(frame);
  const tell=(data)=>frame.contentWindow?.postMessage(data,location.origin);
  const route=()=>frame.contentWindow?.location.hash.slice(1).split('?')[0]||'workbench';
  let authorized, catalogueEpoch=0,imageAuthorityEpoch=0;
  let authorizedProfessional, professionalEpoch=0;
  let editorPending=false,editorDocument,compactionUndo;
  const editorSnapshots=new Map();
  function retainEditorDocument() {
    const current=frame.contentDocument;
    if(current===editorDocument)return;
    editorDocument=current;
    editorSnapshots.clear();
    compactionUndo=undefined;
    editorPending=false;
    delete document.documentElement.dataset.yzEditorPending;
  }
  let stateRequest, stateEpoch=0, focusTimer, hasBrowserFocus=document.hasFocus(),blurredAt=0;
  const navigationReads=new Map();
  function readState() {
    if(stateRequest)return stateRequest;
    const request=rpc('state');
    stateRequest=request;
    const clear=()=>{if(stateRequest===request)stateRequest=undefined;};
    request.then(clear,clear);
    return request;
  }
  function readNavigationState(route) {
    const cached=navigationReads.get(route);
    if(cached&&Date.now()<cached.until)return cached.promise;
    const promise=rpc('workbench.navigation',{route});
    navigationReads.set(route,{promise,until:Date.now()+4000});
    const release=()=>{if(navigationReads.get(route)?.promise===promise)navigationReads.delete(route);};
    void promise.catch(release);
    setTimeout(release,4000);
    return promise;
  }
  function refreshCatalogues() {
    stateRequest=undefined;
    navigationReads.clear();
    stateEpoch++;
    authorized=undefined;catalogueEpoch++;imageAuthorityEpoch++;
    // Refresh counts without revoking previously listed editor entry points on this route.
    professionalEpoch++;
    tell({type:'yingzuo:catalogue-changed'});
  }
  function invalidateDraftReads(){
    stateRequest=undefined;stateEpoch++;
    for(const key of ['status','professional',...workbenchPages])navigationReads.delete(key);
    professionalEpoch++;
    if(workbenchPages.has(route()))catalogueEpoch++;
  }
  function refreshDraftViews(){
    invalidateDraftReads();
    tell({type:'yingzuo:draft-changed'});
  }
  function checkBrowserFocus() {
    clearTimeout(focusTimer);
    // The top document stays focused when the operator moves between its iframe and a dialog.
    focusTimer=setTimeout(()=>{
      const focused=document.visibilityState!=='hidden'&&document.hasFocus();
      if(focused===hasBrowserFocus)return;
      hasBrowserFocus=focused;
      if(focused){
        if(Date.now()-blurredAt>15000){
          navigationReads.clear();stateRequest=undefined;
          tell({type:'yingzuo:catalogue-revalidate'});
        }
        window.dispatchEvent(new Event('yingzuo:browser-focus'));
      }else blurredAt=Date.now();
    },0);
  }
  window.addEventListener('focus',checkBrowserFocus);
  window.addEventListener('blur',checkBrowserFocus);
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden'){
      clearTimeout(focusTimer);
      if(hasBrowserFocus)blurredAt=Date.now();
      hasBrowserFocus=false;
    }else checkBrowserFocus();
  });
  function invalidateProfessional() {
    authorizedProfessional=undefined;
    professionalEpoch++;
  }
  frame.addEventListener('load',()=>{
    retainEditorDocument();
    if(authorizedProfessional&&authorizedProfessional.document!==frame.contentDocument)invalidateProfessional();
    frame.contentWindow?.addEventListener('hashchange',invalidateProfessional);
    frame.contentWindow?.addEventListener('focus',checkBrowserFocus);
    frame.contentWindow?.addEventListener('blur',checkBrowserFocus);
  });
  function preloadTools() {
    if(document.getElementById('yz-live-layer'))return;
    const script=document.createElement('link');
    script.rel='preload';
    script.as='script';
    script.href='ui.js';
    document.head.append(script);
  }
  if(typeof requestIdleCallback==='function')requestIdleCallback(preloadTools,{timeout:1500});
  const historyKey='yingzuoTool';
  let toolSession, pendingTool;
  let previewReady=false,pendingPreview;
  function showWorkPreview(detail){window.dispatchEvent(new CustomEvent('yingzuo:work-preview',{detail}));}
  window.addEventListener('yingzuo:work-preview-ready',()=>{
    previewReady=true;
    if(pendingPreview&&authorized?.route===route()&&authorized.rows.has(pendingPreview.id))showWorkPreview(pendingPreview);
    pendingPreview=undefined;
  });

  function returnFromTool(session) {
    if(!session||session.returning||session.closingOnBack)return;
    if(history.state?.[historyKey]!==session.id){toolSession=undefined;return;}
    session.returning=true;
    history.back();
  }
  window.addEventListener('yingzuo:close-loading-tool',()=>returnFromTool(toolSession));
  window.addEventListener('yingzuo:character-used',event=>{
    const tool=document.getElementById('yz-live-layer')?.dataset.tool;
    if(!toolSession||!['characters','person-builder'].includes(tool)||!workbenchPages.has(event.detail))return;
    toolSession.creationRoute=event.detail;
  });

  function ensureToolLayer(){
    let layer=document.getElementById('yz-live-layer');
    if(!layer){
      layer=document.createElement('div');
      layer.id='yz-live-layer';
      document.body.append(layer);
      new MutationObserver(()=>{
        const session=toolSession;
        if(!session||session.returning||session.closingOnBack)return;
        if(layer.dataset.relationsOpen==='true'||layer.querySelector('dialog[open]:not(:has([data-live-tool-startup]))')){session.shown=true;return;}
        if(session.shown&&!layer.querySelector('dialog[open]'))returnFromTool(session);
      }).observe(layer,{subtree:true,childList:true,attributes:true,attributeFilter:['open','data-relations-open']});
      loadApp();
    }
    return layer;
  }
  window.addEventListener('yingzuo:direct-generate-settled',event=>{
    tell({type:'yingzuo:direct-generate-state',pending:false,error:event.detail});
  });
  let libraryOpener;
  window.addEventListener('yingzuo:library-dialog',()=>{
    if(route()!=='library')return;
    libraryOpener=frame.contentDocument?.activeElement;
    if(!toolSession){
      toolSession={id:crypto.randomUUID(),shown:false};
      history.pushState({...history.state,[historyKey]:toolSession.id},'');
    }
  });
  function openTool(tool,selected) {
    if(editorPending&&['prepare','pipeline','generate','budget','draft','editor-reverse','editor-recipe','editor-requirements','editor-budget','editor-configuration','editor-fixed-prompt',
      'workbench-shooting','quick-recipes','references-current','reference-source','reference-white','reference-sketch','reference-depth','reference-decompose','reference-other'].includes(tool)){
      tell({type:'yingzuo:editor-blocked'});
      return;
    }
    if(toolSession?.returning){pendingTool={tool,selected};return;}
    const layer=ensureToolLayer();
    if(!toolSession){
      toolSession={id:crypto.randomUUID(),shown:false};
      history.pushState({...history.state,[historyKey]:toolSession.id},'');
    }
    layer.dataset.tool=tool;
    layer.dataset.item=selected?.id??'';
    layer.dataset.items=selected?.ids?.join(',')??'';
    layer.dataset.kind=selected?.kind??'';
    layer.dataset.version=selected?.version??'';
    layer.dataset.group=selected?.group??'';
    layer.dataset.batchMode=route()==='series'||frame.contentWindow?.location.hash.includes('mode=series')?'series':'variants';
    window.dispatchEvent(new Event('yingzuo:open-tool'));
  }

  window.addEventListener('popstate',()=>{
    const session=toolSession;
    if(!session||history.state?.[historyKey]===session.id)return;
    if(session.returning){
      toolSession=undefined;
      if(session.creationRoute&&!workbenchPages.has(route())&&frame.contentWindow)
        frame.contentWindow.location.hash=session.creationRoute;
      else if(libraryOpener?.isConnected)libraryOpener.focus({preventScroll:true});
      libraryOpener=undefined;
      const next=pendingTool;
      pendingTool=undefined;
      if(next)openTool(next.tool,next.selected);
      return;
    }
    const layer=document.getElementById('yz-live-layer');
    const open=[...layer?.querySelectorAll('dialog[open]')??[]].at(-1);
    if(!open&&layer?.dataset.relationsOpen==='true'){
      history.pushState({...history.state,[historyKey]:session.id},'');
      window.dispatchEvent(new Event('yingzuo:close-relations'));
      return;
    }
    if(!open){
      if(layer)layer.dataset.tool='';
      window.dispatchEvent(new Event('yingzuo:cancel-tool'));
      toolSession=undefined;
      return;
    }
    session.closingOnBack=true;
    const target=open.contains(document.activeElement)?document.activeElement:open;
    // Reuse each tool's normal close path, including unsaved changes and nested dialogs.
    if(target.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))){
      if(typeof open.requestClose==='function')open.requestClose();
      else if(open.dispatchEvent(new Event('cancel',{cancelable:true})))open.close();
    }
    setTimeout(()=>{
      if(toolSession!==session)return;
      session.closingOnBack=false;
      if(layer.dataset.relationsOpen==='true'||layer.querySelector('dialog[open]')){
        history.pushState({...history.state,[historyKey]:session.id},'');
      }else{
        toolSession=undefined;
      }
    },0);
  });
  chrome.runtime.onMessage.addListener(message=>{
    if(message?.portraitStudio===1&&message.event==='changed'){
      if(message.scope==='draft')refreshDraftViews();else refreshCatalogues();
    }
    if(message?.portraitStudio===1&&message.event==='job-stage'){
      stateRequest=undefined;
      for(const route of ['status',...workbenchPages])navigationReads.delete(route);
      if(workbenchPages.has(route()))tell({type:'yingzuo:job-stage',update:message.update,progress:message.progress});
    }
  });
  window.addEventListener('message',async event=>{
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    const message=event.data;
    if(message?.type==='yingzuo:poseware-open-source'){
      if(route()!=='assets'||!frame.contentDocument?.querySelector('.yz-poseware-results')||
         typeof message.url!=='string'||message.url.length>2048)return;
      try{
        const url=new URL(message.url);
        const allowed=['https://posewear.pages.dev','https://pwimg.0vo.pro','https://charadb-2fi.pages.dev'].includes(url.origin);
        const root=url.href==='https://posewear.pages.dev/';
        if(allowed&&!url.username&&!url.password&&!url.search&&!url.hash&&(root||/\.(webp|png|jpe?g)$/i.test(url.pathname)))
          await chrome.tabs.create({url:url.href});
      }catch{}
      return;
    }
    if(message?.type==='yingzuo:library-surface'){
      if(route()!=='library')return;
      const target=frame.contentDocument?.getElementById('yz-library-surface');
      if(!target?.isConnected)return;
      ensureToolLayer();
      window.dispatchEvent(new CustomEvent('yingzuo:library-surface',{detail:target}));
      return;
    }
    if(message?.type==='yingzuo:director-profiles'){
      if(route()!=='roles')return;
      const target=frame.contentDocument?.getElementById('yz-director-profiles');
      if(!target?.isConnected)return;
      ensureToolLayer();
      window.dispatchEvent(new CustomEvent('yingzuo:director-profiles',{detail:target}));
      return;
    }
    if(message?.type==='yingzuo:asset-batch-download'){
      const reply={type:'yingzuo:asset-batch-download-result',request:message.request};
      if(route()!=='assets'||!Number.isSafeInteger(message.request))return;
      try{
        const ids=message.ids;
        const scope=authorized;
        if(!Array.isArray(ids)||!ids.length||ids.length>100||new Set(ids).size!==ids.length||
           scope?.route!=='assets'||ids.some(id=>typeof id!=='string'||!scope.rows.has(id)))
          throw Error('请从当前资产列表重新勾选图片。');
        const state=await readState();
        const assetMap=new Map(state.assets.filter(row=>!row.deletedAt&&!isClassifiedAsset(row)).map(row=>[row.id,row]));
        const rows=ids.map(id=>assetMap.get(id));
        if(rows.some(row=>!row))throw Error('部分图片已不可下载，请重新勾选。');
        if(rows.reduce((sum,row)=>sum+row.size,0)>350*1024*1024)throw Error('本批原图超过 350 MB，请分批下载。');
        const files=Object.create(null);
        const names=new Set();
        let total=0;
        for(const row of rows){
          if(route()!=='assets')throw Error('已离开资产库。');
          const {url}=await rpc('asset.download',{id:row.id});
          if(typeof url!=='string'||!/^data:image\/[a-z0-9.+-]+;base64,/i.test(url))throw Error('原图数据无法读取。');
          const response=await fetch(url);
          const original=new Uint8Array(await response.arrayBuffer());
          if(!original.length)throw Error('原图数据为空。');
          total+=original.length;
          if(total>350*1024*1024)throw Error('本批原图超过 350 MB，请分批下载。');
          const extension=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif',
            'image/avif':'avif','image/bmp':'bmp','image/tiff':'tiff' })[row.mime]??'img';
          let stem=row.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/\.[a-z0-9]{2,5}$/i,'').trim().slice(0,100)||'图片';
          if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem))stem='_'+stem;
          let name=stem+'.'+extension;
          for(let suffix=2;names.has(name.toLowerCase());suffix++)name=stem+' ('+suffix+').'+extension;
          names.add(name.toLowerCase());
          files[name]=original;
        }
        const current=await rpc('state');
        const available=new Map(current.assets.map(row=>[row.id,row]));
        if(route()!=='assets'||rows.some(row=>{
          const latest=available.get(row.id);
          return !latest||latest.deletedAt||isClassifiedAsset(latest)||latest.createdAt!==row.createdAt;
        }))throw Error('图片状态已变化，请重新勾选后下载。');
        downloadBlob(new Blob([zipSync(files,{level:0})],{type:'application/zip'}),'映作原图.zip');
        tell(reply);
      }catch(error){tell({...reply,error:error instanceof Error?error.message:'原图未下载，请重试。'});}
      return;
    }
    if(message?.type==='yingzuo:asset-batch-change'){
      const reply={type:'yingzuo:asset-batch-change-result',request:message.request};
      if(route()!=='assets'||!Number.isSafeInteger(message.request))return;
      try{
        const ids=message.ids,action=message.action,scope=authorized;
        if(!['edit','recycle'].includes(action)||!Array.isArray(ids)||!ids.length||ids.length>100||
           new Set(ids).size!==ids.length||scope?.route!=='assets'||
           ids.some(id=>typeof id!=='string'||!scope.rows.has(id)))throw Error('请从当前资产库重新勾选图片。');
        const state=await readState();
        if(route()!=='assets')throw Error('已离开资产库。');
        const assets=new Map(state.assets.filter(row=>!row.deletedAt&&!isClassifiedAsset(row)).map(row=>[row.id,row]));
        if(ids.some(id=>!assets.has(id)))throw Error('部分图片已不可用，请重新勾选。');
        if(action==='recycle')await rpc('asset.recycleMany',{ids});
        else{
          const creations=new Map(state.creations.map(row=>[row.id,row]));
          if(ids.some(id=>creations.get(assets.get(id).creationId)?.assetId!==id))
            throw Error('批量修改需要选择有创作记录的作品。');
          openTool('asset-batch-edit',{ids});
        }
        tell(reply);
      }catch(error){tell({...reply,error:error instanceof Error?error.message:'批量操作失败。'});}
      return;
    }
    if(message?.type==='yingzuo:asset-quick-apply'){
      const address=route(),frameDocument=frame.contentDocument,scope=authorized;
      if(!['assets','references'].includes(address)||!Number.isSafeInteger(message.request))return;
      const response={type:'yingzuo:asset-quick-apply-result',request:message.request};
      try{
        const ids=message.ids;
        if(editorPending)throw Error('请先保存当前提示词，再应用参考图。');
        if(scope?.route!==address||!Array.isArray(ids)||!ids.length||ids.length>99||new Set(ids).size!==ids.length||
           ids.some(id=>{
             const row=scope.rows.get(id);
             return typeof id!=='string'||!row||row.deleted||row.restricted&&!row.classifiedReferenceCollection;
           }))throw Error('请选择可加入工作台的图片。');
        const {count,destinations}=await rpc('asset.quickApply',{ids});
        if(frame.contentDocument===frameDocument)tell({...response,text:(count?'已加入 ':'已在 ')+destinations.join('、')});
      }catch(error){
        if(frame.contentDocument===frameDocument)tell({...response,error:error instanceof Error?error.message:'参考图暂未应用。'});
      }
      return;
    }
    if(message?.type==='yingzuo:asset-favorite'){
      const reply={type:'yingzuo:asset-favorite-result',request:message.request};
      if(route()!=='assets'||typeof message.id!=='string'||typeof message.favorite!=='boolean'||
         !Number.isSafeInteger(message.request))return;
      try{
        const scope=authorized;
        if(scope?.route!=='assets'||!scope.rows.has(message.id))throw Error('请等资产列表更新后重试。');
        const state=await readState();
        if(route()!=='assets'||authorized!==scope||!state.assets.some(row=>row.id===message.id&&!row.deletedAt))
          throw Error('这张图片已不可用，请刷新后重试。');
        await rpc('asset.update',{ids:[message.id],patch:{favorite:message.favorite}});
        tell(reply);
      }catch(error){tell({...reply,error:error instanceof Error?error.message:'收藏未保存，请重试。'});}
      return;
    }
    if(message?.type==='yingzuo:work-preview'){
      const address=route();
      if((!['assets','references'].includes(address)&&!workbenchPages.has(address))||authorized?.route!==address||typeof message.id!=='string')return;
      const row=authorized.rows.get(message.id);
      if(!row)return;
      const opener=frame.contentDocument?.activeElement;
      const detail={id:row.id,alt:row.name,opener:opener?.dataset.yzPreviewId===row.id?opener:undefined};
      if(previewReady)showWorkPreview(detail);
      else{pendingPreview=detail;ensureToolLayer();}
      return;
    }
    if(message?.type==='yingzuo:work-inspector'){
      const address=route();
      if(!['assets','references'].includes(address)||authorized?.route!==address||!authorized.rows.has(message.id))return;
      const target=frame.contentDocument?.querySelector('#yz-live-catalogue [data-yz-work-inspector]');
      if(!target?.isConnected||target.dataset.yzWorkInspector!==message.id)return;
      ensureToolLayer().dataset.workInspector=message.id;
      window.dispatchEvent(new CustomEvent('yingzuo:work-inspector',{detail:{target,id:message.id}}));
      return;
    }
    if(message?.type==='yingzuo:inline-requirements'){
      const address=route();
      const target=['workbench','editor'].includes(address)&&frame.contentDocument?.querySelector('.yz-live-prompt [data-yz-inline-requirements]');
      if(target?.isConnected)ensureToolLayer();
      window.dispatchEvent(new CustomEvent('yingzuo:inline-requirements',{detail:target?.isConnected?target:undefined}));
      return;
    }
    if(message?.type==='yingzuo:inline-director'&&workbenchPages.has(route())){
      const target=frame.contentDocument?.querySelector('[data-zone=director] > .yz-live-director');
      if(target?.isConnected){
        ensureToolLayer();
        window.dispatchEvent(new CustomEvent('yingzuo:inline-director',{detail:target}));
      }
      return;
    }
    if(message?.type==='yingzuo:reference-save'){
      const view=authorized,address=route(),frameDocument=frame.contentDocument;
      if(!workbenchPages.has(address)||!Number.isSafeInteger(message.request))return;
      const response={type:'yingzuo:reference-save-result',request:message.request,route:address};
      try{
        const row=view?.rows.get(message.id);
        if(view?.route!==address||view.reference?.token!==message.token||!row||!row.temporary&&!row.referenceCollections)
          throw Error('这张参考已变化，请重新选择');
        const text=await rpc('asset.saveDirectorReference',{id:message.id,target:message.target});
        if(frame.contentDocument===frameDocument)tell({...response,text});
      }catch(error){
        if(frame.contentDocument===frameDocument)tell({...response,error:error.message});
      }
      return;
    }
    if(message?.type==='yingzuo:reference-mask'||message?.type==='yingzuo:reference-remove'){
      const view=authorized,address=route(),frameDocument=frame.contentDocument;
      if(!workbenchPages.has(address)||!Number.isSafeInteger(message.request))return;
      const response={type:message.type+'-result',request:message.request,route:address};
      try{
        if(!view?.reference||view.route!==address||view.reference.token!==message.token){
          tell({...response,reconcile:true});return;
        }
        if(editorPending)throw Error('请先保存当前提示词，再更改参考参与');
        const state=await readState(),base=view.reference;
        if(frame.contentDocument!==frameDocument||route()!==address||editorPending)throw Error('当前参考范围已变化');
        if(!base.version||state.referenceDraftVersion!==base.version||base.character!==state.prefs.quick.characterId||
          draftSignature(base.draft)!==draftSignature(state.draft)||draftSignature(base.inputs)!==draftSignature(referenceInputs(state)))
          {invalidateDraftReads();tell({...response,reconcile:true});return;}
        const draft=message.type==='yingzuo:reference-remove'?removeWorkbenchReference(state,message.action):
          {...state.draft,inputs:{...referenceInputs(state),...referenceSelectionPatch(state,message.action)}};
        const saved=await rpc('draft.save',{...draft,expectedDraft:base.draft,
          expectedReferenceVersion:base.version,expectedCharacter:base.character});
        if(frame.contentDocument!==frameDocument||route()!==address)return;
        if(!saved.saved){invalidateDraftReads();tell({...response,reconcile:true});return;}
        invalidateDraftReads();
        if(message.type==='yingzuo:reference-mask'){
          const visible=authorized;
          if(!visible?.reference||visible.route!==address||![base.version,saved.referenceDraftVersion].includes(visible.reference.version)){
            tell({...response,reconcile:true});return;
          }
          const inputs=referenceInputs({draft:saved.draft,prefs:state.prefs});
          const token=visible.reference.version===saved.referenceDraftVersion?visible.reference.token:crypto.randomUUID();
          authorized={...visible,reference:{...base,token,version:saved.referenceDraftVersion,draft:saved.draft,inputs}};
          tell({...response,selection:{token,baseToken:message.token,identity:inputs.identity,source:inputs.source,
            white:inputs.white,sketch:inputs.sketch,decompose:inputs.decompose,depth:inputs.depth,
            other:(inputs.otherReferences??[]).map(({name,enabled})=>({name,enabled}))}});
        }else tell(response);
      }catch(error){
        if(frame.contentDocument===frameDocument)tell({...response,error:error.message});
      }
      return;
    }
    if(message?.type==='yingzuo:mode-select'){
      const address=route(),frameDocument=frame.contentDocument;
      if(!workbenchPages.has(address)||!['variants','series'].includes(message.mode)||!Number.isSafeInteger(message.request))return;
      const response={type:'yingzuo:mode-result',mode:message.mode,request:message.request};
      try{
        if(editorPending)throw Error('请先保存提示词，再切换创作模式');
        const state=await readState();
        if(frame.contentDocument!==frameDocument||route()!==address||editorPending)throw Error('当前工作台已变化');
        if(message.mode==='series'&&!state.draft.storyboard){tell({...response,needsPlan:true});return;}
        if(!state.referenceDraftVersion)throw Error('暂时读不到草稿版本');
        if(state.draft.batch!==message.mode){
          const saved=await rpc('draft.save',{...state.draft,batch:message.mode,expectedDraft:state.draft,
            expectedReferenceVersion:state.referenceDraftVersion});
          if(!saved.saved)throw Error('草稿已变化，请重新切换');
        }
        if(frame.contentDocument===frameDocument)tell(response);
      }catch(error){if(frame.contentDocument===frameDocument)tell({...response,error:error.message});}
      return;
    }
    if(message?.type==='yingzuo:editor-pending'){
      retainEditorDocument();
      if(typeof message.pending!=='boolean'||message.pending&&!promptEditorRoutes.has(route()))return;
      editorPending=message.pending;
      if(editorPending)document.documentElement.dataset.yzEditorPending='true';
      else delete document.documentElement.dataset.yzEditorPending;
      return;
    }
    if(message?.type==='yingzuo:editor-read'||message?.type==='yingzuo:editor-action'){
      retainEditorDocument();
      const address=route(),frameDocument=frame.contentDocument;
      if(!promptEditorRoutes.has(address)||address!==message.route||!Number.isSafeInteger(message.request))return;
      const reading=message.type==='yingzuo:editor-read';
      const response={type:reading?'yingzuo:editor-view':'yingzuo:editor-result',request:message.request,route:address};
      const sameDocument=()=>frame.contentDocument===frameDocument;
      const current=()=>sameDocument()&&route()===address;
      const undoAvailable=(draft)=>compactionUndo&&compactionUndo.after===draft.prompt&&compactionUndo.before.sourceId===draft.sourceId;
      const snapshot=(state)=>{
        const token=crypto.randomUUID();
        editorSnapshots.set(token,{document:frameDocument,draft:state.draft,prefs:state.prefs,referenceDraftVersion:state.referenceDraftVersion});
        if(editorSnapshots.size>12)editorSnapshots.delete(editorSnapshots.keys().next().value);
        return {...projectPromptEditor(state,address),token,canUndoCompaction:!!undoAvailable(state.draft)};
      };
      try{
        const state=await readState();
        if(!current()){
          if(!reading&&sameDocument())tell({...response,error:'页面已切换，未提交草稿修改'});
          return;
        }
        if(reading){tell({...response,view:snapshot(state)});return;}
        const base=editorSnapshots.get(message.token);
        if(!base||base.document!==frameDocument)throw Error('草稿核对已过期，请重新载入');
        if(message.action?.op==='reverse'||message.action?.op==='recipe'){
          const view=projectPromptEditor(state,address);
          if(view.scoped||base.referenceDraftVersion!==state.referenceDraftVersion||
           draftSignature(base.draft)!==draftSignature(state.draft))throw Error('草稿已变化，请重新核对');
          if(message.action.op==='reverse'){
            if(!view.reverse||view.reverse.id!==message.action.id||view.reverse.updatedAt!==message.action.updatedAt)
              throw Error('反推结果已变化，请重新核对');
            openTool('editor-reverse',{id:view.reverse.id,version:view.reverse.updatedAt});
          }else{
            if(!view.text.trim())throw Error('草稿正文为空');
            openTool('editor-recipe');
          }
          tell(response);
          return;
        }
        let next,notice;
        const compaction=message.action?.op==='compact';
        const undo=message.action?.op==='compact-undo';
        if(compaction||undo){
          const view=projectPromptEditor(state,address);
          if(editorPending||view.scoped||!view.text.trim())throw Error('请先保存可精简的创作正文');
          preparePromptEditorSave(base,state,address,{op:'replace',text:view.text});
          if(compaction){
            const request=promptEditorBudgetRequest(state);
            const stamp=state=>draftSignature([state.draft,state.prefs,state.referenceDraftVersion,
              state.cards.filter(card=>card.id===request.characterId||request.inputs.additionalCardIds?.includes(card.id)),
              state.templates.filter(recipe=>[request.inputs.generationRecipeId,request.inputs.bodyTemplateId].includes(recipe.id))]);
            const fingerprint=stamp(state);
            const result=await rpc('agent.compactPrompt',{text:view.text,request});
            stateRequest=undefined;
            const latest=await readState();
            if(!current()||editorPending||stamp(latest)!==fingerprint)
              throw Error('精简期间创作内容已变化，已保留当前正文');
            next=preparePromptEditorSave(base,latest,address,{op:'replace',text:result.prompt});
            const budgetNotice={fits:'已通过本地预算核对',over:'执行提示词仍超预算，需继续精简',
              unchecked:'请在执行预览中核对预算',inactive:'当前正文未参与生图'};
            notice=next?'导演已精简并回填 · '+result.previousCharacters+' → '+result.characters+' 字 · '+budgetNotice[result.budget]:
              '导演已核对，当前正文保持原样';
          }else{
            if(!undoAvailable(state.draft))throw Error('正文或样片已变化，无法直接撤销精简');
            const before=compactionUndo.before;
            next={...state.draft,prompt:before.prompt,promptEdited:before.promptEdited,promptSourceId:before.promptSourceId};
            notice='已恢复精简前的正文';
          }
        }else next=preparePromptEditorSave(base,state,address,message.action);
        if(!next){tell({...response,view:snapshot(state),notice});return;}
        const result=await rpc('draft.save',{...next,expectedDraft:base.draft,expectedReferenceVersion:base.referenceDraftVersion});
        if(!sameDocument())return;
        stateRequest=undefined;
        const stored=await readState();
        if(!sameDocument())return;
        if(!result.saved||draftSignature(result.draft)!==draftSignature(stored.draft)){
          tell({...response,view:snapshot(stored),error:'草稿已在其他窗口更新，本地输入已保留。'});
          return;
        }
        if(compaction)compactionUndo={before:base.draft,after:stored.draft.prompt};
        if(undo)compactionUndo=undefined;
        tell({...response,view:snapshot(stored),notice});
      }catch(error){
        if(sameDocument()&&(!reading||current()))tell({...response,error:error instanceof Error?error.message:'草稿暂不可用'});
      }
      return;
    }
    if(message?.type==='yingzuo:professional-directory'){
      const {route:requestedRoute,request}=message;
      if(!professionalPages.has(requestedRoute)||route()!==requestedRoute||!Number.isSafeInteger(request))return;
      const epoch=++professionalEpoch,document=frame.contentDocument;
      const current=()=>epoch===professionalEpoch&&document===frame.contentDocument&&route()===requestedRoute;
      const reply={type:'yingzuo:professional-directory-result',route:requestedRoute,request};
      try {
        const entries=await readProfessionalDirectory(readNavigationState);
        if(!current())return;
        authorizedProfessional={route:requestedRoute,document,owners:new Set(entries.map(entry=>entry.id))};
        tell({...reply,entries});
      } catch {
        if(current())tell({...reply,entries:[],error:true});
      }
      return;
    }
    if(message?.type==='yingzuo:open-tool'&&message.tool==='professional-owner'){
      const selection=authorizedProfessional;
      if(!selection||selection.document!==frame.contentDocument||selection.route!==route()||!selection.owners.has(message.owner))return;
      openTool('professional-owner',{id:message.owner});
      return;
    }
    if(message?.type==='yingzuo:catalogue'){
      if((!resourcePages.has(message.route)&&!workbenchPages.has(message.route))||route()!==message.route||!Number.isSafeInteger(message.request))return;
      const epoch=++catalogueEpoch;
      try {
        const view=await readNavigationState(message.route);
        if(epoch!==catalogueEpoch||route()!==message.route)return;
        if(workbenchPages.has(message.route)){
          const {workbench,reference}=view;
          const pictures=[
            ...workbench.references.flatMap(group=>group.images),...workbench.gallery,
            ...workbench.otherReferences.flatMap(group=>group.images),
            ...workbench.people.map(person=>person.primary).filter(Boolean),
          ];
          const token=authorized?.route===message.route&&authorized.reference?.version===reference.version?
            authorized.reference.token:crypto.randomUUID();
          authorized={route:message.route,rows:new Map(pictures.map(row=>[row.id,row])),assetIds:new Set(pictures.map(row=>row.id)),
            jobs:new Set(workbench.task.current?[workbench.task.current.id]:[]),people:new Map(workbench.people.map(person=>[person.id,person])),
            reference:{token,...reference}};
          tell({type:'yingzuo:catalogue-result',request:message.request,route:message.route,workbench:{...workbench,referenceToken:token}});
          return;
        }
        const {rows,collections}=view;
        const assetIds=new Set(message.route==='people'?rows.flatMap(row=>row.photos):rows.map(row=>row.id));
        authorized={route:message.route,rows:new Map(rows.map(row=>[row.id,row])),assetIds};
        tell({type:'yingzuo:catalogue-result',request:message.request,route:message.route,rows,
          ...(collections?{collections}:{})});
      } catch {
        if(epoch!==catalogueEpoch||route()!==message.route)return;
        tell({type:'yingzuo:catalogue-result',request:message.request,route:message.route,error:'正式资料暂不可读，刷新后重试。'});
      }
      return;
    }
    if(message?.type==='yingzuo:catalogue-image'){
      const snapshot=authorized,authority=imageAuthorityEpoch;
      if(!snapshot||snapshot.route!==message.route||route()!==message.route||typeof message.id!=='string'||!Number.isSafeInteger(message.request))return;
      let url;
      try {
        if(message.cover&&(snapshot.route==='library'||snapshot.route==='recipes')){
          const row=snapshot.rows.get(message.id);
          if(row&&(row.kind==='generation'||row.kind==='body')&&row.version===message.version){
            const result=await rpc('assetWorkbench.request',{request:{op:'cover.read',target:{id:row.id,kind:row.kind,version:row.version}}});
            url=result.url;
          }
        }else if(snapshot.route!=='library'&&snapshot.route!=='recipes'&&snapshot.assetIds.has(message.id)){
          const result=await rpc('asset.get',{id:message.id,thumbnail:message.full!==true});
          url=result.url;
        }
      } catch {}
      const stillAllowed=authorized===snapshot||(!message.cover&&authority===imageAuthorityEpoch&&
        authorized?.route===message.route&&authorized.assetIds.has(message.id));
      if(stillAllowed&&route()===message.route)tell({type:'yingzuo:catalogue-image-result',request:message.request,url});
      return;
    }
    if(message?.type==='yingzuo:open-tool'&&['editor-requirements','editor-budget','editor-configuration','editor-fixed-prompt'].includes(message.tool)&&promptEditorRoutes.has(route())){
      openTool(message.tool);
      return;
    }
    if(message?.type==='yingzuo:open-tool'&&message.tool==='job-detail'){
      if(authorized?.route===route()&&authorized.jobs?.has(message.id))openTool('job-detail',{id:message.id});
      return;
    }
    if (message?.type === 'yingzuo:open-tool' && knownTools.has(message.tool)) {
      if(message.tool==='generate'){
        if(!workbenchPages.has(route()))return;
        if(editorPending){tell({type:'yingzuo:editor-blocked'});return;}
        const layer=ensureToolLayer();
        if(layer.dataset.directGenerate)return;
        layer.dataset.directGenerate=route()==='series'||frame.contentWindow?.location.hash.includes('mode=series')?'series':'variants';
        tell({type:'yingzuo:direct-generate-state',pending:true});
        window.dispatchEvent(new Event('yingzuo:direct-generate'));
        return;
      }
      if(message.tool==='quick-recipes'&&!workbenchPages.has(route()))return;
      let selected;
      if(message.tool==='reference-other'){
        if(!workbenchPages.has(route()))return;
        if(message.group!==undefined){try{selected={group:otherReferenceName(message.group)};}catch{return;}}
        openTool(message.tool,selected);return;
      }
      if(message.id!==undefined){
        if(authorized?.route!==route()||typeof message.id!=='string')return;
        const expected=message.tool==='characters'&&workbenchPages.has(route())?'characters':
          ({people:'characters',library:'recipes',recipes:'recipes',assets:'assets',references:'assets',workbench:'assets',series:'assets'})[route()];
        selected=message.tool==='characters'&&workbenchPages.has(route())?authorized.people?.get(message.id):authorized.rows.get(message.id);
        if(!selected||message.tool!==expected||((expected==='recipes')&&message.version!==selected.version))return;
      }
      openTool(message.tool,selected);
      return;
    }
    if (message?.type !== 'yingzuo:request-ui-status') return;
    let data;
    const documentAtRequest=frame.contentDocument;
    const epoch=stateEpoch;
    try {
      data=await readNavigationState('status');
    } catch {}
    if(documentAtRequest===frame.contentDocument&&epoch===stateEpoch)tell({type:'yingzuo:ui-status',data});
  });
} else if (extensionPage && params.get('ui') === 'connected' && params.has('hostTool')) {
  const layer = document.createElement('div');
  layer.id = 'yz-live-layer';
  layer.dataset.tool = params.get('hostTool') || '';
  if (params.get('id')) layer.dataset.item = params.get('id');
  if (params.get('owner')) layer.dataset.owner = params.get('owner');
  if (params.get('group')) layer.dataset.group = params.get('group');
  if (params.get('batchMode')) layer.dataset.batchMode = params.get('batchMode');
  document.body.append(layer);
  if (window.parent !== window) {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    let shown = false;
    const notifyClosed = () => window.parent.postMessage({type: 'yingzuo:host-tool-closed'}, location.origin);
    window.addEventListener('yingzuo:close-loading-tool', notifyClosed);
    new MutationObserver(() => {
      const hasOpen =
        layer.dataset.relationsOpen === 'true' ||
        Boolean(layer.querySelector('dialog[open]:not(:has([data-live-tool-startup]))'));
      if (hasOpen) {
        shown = true;
      } else if (shown) {
        shown = false;
        notifyClosed();
      }
    }).observe(layer, {subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'data-relations-open']});
  }
  loadApp();
} else loadApp();

function loadApp() {
  const program = document.createElement('script');
  program.src = 'ui.js';
  document.head.append(program);
}
