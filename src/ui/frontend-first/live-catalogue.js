
const cataloguePages=new Set(['people','assets','recipes','references']);
const pageTitles={library:'专业库',people:'人物卡',assets:'我的资产',recipes:'配方管理',references:'参考素材'};
const kinds={generation:'生图配方',body:'身材配方',reverse:'反推方案',continue:'继续创作',source:'图片素材',result:'创作作品',portrait:'人物三视图'};
const tools={library:'recipes',recipes:'recipes',people:'characters',assets:'assets',references:'assets'};
const imageRoutes=new Set(['assets','references']);
const isPlanRoute=route=>route==='library'||route==='recipes';
const live=document.createElement('main');
live.id='yz-live-catalogue';
live.hidden=true;
document.body.append(live);
const librarySurface=document.createElement('main');
librarySurface.id='yz-library-surface';
librarySurface.className='global-studio-page';
librarySurface.hidden=true;
document.body.append(librarySurface);
let routeName,rows=[],request=0,latest=0,displayedCatalogue,query='',filter='',selected,selectedPlan,detailPhoto,list=false,page=0,error,kindChoices=[],collections=[];
const imageRequests=new Map();
const thumbnails=new Map();
const favoriteRequests=new Map();
const selectedAssets=new Set();
const quickReferences=new Set();
const savedCatalogueViews=new Map();
const worksAddress='#assets?kind=result';
let multiSelect=false,batchDownload,batchChange;
let quickApplyRequest,quickApplyMessage='';
let cardSize=180;
try{const saved=Number(localStorage.getItem('yingzuo.asset.card-size'));if(saved>=120&&saved<=320)cardSize=saved;}catch{}
let assetAddress='';
let collectionsOpen=true,closePoseware;
const interruptedGalleryImages=new Set();
const chunk=12;
const workBatch=24;
let workLimit=workBatch,workScroll=0,workObserver,workResize;
let homeSelection='';
let catalogueSignature='',mountedCatalogueRoute,routeLoading,imageView;
let catalogueNeedsImages=false,workbenchNeedsImages=false;
function placeMasonry(cards){
  const sizes=Array.from(cards,card=>[card,Math.ceil(card.getBoundingClientRect().height)+8]);
  for(const [card,height] of sizes)card.style.gridRowEnd='span '+height;
}
function watchMasonry(grid){
  placeMasonry(grid.children);
  let width=grid.clientWidth;
  const observer=new ResizeObserver(()=>{
    if(!grid.isConnected){observer.disconnect();return;}
    const nextWidth=grid.clientWidth;
    if(!nextWidth||width===nextWidth)return;
    width=nextWidth;placeMasonry(grid.children);
  });
  observer.observe(grid);return observer;
}
const currentRoute=()=>location.hash.slice(1).split('?')[0];
const send=data=>window.parent.postMessage(data,location.origin);
function element(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined)node.textContent=String(text);
  return node;
}
function button(label,click,{className='studio-control',pressed,disabled=false}={}){
  const out=element('button',className,label);
  out.type='button';out.disabled=disabled;
  if(pressed!==undefined)out.setAttribute('aria-pressed',String(pressed));
  out.addEventListener('click',click);
  return out;
}
function heartIcon(){
  const ns='http://www.w3.org/2000/svg';
  const icon=document.createElementNS(ns,'svg');
  icon.setAttribute('viewBox','1 1 22 22');
  icon.setAttribute('aria-hidden','true');
  const path=document.createElementNS(ns,'path');
  path.setAttribute('d','M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z');
  icon.append(path);
  return icon;
}
function tool(name,row){
  send({type:'yingzuo:open-tool',tool:name,...(row?{id:row.id,version:row.version}:{})});
}
function wireWorkPreview(control,getRow,onSingle,canPreview,selectOnFirstClick){
  let singleTimer;
  let selectedOnClick=false;
  const preview=()=>{
    clearTimeout(singleTimer);
    if(canPreview&&!canPreview())return;
    send({type:'yingzuo:work-preview',id:getRow().id});
  };
  control.addEventListener('dblclick',event=>{
    event.preventDefault();
    if(!selectedOnClick)preview();
    selectedOnClick=false;
  });
  control.setAttribute('aria-keyshortcuts','Shift+Enter');
  control.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.shiftKey){event.preventDefault();preview();}});
  if(onSingle)control.addEventListener('click',event=>{
    clearTimeout(singleTimer);
    if(event.detail===0)onSingle();
    else if(event.detail===1){
      selectedOnClick=selectOnFirstClick?.()??false;
      if(!selectedOnClick)singleTimer=setTimeout(()=>{if(control.isConnected)onSingle();},350);
    }
  });
}
function wireHomePhoto(control,getRow,scope,onSelect){
  const key=()=>JSON.stringify([routeName,scope,getRow().id]);
  function paint(){control.toggleAttribute('data-home-picked',homeSelection===key());}
  function select(){
    for(const node of document.querySelectorAll('[data-home-picked]'))node.removeAttribute('data-home-picked');
    homeSelection=key();paint();onSelect?.();
  }
  wireWorkPreview(control,getRow,()=>{if(homeSelection===key())tool('assets',getRow());else select();},()=>{
    if(homeSelection===key())return true;
    select();return false;
  },()=>{
    if(homeSelection===key())return false;
    select();return true;
  });
  paint();return paint;
}
function pane(name,className){
  const box=element('section','studio-pane '+className);
  box.setAttribute('aria-label',name);
  const head=element('header','studio-pane-head');head.append(element('h2',undefined,name));
  const body=element('div','studio-scroll live-catalogue-scroll');
  box.append(head,body);
  return {box,head,body};
}
function picture(row,{full=false,id=row.id,observer}={}){
  const tile=element('div','live-catalogue-image');
  if(row.restricted)tile.dataset.restrictedImage='';
  const placeholder=element('span',undefined,isPlanRoute(routeName)?'暂无封面':'暂无可用图片');
  tile.append(placeholder);
  const cover=isPlanRoute(routeName);
  if(!id||cover&&!(row.kind==='generation'||row.kind==='body'))return tile;
  if(observer){tile.dataset.workImage=id;observer.observe(tile);}
  else requestPicture(tile,id,{full,cover,version:row.version});
  return tile;
}
function requestPicture(tile,id,{full=false,cover=false,version}={}){
  const cacheKey=!full&&!cover&&!tile.hasAttribute('data-restricted-image')?id:undefined;
  const previous=cacheKey&&thumbnails.get(cacheKey);
  if(previous&&Date.now()<previous.until){showPicture(tile,previous.url);return;}
  const token=++request;
  imageRequests.set(token,{tile,id,full,cover,version,cacheKey,route:routeName,catalogue:displayedCatalogue});
  send({type:'yingzuo:catalogue-image',route:routeName,request:token,id,full,cover,version});
}
function resumePictureRequests(){
  // The host can drop replies when the catalogue authorization changes. Retry only unfinished images still on screen.
  for(const [token,pending] of imageRequests){
    if(pending.route!==routeName||pending.catalogue===displayedCatalogue)continue;
    imageRequests.delete(token);
    if(pending.tile.isConnected)requestPicture(pending.tile,pending.id,pending);
  }
}
function discardPictureRequests(routes){
  for(const [token,pending] of imageRequests)if(routes.has(pending.route))imageRequests.delete(token);
}
function showPicture(tile,url){
  const img=element('img');img.alt='';img.decoding='async';img.src=url;tile.replaceChildren(img);
}
function clearSelection(){selected=undefined;selectedPlan=undefined;detailPhoto=undefined;}
function resetWorkScroll(){workLimit=workBatch;workScroll=0;}
function changeFilter(value){
  filter=value;
  if(routeName==='assets'){
    const next=value==='kind:result'?worksAddress:'#assets';
    if(location.hash!==next)history.replaceState(history.state,'',next);
    assetAddress=next;
    selectedAssets.clear();
  }
  clearSelection();page=0;resetWorkScroll();render();
}
function samePlan(row,identity){
  return row.id===identity.id&&row.kind===identity.kind&&row.version===identity.version;
}
function matches(row){
  if(filter==='trash'){if(!row.deleted)return false;}
  else if(row.deleted)return false;
  if(filter==='favorites'&&!row.favorite)return false;
  if(filter.startsWith('kind:')&&row.kind!==filter.slice(5))return false;
  if(filter.startsWith('collection:')&&row.collection!==filter.slice(11)&&!row.referenceCollections?.includes(filter.slice(11)))return false;
  if(filter==='custom'&&!(row.createdAt>0))return false;
  const needle=query.trim().toLocaleLowerCase();
  const fields=[row.name,row.category,row.collection,...row.referenceCollections??[],...(row.tags??[])];
  if(isPlanRoute(routeName))fields.push(row.description);
  return fields.some(value=>String(value??'').toLocaleLowerCase().includes(needle));
}
function render(){
  closePoseware?.();closePoseware=undefined;
  imageView=undefined;
  interruptedGalleryImages.clear();
  const previousWork=live.querySelector('.yz-work-inspector');
  const detailScroll=previousWork?.parentElement?.scrollTop??0;
  const focusedWork=document.activeElement?.closest('[data-work-row]')?.dataset.workRow;
  const focusedFavorite=document.activeElement?.classList.contains('yz-card-heart');
  workObserver?.disconnect();workObserver=undefined;
  workResize?.disconnect();workResize=undefined;
  const previousCollections=live.querySelector('[data-local-collections]');
  if(previousCollections)collectionsOpen=previousCollections.open;
  live.replaceChildren();
  discardPictureRequests(cataloguePages);
  mountedCatalogueRoute=cataloguePages.has(routeName)?routeName:undefined;
  if(!mountedCatalogueRoute)return;
  const people=routeName==='people';
  const plans=isPlanRoute(routeName);
  const assetCatalogue=routeName==='assets';
  const poseware=window.YingzuoPoseware;
  const posewareLibrary=assetCatalogue&&poseware&&filter.startsWith('poseware:')?filter.slice(9):undefined;
  const imageCatalogue=imageRoutes.has(routeName);
  let all=rows.filter(matches);
  const pages=Math.max(1,Math.ceil(all.length/chunk));
  page=Math.min(page,pages-1);
  const visible=imageCatalogue?all.slice(0,workLimit):all.slice(page*chunk,(page+1)*chunk);
  const chosen=selectedPlan
    ? all.find(row=>samePlan(row,selectedPlan))
    : all.find(row=>row.id===selected)||visible[0];
  live.className='global-studio-page live-catalogue-page'+(people?' live-catalogue-people':'');
  const title=element('div','local-page-title'); const left=element('div');
  left.append(element('h1',undefined,pageTitles[routeName]));title.append(left);
  const actions=element('div','local-actions');
  actions.append(button(people?'管理人物卡':plans?'配方管理':'打开资产管理',()=>tool(tools[routeName])));
  if(routeName==='references')actions.append(button('管理当前草稿参考',()=>tool('references-current')));
  if(plans)actions.append(button('专业参数',()=>tool('libraries')));
  const multiButton=assetCatalogue?button(multiSelect?'退出多选':'多选',()=>{
    multiSelect=!multiSelect;
    if(!multiSelect)selectedAssets.clear();
    updateBatchSelection();
  },{pressed:multiSelect}):undefined;
  title.append(actions);live.append(title);
  if(error){const notice=element('p','studio-empty',error);notice.setAttribute('role','status');live.append(notice);return;}
  const tabs=element('nav','local-page-tabs live-catalogue-tabs');
  tabs.setAttribute('aria-label',people?'人物卡范围':plans?'配方范围':'资产范围');
  const selectors=plans?[['','全部方案'],['kind:generation','生图配方'],['kind:body','身材配方'],['custom','自定义']]:
    people?[['','全部人物卡'],['trash','回收站']]:[['','全部资产'],['favorites','我的收藏'],['trash','回收站']];
  for(const [id,label] of selectors)tabs.append(button(label,()=>changeFilter(id),{pressed:filter===id}));
  live.append(tabs);
  const grid=element('div','surface-grid '+(people?'people-layout':plans?'library-layout':'archive-layout'));
  const side=people?undefined:pane(plans?'方案分类':'资产分类','sidebar-pane');
  let sidebarSignature;
  function updateSidebar(){
    if(!side)return;
    const categories=[['','全部',rows.filter(row=>!row.deleted).length],...kindChoices];
    const groups=plans?[]:[...new Set([...collections,...rows.flatMap(row=>[row.collection,...row.referenceCollections??[]]).filter(Boolean)])];
    const signature=JSON.stringify([categories,groups]);
    if(signature===sidebarSignature)return;
    sidebarSignature=signature;
    const previousGroup=side.body.querySelector('[data-local-collections]');
    if(previousGroup)collectionsOpen=previousGroup.open;
    const options=element('div','choice-list');
    for(const [id,label,count] of categories)options.append(button(label+'　'+count,()=>changeFilter(id),{className:filter===id?'active':'',pressed:filter===id}));
    side.body.replaceChildren(options);
    if(groups.length){
      const group=element('details','studio-group');group.open=collectionsOpen;
      group.dataset.localCollections='';
      group.append(element('summary',undefined,'我的集合'));
      const choices=element('div','choice-list');
      for(const name of groups)choices.append(button(name,()=>changeFilter('collection:'+name),{className:filter==='collection:'+name?'active':'',pressed:filter==='collection:'+name}));
      group.append(choices);side.body.append(group);
    }
    if(assetCatalogue&&poseware)side.body.append(poseware.folder(posewareLibrary,id=>changeFilter('poseware:'+id),{element,button}));
  }
  if(side){
    updateSidebar();
    grid.append(side.box);
  }
  if(posewareLibrary){
    live.append(grid);
    closePoseware=poseware.show(posewareLibrary,grid,{element,button,pane,placeMasonry,watchMasonry,send});
    return;
  }
  const centre=pane(people?'人物卡列表':plans?'全部方案库':'资产浏览','results-pane');
  const size=assetCatalogue?element('input','yz-asset-card-size'):undefined;
  if(multiButton&&size){
    centre.head.classList.add('yz-asset-results-head');
    size.type='range';size.min='120';size.max='320';size.step='10';size.value=String(cardSize);size.disabled=list;
    size.setAttribute('aria-label','资产缩略图大小');size.title='调整资产缩略图大小';
    const controls=element('div','yz-asset-results-controls');controls.append(size,multiButton);centre.head.append(controls);
  }
  const toolbar=element('div','studio-toolbar');
  const search=element('input','studio-control');
  search.type='search';search.value=query;search.placeholder=people?'搜索人物卡':plans?'搜索方案':'搜索资产名称或标签';
  search.setAttribute('aria-label',search.placeholder);
  let searchFrame;
  search.addEventListener('input',()=>{
    const position=search.selectionStart;
    query=search.value;page=0;clearSelection();resetWorkScroll();
    if(imageCatalogue){
      cancelAnimationFrame(searchFrame);
      searchFrame=requestAnimationFrame(()=>{
        if(!search.isConnected)return;
        centre.body.scrollTop=0;imageView?.refresh(false);
      });
      return;
    }
    render();
    const next=live.querySelector('input[type=search]');next?.focus();
    if(position!==null)try{next?.setSelectionRange(position,position);}catch{}
  });
  toolbar.append(search);
  if(!people)toolbar.append(button(list?'网格':'列表',()=>{list=!list;resetWorkScroll();render();}));
  centre.box.insertBefore(toolbar,centre.body);
  const cards=element('div',people?'choice-list live-people-list':'media-grid '+(plans?'scheme-grid':imageCatalogue?'yz-works-grid':'archive-grid')+(list?' as-list':''));
  if(size){
    let resizeFrame;
    cards.style.setProperty('--yz-asset-card-size',cardSize+'px');
    size.addEventListener('input',()=>{
      cardSize=Number(size.value);cards.style.setProperty('--yz-asset-card-size',cardSize+'px');
      cancelAnimationFrame(resizeFrame);
      resizeFrame=requestAnimationFrame(()=>{if(cards.isConnected)placeMasonry(cards.children);});
    });
    size.addEventListener('change',()=>{try{localStorage.setItem('yingzuo.asset.card-size',String(cardSize));}catch{}});
  }
  const workPanel=imageCatalogue?pane('资产详情','inspector-pane'):undefined;
  const favoriteStatus=element('span','subtle');favoriteStatus.setAttribute('role','status');
  let workContent=imageCatalogue?(chosen&&previousWork?.dataset.yzWorkInspector===chosen.id?previousWork:element('div','yz-work-inspector')):undefined;
  const displayedCards=new Map();
  const tail=imageCatalogue?element('div','yz-gallery-tail'):undefined;
  tail?.setAttribute('aria-hidden','true');
  if(imageCatalogue){
    centre.body.tabIndex=0;
    centre.body.setAttribute('aria-label','连续浏览图片');
    centre.body.setAttribute('role','region');
    workPanel.body.classList.add('inspector-content');workPanel.body.append(workContent);
    workObserver=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(!entry.isIntersecting||!entry.target.isConnected)continue;
        workObserver?.unobserve(entry.target);
        if(entry.target===tail){
          workLimit+=workBatch;
          syncCards();
          continue;
        }
        requestPicture(entry.target,entry.target.dataset.workImage);
      }
    },{root:centre.body,rootMargin:'240px 0px'});
  }
  function selectWork(row){
    const previous=selected;
    selected=row.id;
    updateQuickApply();
    if(workContent.dataset.yzWorkInspector!==row.id||!workContent.isConnected||
       workContent.hasAttribute('data-work-sensitive')!==!!row.restricted){
      if(!workContent.isConnected||workContent.dataset.yzWorkInspector){
        workContent=element('div','yz-work-inspector');
        workPanel.body.replaceChildren(workContent);
      }
      workContent.replaceChildren();
      workContent.dataset.yzWorkInspector=row.id;
      workContent.toggleAttribute('data-work-sensitive',!!row.restricted);
      workPanel.body.scrollTop=0;
      send({type:'yingzuo:work-inspector',id:row.id});
    }
    if(previous!==selected){
      const oldCard=displayedCards.get(previous);
      const newCard=displayedCards.get(selected);
      if(oldCard)paintSelection(oldCard);
      if(newCard)paintSelection(newCard);
    }
  }
  function paintSelection({card,open,row}){
    const active=selected===row.id;
    card.classList.toggle('chosen',active);
    open.setAttribute('aria-pressed',String(active));
  }
  function paintHeart(record){
    const {row,heart}=record;
    heart.setAttribute('aria-pressed',String(row.favorite));
    heart.setAttribute('aria-label',(row.favorite?'取消收藏 ':'收藏 ')+row.name);
  }
  function patchCard(record,row){
    const previous=record.row;
    record.row=row;
    const tagsChanged=JSON.stringify(previous.tags)!==JSON.stringify(row.tags);
    if(previous.name!==row.name){
      record.open.setAttribute('aria-label',row.name);
      record.name.textContent=row.name;
    }
    if(previous.kind!==row.kind||tagsChanged)setCardTags(record.tags,row);
    if(previous.restricted!==row.restricted||previous.width!==row.width||previous.height!==row.height||previous.size!==row.size){
      workObserver?.unobserve(record.image);
      record.image.replaceWith(record.image=galleryImage(row));
    }
    if(record.heart&&(previous.name!==row.name||previous.favorite!==row.favorite))paintHeart(record);
    return previous.name!==row.name||previous.kind!==row.kind||previous.width!==row.width||
      previous.height!==row.height||tagsChanged;
  }
  function galleryImage(row){
    const image=picture(row,{observer:workObserver});
    image.style.setProperty('--work-ratio',String(row.width>0&&row.height>0?row.width/row.height:1));
    return image;
  }
  function setCardTags(tags,row){
    tags.replaceChildren(...[plans?(row.category||kinds[row.kind]):!people?kinds[row.kind]:null,
      plans?'v'+row.version:null,...(row.tags??[]).slice(0,3)].filter(Boolean).map(tag=>element('span',undefined,tag)));
  }
  function makeCard(row){
    const active=(imageCatalogue?selected??chosen?.id:chosen?.id)===row.id;
    const card=element('article',people?'live-people-row':'studio-card'+(active?' chosen':''));
    const record={row,card};
    const open=button('',()=>{
      if(imageCatalogue)return;
      clearSelection();
      if(plans)selectedPlan={id:row.id,kind:row.kind,version:row.version};
      else selected=row.id;
      render();
    },{
      className:people?'live-person-choice':'card-select',pressed:active});
    record.open=open;
    open.setAttribute('aria-label',row.name);
    if(imageCatalogue){
      card.dataset.workRow=row.id;
      open.dataset.yzPreviewId=row.id;
      open.title='单击选择 · 再点打开详情 · 双击放大';
      if(assetCatalogue){
        for(const type of ['click','dblclick'])open.addEventListener(type,event=>{
          if(!multiSelect)return;
          event.preventDefault();event.stopImmediatePropagation();
          if(type==='click'&&event.detail<=1&&!record.row.deleted&&!record.row.restricted)
            toggleBatchAsset(record.row.id);
        },true);
      }
      const pick=()=>{
        if(selected===record.row.id)return false;
        selectWork(record.row);return true;
      };
      wireWorkPreview(open,()=>record.row,()=>{
        if(!pick())tool('assets',record.row);
      },undefined,pick);
    }
    const label=element('span','card-info');record.name=element('strong',undefined,row.name);label.append(record.name);
    const tags=element('span','studio-tags');
    record.tags=tags;setCardTags(tags,row);label.append(tags);
    record.image=imageCatalogue?galleryImage(row):picture(row,{id:people?row.photos[0]:row.id});
    open.append(record.image,label);card.append(open);
    if(assetCatalogue&&!row.deleted){
      const heart=button('',()=>{
        if(heart.hasAttribute('aria-busy'))return;
        const token=++request;
        heart.setAttribute('aria-busy','true');
        favoriteRequests.set(token,{heart,favoriteStatus});
        send({type:'yingzuo:asset-favorite',id:record.row.id,favorite:!record.row.favorite,request:token});
      },{className:'yz-card-heart'});
      record.heart=heart;paintHeart(record);
      heart.append(heartIcon());card.append(heart);
    }
    if(imageCatalogue){
      record.addReference=button('＋',()=>{
        const id=record.row.id;
        if(!quickReferences.delete(id)){
          if(quickReferences.size>=99){quickApplyMessage='每次最多选择 99 张参考图。';updateQuickApply();return;}
          quickReferences.add(id);
        }
        quickApplyMessage='';
        updateQuickApply();
      },{className:'yz-card-quick-add'});
      card.append(record.addReference);
    }
    if(assetCatalogue){
      const check=document.createElement('input');
      check.type='checkbox';
      check.className='yz-card-check';
      check.addEventListener('change',()=>toggleBatchAsset(record.row.id));
      record.check=check;
      card.append(check);
      paintBatchCheck(record);
    }
    return record;
  }
  const empty=element('p','studio-empty','当前范围没有正式资料。');
  const total=element('span');
  function imageIsUsable(row){return row&&!row.deleted&&(!row.restricted||row.classifiedReferenceCollection);}
  function quickApplyIds(){
    const staged=rows.filter(row=>imageIsUsable(row)&&quickReferences.has(row.id)).map(row=>row.id);
    if(staged.length)return staged;
    const current=all.find(row=>row.id===selected);
    return imageIsUsable(current)?[current.id]:[];
  }
  function updateQuickApply(){
    if(!imageCatalogue)return;
    for(const {row,addReference} of displayedCards.values()){
      const included=quickReferences.has(row.id),usable=imageIsUsable(row);
      addReference.textContent=included?'✓':'＋';
      addReference.disabled=!usable||!!quickApplyRequest;
      addReference.setAttribute('aria-pressed',String(included));
      addReference.setAttribute('aria-label',(included?'移出快速应用 ':'加入快速应用 ')+row.name);
      addReference.title=usable?'加入快速应用':'受限素材请从来源任务核对权限';
    }
    const ids=quickApplyIds(),staged=ids.filter(id=>quickReferences.has(id)).length;
    quickApplyButton.disabled=!ids.length||!!quickApplyRequest;
    quickApplyButton.textContent=quickApplyRequest?'应用中…':'快速应用';
    quickApplyStatus.textContent=quickApplyMessage||(staged?'待应用 '+staged+' 张':'');
  }
  function paintBatchCheck({check,card,row}){
    if(!check)return;
    check.hidden=!multiSelect||row.deleted||row.restricted;
    check.checked=selectedAssets.has(row.id);
    check.setAttribute('aria-label','勾选 '+row.name);
    card.classList.toggle('batch-selected',multiSelect&&check.checked);
  }
  function toggleBatchAsset(id){
    if(!selectedAssets.delete(id)){
      if(selectedAssets.size>=100){batchStatus.textContent='每批最多选择 100 张。';updateBatchSelection();return;}
      selectedAssets.add(id);
    }
    batchStatus.textContent='';
    updateBatchSelection();
  }
  function updateBatchSelection(){
    if(!assetCatalogue)return;
    const available=new Set(rows.filter(row=>!row.deleted&&!row.restricted).map(row=>row.id));
    for(const id of selectedAssets)if(!available.has(id))selectedAssets.delete(id);
    for(const record of displayedCards.values())paintBatchCheck(record);
    multiButton.textContent=multiSelect?'退出多选':'多选';
    multiButton.setAttribute('aria-pressed',String(multiSelect));
    batchBar.hidden=!multiSelect;
    batchCount.textContent='已选 '+selectedAssets.size+' 张';
    const blocked=!selectedAssets.size||!!batchDownload||!!batchChange;
    batchButton.disabled=blocked;
    batchDelete.disabled=blocked;
    const canEdit=[...selectedAssets].every(id=>rows.some(row=>row.id===id&&row.editable));
    batchEdit.disabled=blocked||!canEdit;
    batchEdit.title=canEdit?'':'请选择可修改的创作作品';
    batchButton.textContent=batchDownload?'正在打包…':'批量下载';
  }
  function syncCards(){
    const next=all.slice(0,workLimit);
    const ids=new Set(next.map(row=>row.id));
    const focus=document.activeElement;
    const changed=[];
    for(const [id,record] of displayedCards){
      if(ids.has(id))continue;
      workObserver?.unobserve(record.image);
      record.card.remove();
      displayedCards.delete(id);
    }
    let cursor=cards.firstElementChild;
    for(const row of next){
      let record=displayedCards.get(row.id);
      if(!record){
        record=makeCard(row);
        displayedCards.set(row.id,record);
        changed.push(record.card);
      }else if(record.row!==row&&patchCard(record,row))changed.push(record.card);
      if(record.card!==cursor)cards.insertBefore(record.card,cursor);
      cursor=record.card.nextElementSibling;
    }
    updateBatchSelection();
    updateQuickApply();
    if(!list&&cards.isConnected&&changed.length)placeMasonry(changed);
    empty.hidden=next.length>0;
    const count='共 '+all.length+' 项';
    if(total.textContent!==count)total.textContent=count;
    if(workLimit<all.length)workObserver.observe(tail);
    else workObserver.unobserve(tail);
    if(focus?.isConnected&&document.activeElement!==focus&&cards.contains(focus))focus.focus({preventScroll:true});
  }
  if(!imageCatalogue){
    for(const row of visible)cards.append(makeCard(row).card);
    empty.hidden=visible.length>0;
    total.textContent='共 '+all.length+' 项';
  }
  centre.body.append(cards,empty);
  const foot=element('footer','studio-list-foot');foot.append(total,favoriteStatus);
  const quickApplyStatus=element('span','subtle');
  quickApplyStatus.setAttribute('role','status');
  const quickApplyButton=button('快速应用',()=>{
    const ids=quickApplyIds();
    if(!ids.length||quickApplyRequest)return;
    const token=++request;
    quickApplyMessage='';quickApplyRequest={token,ids};
    updateQuickApply();
    send({type:'yingzuo:asset-quick-apply',request:token,ids});
  },{disabled:true,className:'yz-asset-quick-apply'});
  if(imageCatalogue){
    const controls=element('div','yz-asset-quick-controls');
    controls.append(quickApplyStatus,quickApplyButton);
    foot.append(controls);
  }
  const batchBar=element('div','yz-asset-batch');
  const batchCount=element('span');
  const batchStatus=element('span');batchStatus.setAttribute('role','status');
  const batchButton=button('批量下载',()=>{
    if(batchDownload||!selectedAssets.size)return;
    const token=++request;
    batchStatus.textContent='';
    batchDownload={token};
    updateBatchSelection();
    send({type:'yingzuo:asset-batch-download',request:token,ids:[...selectedAssets]});
  },{disabled:true});
  function requestBatchChange(action){
    if(batchChange||batchDownload||!selectedAssets.size)return;
    const token=++request;
    batchChange={token,action,ids:[...selectedAssets]};
    batchStatus.textContent='';
    updateBatchSelection();
    send({type:'yingzuo:asset-batch-change',request:token,action,ids:batchChange.ids});
  }
  const batchDelete=button('批量删除',()=>requestBatchChange('recycle'),{disabled:true});
  const batchEdit=button('批量修改',()=>requestBatchChange('edit'),{disabled:true});
  if(assetCatalogue){
    batchBar.append(batchCount,batchStatus,batchButton,batchEdit,batchDelete);
    batchBar.hidden=!multiSelect;
    foot.append(batchBar);
  }
  if(!imageCatalogue&&pages>1){
    const pager=element('div','studio-pager');
    pager.append(button('上一页',()=>{page--;clearSelection();render();},{disabled:page===0}),
      element('span',undefined,(page+1)+' / '+pages),
      button('下一页',()=>{page++;clearSelection();render();},{disabled:page+1===pages}));
    foot.append(pager);
  }
  if(imageCatalogue){
    centre.body.addEventListener('scroll',()=>{
      if(!live.hidden&&currentRoute()===mountedCatalogueRoute)workScroll=centre.body.scrollTop;
    },{passive:true});
    centre.body.append(tail);
  }
  centre.box.append(foot);grid.append(centre.box);

  if(imageCatalogue){
    grid.append(workPanel.box);live.append(grid);
    syncCards();
    if(!list)workResize=watchMasonry(cards);
    if(chosen){
      if(workContent===previousWork){
        workPanel.body.scrollTop=detailScroll;
        send({type:'yingzuo:work-inspector',id:chosen.id});
      }else selectWork(chosen);
    }
    else workContent.append(element('p','studio-empty','当前范围没有可查看的图片。'));
    imageView={
      route:routeName,
      updateQuickApply,
      finishBatch(message){
        batchStatus.textContent=message.error||message.success||'已开始下载原图 ZIP';
        updateBatchSelection();
      },
      refresh(renewRestricted){
        const focused=document.activeElement;
        const focusInRemovedCard=cards.contains(focused);
        all=rows.filter(matches);
        updateSidebar();
        syncCards();
        const next=all.find(row=>row.id===selected)??all[0];
        if(next)selectWork(next);
        else{
          selected=undefined;
          if(workContent.dataset.yzWorkInspector||!workContent.isConnected){
            workContent=element('div','yz-work-inspector');
            workPanel.body.replaceChildren(workContent);
          }
          if(!workContent.firstElementChild)workContent.append(element('p','studio-empty','当前范围没有可查看的图片。'));
        }
        for(const {row,image} of displayedCards.values()){
          if(interruptedGalleryImages.has(image)||(renewRestricted&&row.restricted&&!image.querySelector('img[src]')))
            workObserver.observe(image);
        }
        if(focusInRemovedCard&&!focused.isConnected){
          (displayedCards.get(next?.id)?.heart??centre.body).focus({preventScroll:true});
        }
      },
    };
    centre.body.scrollTop=workScroll;
    if(focusedWork)cards.querySelector('[data-work-row="'+CSS.escape(focusedWork)+'"] '+(focusedFavorite?'.yz-card-heart':'button'))?.focus({preventScroll:true});
    return;
  }

  if(people){
    const photo=pane('人物预览','inspector-pane');
    if(chosen){
      const photoId=detailPhoto?.personId===chosen.id&&chosen.photos.includes(detailPhoto.id)
        ?detailPhoto.id:chosen.photos[0];
      const preview=picture(chosen,{full:true,id:photoId});
      preview.style.setProperty('--work-ratio',chosen.photoRatios?.[photoId]??1);
      photo.body.append(preview);
      const strip=element('div','related-strip yz-people-photo-grid');
      for(const [index,id] of chosen.photos.entries()){
        const pick=button('',()=>{detailPhoto={personId:chosen.id,id};render();},{pressed:photoId===id});
        pick.setAttribute('aria-label','查看人物照片 '+(index+1));
        const image=picture(chosen,{id});
        image.style.setProperty('--work-ratio',chosen.photoRatios?.[id]??1);
        pick.append(image);strip.append(pick);
      }
      photo.body.append(strip);
    }
    grid.append(photo.box);
  }
  const detail=pane(people?'角色编辑':plans?'方案详情':'资产详情','inspector-pane');
  detail.body.classList.add('inspector-content');
  if(chosen){
    if(!people)detail.body.append(picture(chosen,{full:true}));
    detail.body.append(element('h3',undefined,chosen.name));
    const info=element('div','studio-group');
    info.append(element('p',undefined,people?'实际照片 '+chosen.photos.length+' 张 · 三视图 '+chosen.versionCount+' 版':
      plans?kinds[chosen.kind]+' · v'+chosen.version+(chosen.category?' · '+chosen.category:''):
        kinds[chosen.kind]+' · '+chosen.width+' × '+chosen.height+' · '+(chosen.size/1024/1024).toFixed(1)+' MB'));
    if(chosen.description)info.append(element('p',undefined,chosen.description));
    if(chosen.collection)info.append(element('p',undefined,'集合 · '+chosen.collection));
    if(chosen.tags?.length)info.append(element('p',undefined,'标签 · '+chosen.tags.join('、')));
    detail.body.append(info);
    const bar=element('footer','studio-actions');
    bar.append(button(people?'打开人物卡管理':plans?'查看与核对版本':'打开实际资产详情',()=>tool(tools[routeName],chosen),{className:'studio-primary grow'}));
    detail.box.append(bar);
  }else detail.body.append(element('p','studio-empty',selectedPlan
    ? '所选方案版本已变化或已移除，请重新选择。'
    : '选择一项正式资料查看详情。'));
  grid.append(detail.box);
  if(people){
    const identity=pane('生成保留与联动配置','inspector-pane');
    if(chosen){
      const status=chosen.activeForCreation===true?'此卡正在用于创作。':
        chosen.selected?'此卡已设为工作台人物。':'可在人物卡管理中确认所用版本和参考图片。';
      identity.body.append(element('p','studio-empty',status));
    }
    grid.append(identity.box);
  }
  live.append(grid);
  if(imageCatalogue){if(!list)workResize=watchMasonry(cards);centre.body.scrollTop=workScroll;}
  const peoplePhotos=live.querySelector('.yz-people-photo-grid');
  if(peoplePhotos)workResize=watchMasonry(peoplePhotos);
}

const mainWorkbenchRoutes=new Set(['workbench','series']);
let workbenchData,workbenchRoute,workbenchError,mainMount=0,chosenWork='',actualSize=false,galleryLimit=18,galleryScroll=0;
let referencesScrollTop=0;
function workbenchColumn(key,label){
  const parent=document.querySelector('#root [data-zone="'+key+'"]');
  if(!parent)return;
  let content=parent.querySelector(':scope > .yz-workbench-live-column');
  if(!content){content=element('div','yz-workbench-live-column');content.setAttribute('aria-label',label);parent.append(content);}
  content.replaceChildren();return content;
}
function photoButton(row,showName=true){
  const out=button('',()=>tool('assets',row),{className:'yz-workbench-photo'});
  out.setAttribute('aria-label','查看 '+row.name);out.append(picture(row));
  if(showName)out.append(element('span','yz-workbench-photo-name',row.name));
  return out;
}
function sectionFor(label,count){
  const out=element('section','yz-workbench-media-group');
  out.append(element('h2',undefined,label+(count!==undefined?'（'+count+'）':'')));return out;
}
const referenceTabs=[['all','全部'],['identity','人物卡'],['source','样片'],['processing','加工'],['other','其他']];
let referenceFilter='all',referenceOperation,referenceError='';
const closedReferences=new Set();
const closedOtherGroups=new Set();
const queuedReferenceMasks=new Map();
const maskId=(key,group)=>JSON.stringify([key,group]);
function pendingReferenceMask(key,group){
  return queuedReferenceMasks.get(maskId(key,group))?.checked??
    (referenceOperation?.key===key&&referenceOperation.group===group?referenceOperation.checked:undefined);
}
function referencesMask(key,checked,group){
  const refs=document.querySelector('#root .yz-live-reference');
  if(!workbenchData?.referenceToken){if(refs)updateReferenceControls(refs);return;}
  if(referenceOperation){
    if(referenceOperation.key)queuedReferenceMasks.set(maskId(key,group),{key,checked,group});
    if(refs)updateReferenceControls(refs);return;
  }
  referenceError='';
  referenceOperation={id:++request,key,checked,group};
  if(refs)updateReferenceControls(refs);
  send({type:'yingzuo:reference-mask',route:routeName,request:referenceOperation.id,token:workbenchData.referenceToken,action:{key,checked,...(group?{group}:{})}});
}
function removeReference(key,row,group){
  if(referenceOperation||!workbenchData?.referenceToken)return;
  referenceError='';
  referenceOperation={id:++request};
  send({type:'yingzuo:reference-remove',route:routeName,request:referenceOperation.id,token:workbenchData.referenceToken,
    action:{key,assetId:row.id,...(group?{group}:{})}});
}
function removableReference(row,selected,mini,scope,key,group){
  const cell=element('div','yz-reference-tile');
  const close=button('×',()=>removeReference(key,row,group),{className:'yz-slot-edit'});
  close.title='移除当前参考';
  close.setAttribute('aria-label','移除参考图 '+row.name);
  cell.append(realPhoto(row,selected,mini,scope,key,group),close);
  const library=group??({source:'样片参考',white:'白模参考',sketch:'线稿参考',decompose:'拆解参考',depth:'深度图参考'})[key];
  if(row.temporary||row.referenceCollections&&library&&!row.referenceCollections.includes(library)){
    const save=button('保存到资产库',()=>{
      if(referenceOperation||!workbenchData?.referenceToken)return;
      referenceOperation={id:++request};
      save.disabled=true;
      send({type:'yingzuo:reference-save',route:routeName,request:referenceOperation.id,token:workbenchData.referenceToken,
        id:row.id,target:{slot:key,...(group?{group}:{})}});
    },{className:'yz-reference-save'});
    cell.append(save);
  }
  return cell;
}
function referenceMask(key,group){
  const {people,references,otherReferences,identityEnabled}=workbenchData;
  if(key==='identity')return {enabled:identityEnabled,available:people.some(person=>person.count)};
  if(key==='processing'){
    const available=references.filter(item=>item.key!=='source'&&item.images.length);
    return {enabled:available.some(item=>item.enabled),available:!!available.length};
  }
  const item=key==='other'?otherReferences.find(entry=>entry.name===group):references.find(entry=>entry.key===key);
  return {enabled:!!item?.enabled,available:!!item?.images.length};
}
function updateReferenceControls(refs){
  if(!workbenchData)return;
  const status=refs.querySelector('.yz-reference-status');
  if(status){status.hidden=!referenceError;status.textContent=referenceError;}
  for(const node of refs.querySelectorAll('[data-reference-mask]')){
    const key=node.dataset.referenceMask,group=node.dataset.referenceName;
    const {enabled,available}=referenceMask(key,group);
    const checked=pendingReferenceMask(key,group)??enabled;
    if(node instanceof HTMLInputElement){
      node.checked=checked;
      node.disabled=!available&&!enabled;
      if(referenceOperation)node.setAttribute('aria-busy','true');
      else node.removeAttribute('aria-busy');
    }else node.classList.toggle('selected',checked&&available);
  }
}
function maskControl(key,label,checked,available,compact=false,group){
  const control=element('input',compact?'pick':undefined);
  control.type='checkbox';
  control.dataset.referenceMask=key;
  if(group!==undefined)control.dataset.referenceName=group;
  control.setAttribute('aria-label',label);
  control.checked=pendingReferenceMask(key,group)??!!checked;
  control.disabled=!available&&!checked;
  control.addEventListener('change',()=>referencesMask(key,control.checked,group));
  if(compact)return control;
  const wrap=element('label','ui-switch toggle');
  const slider=element('span','switch');slider.setAttribute('aria-hidden','true');
  wrap.append(element('span',undefined,'参与生图'),control,slider);
  return wrap;
}
function realPhoto(row,selected,mini,scope,mask,group){
  const out=button('',()=>{},{className:'photo'+(mini?' mini':'')+(selected?' selected':'')});
  out.setAttribute('aria-label','查看 '+row.name);
  out.title=row.name+' · 单击选中 · 再点查看详情 · 选中后双击放大';out.dataset.yzPreviewId=row.id;
  if(mask)out.dataset.referenceMask=mask;
  if(group!==undefined)out.dataset.referenceName=group;
  wireHomePhoto(out,()=>row,scope);
  out.style.setProperty('--work-ratio',String(row.width>0&&row.height>0?row.width/row.height:1));
  out.append(picture(row));return out;
}
function addPhoto(label,owner){
  const control=button('＋',()=>tool(owner),{className:'add-photo'});
  control.setAttribute('aria-label',label);control.title=label;
  return control;
}
function renderReferences(refs){
  refs.replaceChildren();refs.classList.add('yz-live-reference');
  const filter=element('nav','tabs ui-tabs panel-tabs');
  filter.setAttribute('aria-label','参考素材分类');
  for(const [key,label] of referenceTabs){
    const entry=button(label,()=>{
      referenceFilter=key;renderReferences(refs);
      refs.querySelector('[data-reference-tab="'+key+'"]')?.focus({preventScroll:true});
    },{className:referenceFilter===key?'current selected':'',pressed:referenceFilter===key});
    entry.dataset.referenceTab=key;filter.append(entry);
  }
  const scroll=element('div','scroll-pane references-scroll');
  refs.append(filter,scroll);
  scroll.addEventListener('scroll',()=>{
    if(scroll.isConnected&&(currentRoute()||'workbench')===workbenchRoute)referencesScrollTop=scroll.scrollTop;
  },{passive:true});
  if(!workbenchData){scroll.append(element('p','studio-empty',workbenchError||'正在读取实际参考…'));return;}
  const status=element('p','yz-reference-status',referenceError);
  status.hidden=!referenceError;status.setAttribute('role','status');scroll.append(status);
  const {people,references,otherReferences,identityEnabled}=workbenchData;
  const sample=references.find(group=>group.key==='source');
  const processing=references.filter(group=>['white','sketch','decompose','depth'].includes(group.key));
  const show=key=>referenceFilter==='all'||referenceFilter===key;
  function group(key,title,count,modifier='',control){
    if(!show(key))return;
    const box=element('section','reference-group '+modifier);
    const head=element('div','group-head');
    const open=!closedReferences.has(key);
    const toggle=button('',()=>{
      if(closedReferences.has(key))closedReferences.delete(key);else closedReferences.add(key);
      renderReferences(refs);refs.querySelector('[data-reference-group="'+key+'"]')?.focus({preventScroll:true});
    },{className:'group-toggle'});
    toggle.dataset.referenceGroup=key;
    toggle.setAttribute('aria-expanded',String(open));
    const glyph=element('span',undefined,open?'⌄':'›');glyph.setAttribute('aria-hidden','true');
    toggle.append(glyph,document.createTextNode(title+(count===undefined?'':'（'+count+'）')));
    head.append(toggle);if(control)head.append(control);
    const contents=element('div','yz-reference-group-body');
    contents.hidden=!open;box.append(head,contents);scroll.append(box);
    return open?contents:undefined;
  }
  const identityAvailable=people.some(person=>person.count);
  const identity=group('identity','人物卡',people.length,'',maskControl('identity','人物卡参与生图',identityEnabled,identityAvailable));
  if(identity){
    for(const person of people){
      const row=element('div','character-row');
      const pick=people.length===1?maskControl('identity','使用人物卡 '+person.name,identityEnabled&&person.count>0,person.count>0,true):element('span');
      const photo=person.primary?realPhoto(person.primary,identityEnabled&&person.count>0,false,person.id,person.count?'identity':undefined):addPhoto('管理人物卡','characters');
      const info=element('div');
      info.append(element('strong',undefined,person.name));
      const thumbnails=element('div','chips character-chips');
      for(const label of person.labels??[])thumbnails.append(element('span',undefined,label));
      if(person.count)thumbnails.append(element('span',undefined,person.count+' 张参考'));
      info.append(thumbnails);
      const more=button('⋮',()=>tool('characters',person),{className:'character-more'});
      more.setAttribute('aria-label','管理人物卡 '+person.name);
      row.append(pick,photo,info,more);identity.append(row);
    }
    identity.append(button(people.length?'选择 / 更换人物卡':'选择人物卡',()=>tool('characters')));
  }
  const sampleBody=group('source','样片参考',sample.images.length,'sample-group',maskControl('source','样片参考参与生图',sample.enabled,sample.images.length>0));
  if(sampleBody){
    const row=element('div','asset-row');
    const strip=element('div','asset-strip yz-real-strip yz-reference-masonry');
    row.append(maskControl('source','使用样片参考',sample.enabled,sample.images.length>0,true),strip);
    for(const image of sample.images)strip.append(removableReference(image,sample.enabled,false,'sample','source'));
    strip.append(addPhoto('添加样片','reference-source'));sampleBody.append(row);watchMasonry(strip);
  }
  const processCount=processing.reduce((total,item)=>total+item.images.length,0);
  const processOn=processing.some(item=>item.images.length&&item.enabled);
  const processed=group('processing','加工参考',processCount,'',maskControl('processing','加工参考参与生图',processOn,processCount>0));
  if(processed){
    const row=element('div','asset-row processing');
    const strip=element('div','asset-strip yz-reference-masonry');
    row.append(maskControl('processing','使用加工参考',processOn,processCount>0,true),strip);
    for(const item of processing){
      const cell=element('div');
      const image=item.images[0];
      cell.append(image?removableReference(image,item.enabled,false,item.key,item.key):addPhoto('添加'+item.label+'参考','reference-'+item.key));
      const label=element('label','yz-slot-label');
      if(item.images.length)label.append(maskControl(item.key,item.label+'参与生图',item.enabled,true,true));
      label.append(document.createTextNode(item.label+(item.images.length>1?'（'+item.images.length+'）':'')));
      cell.append(label);strip.append(cell);
    }
    processed.append(row);
  }
  const other=group('other','其他参考',undefined,'other-group');
  if(other){
    const groups=element('div','misc-groups');
    for(const entry of otherReferences){
      const details=element('details','misc-group');details.open=!closedOtherGroups.has(entry.name);
      details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(details.open)closedOtherGroups.delete(entry.name);else closedOtherGroups.add(entry.name);});
      const summary=element('summary','misc-row');
      summary.append(element('span',undefined,entry.name+'（'+entry.images.length+'）'));
      details.append(summary);
      const thumbs=element('div','misc-detail yz-reference-masonry');
      for(const item of entry.images)thumbs.append(removableReference(item,entry.enabled,true,entry.name,'other',entry.name));
      const actions=element('div','yz-other-reference-actions');
      const add=button('＋ 选图',()=>send({type:'yingzuo:open-tool',tool:'reference-other',group:entry.name}));
      add.setAttribute('aria-label','为'+entry.name+'选择参考图');
      actions.append(add,maskControl('other',entry.name+'参与生图',entry.enabled&&entry.images.length>0,entry.images.length>0,false,entry.name));
      details.append(thumbs,actions);groups.append(details);
      if(thumbs.childElementCount){
        if(details.open)requestAnimationFrame(()=>{if(thumbs.isConnected)watchMasonry(thumbs);});
        details.addEventListener('toggle',()=>{if(details.open&&thumbs.isConnected)placeMasonry(thumbs.children);});
      }
    }
    groups.append(button('＋ 添加参考分组',()=>tool('reference-other'),{className:'add-group'}));
    other.append(groups);
  }
  if(referenceFilter==='all'){
    const box=element('section','reference-group tool-group');
    const head=element('div','group-head');
    head.append(element('h2','group-toggle','专业工具'));
    const row=element('div','tools');
    const prototype=refs.parentElement.querySelector('.home-references-shell .tools')??refs.parentElement.querySelector(':scope > :not(.yz-live-reference) .tools')??
      Array.from(refs.parentElement.querySelectorAll('.tools')).find(node=>!refs.contains(node));
    for(const [index,[title,caption,key]] of [['分类反推','从图到提示词','category-reverse'],['色彩工作室','配色与氛围','color-studio'],['画面结构分析','构图与层次','structure']].entries()){
      const command=button('',()=>tool(key),{className:''});command.setAttribute('aria-label',title);
      const icon=prototype?.children[index]?.querySelector('svg');
      if(icon)command.append(icon.cloneNode(true));
      command.append(element('strong',undefined,title),element('span',undefined,caption));row.append(command);
    }
    box.append(head,row);scroll.append(box);
  }
}
function taskStatus(task){
  const status=sectionFor('任务状态');
  status.classList.add('yz-work-tasks');
  status.querySelector('h2').append(element('span',undefined,task.count?'进行中 '+task.count:'空闲'));
  if(task.current){
    const current=button(task.current.stage,()=>tool('job-detail',task.current));
    current.title='查看当前任务';status.append(current);
    const meter=element('div','yz-work-task-progress');
    const progress=element('progress');progress.max=100;progress.value=task.current.progress.value;
    progress.setAttribute('aria-label','当前任务进度');progress.setAttribute('aria-valuetext',task.current.progress.label);
    meter.append(progress,element('span',undefined,task.current.progress.label));status.append(meter);
  }
  status.append(button(task.attention?'任务中心 · 需处理 '+task.attention:'任务中心',()=>tool('queue')));
  return status;
}
function renderWorkRail(output,focusId){
  output.classList.add('yz-work-rail');
  output.replaceChildren();
  if(!workbenchData){
    output.append(element('p','studio-empty',workbenchError||'正在读取本机资料…'));
    return;
  }
  const {gallery,task}=workbenchData;
  output.append(taskStatus(task));
  const works=sectionFor(workbenchData.series?'系列作品':'最近创作');
  works.classList.add('yz-work-gallery');
  works.querySelector('h2').append(button('查看作品库',()=>{location.hash=worksAddress;}));
  const preview=gallery.find(row=>row.id===chosenWork)??gallery[0];
  if(preview){
    let shown=preview;
    const toolbar=element('div','yz-workbench-live-actions');
    const showSize=value=>{actualSize=value;large.dataset.size=value?'actual':'fit';for(const node of toolbar.querySelectorAll('[aria-pressed]'))node.setAttribute('aria-pressed',String(node===toolbar.children[Number(value)]));};
    toolbar.append(button('适应窗口',()=>showSize(false),{pressed:!actualSize}),
      button('实际尺寸',()=>showSize(true),{pressed:actualSize}),
      button('打开作品详情',()=>tool('assets',shown)));
    const large=element('div','yz-workbench-live-preview');large.dataset.size=actualSize?'actual':'fit';
    const largeImage=button('',()=>{},{className:'yz-workbench-main-image'});
    largeImage.setAttribute('aria-label','查看当前作品详情');
    largeImage.title='单击选中 · 再点查看详情 · 选中后双击放大';
    const paintLarge=wireHomePhoto(largeImage,()=>shown,'work');
    large.append(largeImage);
    const caption=element('p','yz-workbench-gallery-caption');
    const scroller=element('div','yz-workbench-gallery-scroll');scroller.tabIndex=0;
    scroller.setAttribute('role','region');scroller.setAttribute('aria-label','最近创作列表');
    const grid=element('div','yz-workbench-gallery-grid');
    function show(row){
      shown=row;
      largeImage.dataset.yzPreviewId=row.id;
      paintLarge();
      const image=picture(row,{full:true});image.style.setProperty('--yz-work-width',row.width+'px');largeImage.replaceChildren(image);large.scrollTop=0;
      caption.textContent=row.name+' · '+row.width+' × '+row.height;
      for(const thumb of grid.children)thumb.setAttribute('aria-pressed',String(thumb.dataset.assetId===row.id));
    }
    function appendThumbs(){
      const added=[];
      for(const row of gallery.slice(grid.childElementCount,galleryLimit)){
        const pick=button('',()=>{},{className:'yz-workbench-gallery-thumb',pressed:row.id===shown.id});
        wireHomePhoto(pick,()=>row,'work',()=>{chosenWork=row.id;if(shown.id!==row.id)show(row);else paintLarge();});
        pick.dataset.yzPreviewId=row.id;
        pick.dataset.assetId=row.id;pick.title=row.name;
        pick.setAttribute('aria-label','预览 '+row.name);
        pick.style.setProperty('--work-ratio',String(row.width>0&&row.height>0?row.width/row.height:1));
        pick.append(picture(row));grid.append(pick);added.push(pick);
      }
      if(grid.isConnected)placeMasonry(added);
    }
    show(shown);appendThumbs();
    scroller.append(large,caption,grid);
    scroller.addEventListener('scroll',()=>{
      if(!scroller.isConnected||(currentRoute()||'workbench')!==workbenchRoute)return;
      galleryScroll=scroller.scrollTop;
      if(galleryLimit<gallery.length&&scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<=scroller.clientHeight/2){
        galleryLimit+=18;appendThumbs();
      }
    },{passive:true});
    works.append(toolbar,scroller);
  }else works.append(element('p','studio-empty',workbenchData.series?'当前分镜还没有已保存的作品。':'还没有已保存的作品。'));
  output.append(works);
  const thumbnails=works.querySelector('.yz-workbench-gallery-grid');
  if(thumbnails)watchMasonry(thumbnails);
  const scroller=output.querySelector('.yz-workbench-gallery-scroll');
  if(scroller)scroller.scrollTop=galleryScroll;
  if(focusId)output.querySelector('[data-asset-id="'+CSS.escape(focusId)+'"]')?.focus({preventScroll:true});
}

function renderWorkbench(){
  if(!mainWorkbenchRoutes.has(routeName))return;
  discardPictureRequests(mainWorkbenchRoutes);
  const focusId=document.activeElement?.matches('.yz-workbench-gallery-thumb')?document.activeElement.dataset.assetId:undefined;
  const refs=workbenchColumn('references','当前草稿真实参考');
  const output=workbenchColumn('works','本机真实作品与任务');
  if(!refs||!output){if(++mainMount<45)requestAnimationFrame(renderWorkbench);return;}
  mainMount=0;
  renderReferences(refs);
  renderWorkRail(output,focusId);
}

function refresh(){
  const next=currentRoute()||'workbench';
  if(next==='works'&&window.parent!==window){location.replace(worksAddress);return;}
  if(next!==routeName){
    if(cataloguePages.has(routeName))savedCatalogueViews.set(routeName,{query,filter,selected,selectedPlan,detailPhoto,list,page,
      address:assetAddress,workLimit,workScroll});
    displayedCatalogue=undefined;
    referenceOperation=undefined;queuedReferenceMasks.clear();referenceError='';
    if(closePoseware){closePoseware();closePoseware=undefined;mountedCatalogueRoute=undefined;}
  }
  clearTimeout(routeLoading);
  if(next==='library'&&window.parent!==window){
    if(routeName!=='library'){
      routeName='library';
      live.hidden=true;
      librarySurface.hidden=false;
      send({type:'yingzuo:library-surface'});
    }
    document.body.removeAttribute('data-live-workbench');
    document.body.setAttribute('data-live-catalogue','library');
    return;
  }
  librarySurface.hidden=true;
  if(mainWorkbenchRoutes.has(next)&&window.parent!==window){
    live.hidden=true;document.body.removeAttribute('data-live-catalogue');
    document.body.setAttribute('data-live-workbench',next);
    if(next!==routeName){
      routeName=next;
      if(next!==workbenchRoute){
        workbenchRoute=next;workbenchData=undefined;workbenchError=undefined;chosenWork='';actualSize=false;galleryLimit=18;galleryScroll=0;referencesScrollTop=0;
        routeLoading=setTimeout(()=>{if(!workbenchData&&next===routeName)renderWorkbench();},180);
      }else{
        const scroll=document.querySelector('#root .references-scroll');
        if(scroll)scroll.scrollTop=referencesScrollTop;
        const gallery=document.querySelector('#root .yz-workbench-gallery-scroll');
        if(gallery)gallery.scrollTop=galleryScroll;
      }
    }
    latest=++request;send({type:'yingzuo:catalogue',route:routeName,request:latest});return;
  }
  document.body.removeAttribute('data-live-workbench');
  const valid=cataloguePages.has(next)&&window.parent!==window;
  if(!valid){routeName=undefined;live.hidden=true;document.body.removeAttribute('data-live-catalogue');return;}
  document.body.setAttribute('data-live-catalogue',next);
  live.hidden=false;
  if(next!==routeName){
    const warm=mountedCatalogueRoute===next&&(next!=='assets'||location.hash===assetAddress);
    if(warm){
      routeName=next;live.inert=false;
      const scroll=live.querySelector('[aria-label="连续浏览图片"]');
      if(scroll)scroll.scrollTop=workScroll;
      latest=++request;send({type:'yingzuo:catalogue',route:routeName,request:latest});return;
    }
    const remembered=savedCatalogueViews.get(next);
    const view=next==='assets'&&remembered?.address!==location.hash?undefined:remembered;
    routeName=next;rows=[];
    selectedAssets.clear();multiSelect=false;
    workObserver?.disconnect();workObserver=undefined;
    workResize?.disconnect();workResize=undefined;
    imageView=undefined;mountedCatalogueRoute=undefined;
    live.replaceChildren();discardPictureRequests(cataloguePages);
    interruptedGalleryImages.clear();
    query=view?.query??'';filter=view?.filter??(next==='assets'&&location.hash===worksAddress?'kind:result':'');
    if(next==='assets')assetAddress=location.hash;
    clearSelection();list=false;page=0;kindChoices=[];collections=[];resetWorkScroll();
    if(view){({selected,selectedPlan,detailPhoto,list,page,workLimit,workScroll}=view);}
    catalogueSignature='';live.inert=true;
    routeLoading=setTimeout(()=>{if(next===routeName){error='正在读取正式资料…';render();}},180);
  }else if(next==='assets'&&location.hash!==assetAddress){
    changeFilter(location.hash===worksAddress?'kind:result':'');
  }
  latest=++request;
  send({type:'yingzuo:catalogue',route:routeName,request:latest});
}

window.addEventListener('hashchange',refresh);
window.addEventListener('message',event=>{
  if(event.source!==window.parent||event.origin!==location.origin)return;
  const message=event.data;
  if(message?.type==='yingzuo:catalogue-revalidate'){refresh();return;}
  if(message?.type==='yingzuo:draft-changed'){if(mainWorkbenchRoutes.has(routeName))refresh();return;}
  if(message?.type==='yingzuo:job-stage'&&mainWorkbenchRoutes.has(routeName)){
    const current=workbenchData?.task.current;
    if(current&&message.update?.id===current.id&&message.update.updatedAt>=(current.updatedAt??0)){
      const {stage,updatedAt}=message.update;
      Object.assign(current,{stage,updatedAt,progress:message.progress});
      const tasks=document.querySelector('#root .yz-work-tasks');
      const action=tasks?.querySelector('button[title="查看当前任务"]');
      if(action&&action.textContent!==stage)action.textContent=stage;
      const meter=tasks?.querySelector('progress'),label=meter?.nextElementSibling;
      if(meter&&message.progress){meter.value=message.progress.value;meter.setAttribute('aria-valuetext',message.progress.label);if(label)label.textContent=message.progress.label;}
    }
    return;
  }
  if(message?.type==='yingzuo:asset-batch-download-result'&&batchDownload?.token===message.request){
    batchDownload=undefined;
    if(imageView?.route==='assets')imageView.finishBatch(message);
    return;
  }
  if(message?.type==='yingzuo:asset-quick-apply-result'&&quickApplyRequest?.token===message.request){
    if(!message.error)for(const id of quickApplyRequest.ids)quickReferences.delete(id);
    quickApplyRequest=undefined;
    quickApplyMessage=message.error||message.text||'参考图已应用';
    imageView?.updateQuickApply();
    return;
  }
  if(message?.type==='yingzuo:asset-batch-change-result'&&batchChange?.token===message.request){
    const done=batchChange;batchChange=undefined;
    if(!message.error&&done.action==='recycle')for(const id of done.ids)selectedAssets.delete(id);
    if(imageView?.route==='assets')imageView.finishBatch({...message,success:done.action==='recycle'?'已移到回收站':'已打开批量修改'});
    return;
  }
  if(message?.type==='yingzuo:asset-favorite-result'){
    const pending=favoriteRequests.get(message.request);
    favoriteRequests.delete(message.request);
    if(pending?.heart.isConnected){
      pending.heart.removeAttribute('aria-busy');
      pending.favoriteStatus.textContent=message.error||'';
    }
    return;
  }
  if(message?.type==='yingzuo:reference-save-result'&&message.request===referenceOperation?.id){
    referenceOperation=undefined;
    referenceError=message.error||message.text||'';
    const current=document.querySelector('#root [data-zone="references"] > .yz-live-reference');
    if(current){
      for(const save of current.querySelectorAll('.yz-reference-save'))save.disabled=false;
      updateReferenceControls(current);
    }
    refresh();return;
  }
  if(['yingzuo:reference-mask-result','yingzuo:reference-remove-result'].includes(message?.type)&&message.request===referenceOperation?.id){
    const current=document.querySelector('#root [data-zone="references"] > .yz-live-reference');
    if(message.error||message.reconcile){
      referenceOperation=undefined;queuedReferenceMasks.clear();
      referenceError=message.error||'';
      if(current)updateReferenceControls(current);
      refresh();return;
    }
    const selection=message.selection;
    if(selection&&workbenchData){
      if([selection.baseToken,selection.token].includes(workbenchData.referenceToken)){
        workbenchData.referenceToken=selection.token;
        workbenchData.identityEnabled=selection.identity;
        for(const reference of workbenchData.references)reference.enabled=!!selection[reference.key];
        for(const group of workbenchData.otherReferences){
          const row=selection.other.find(item=>item.name===group.name);
          if(row)group.enabled=row.enabled;
        }
      }
      referenceOperation=undefined;
      for(const [id,action] of queuedReferenceMasks){
        queuedReferenceMasks.delete(id);
        if(referenceMask(action.key,action.group).enabled===action.checked)continue;
        referencesMask(action.key,action.checked,action.group);break;
      }
      if(current)updateReferenceControls(current);
      return;
    }
    referenceOperation.acknowledged=true;
    refresh();return;
  }
  if(message?.type==='yingzuo:catalogue-changed'){
    thumbnails.clear();
    // A host change revokes the previous catalogue image lease before the refreshed rows arrive.
    const images=document.querySelectorAll('[data-restricted-image] img[src]');
    const sensitive=live.querySelector('[data-work-sensitive]');
    if(sensitive)catalogueNeedsImages=true;
    sensitive?.remove();
    for(const image of images){
      if(live.contains(image))catalogueNeedsImages=true;else workbenchNeedsImages=true;
      image.parentElement?.replaceChildren(element('span',undefined,'加载图片…'));
    }
    for(const [token,pending] of imageRequests){
      if(imageView&&pending.tile.hasAttribute('data-work-image')){
        interruptedGalleryImages.add(pending.tile);
        imageRequests.delete(token);
      }else if(pending.tile.hasAttribute('data-restricted-image')){
        imageRequests.delete(token);
        if(cataloguePages.has(pending.route))catalogueNeedsImages=true;else workbenchNeedsImages=true;
      }
    }
    refresh();return;
  }

  if(message?.type==='yingzuo:catalogue-result'&&message.route===routeName&&message.request===latest&&mainWorkbenchRoutes.has(routeName)){
    clearTimeout(routeLoading);
    displayedCatalogue=message.request;
    const previous=workbenchData;
    workbenchError=message.error;workbenchData=message.workbench;
    if(referenceOperation?.acknowledged)referenceOperation=undefined;
    const refs=document.querySelector('#root .yz-live-reference');
    const output=document.querySelector('#root .yz-work-rail');
    if(previous&&workbenchData&&refs&&output){
      const media=state=>[state.people,state.references.map(({key,images})=>[key,images]),
        state.otherReferences.map(({name,images})=>[name,images])];
      if(workbenchNeedsImages||JSON.stringify(media(previous))!==JSON.stringify(media(workbenchData))){
        const scroll=refs.querySelector('.references-scroll')?.scrollTop??0;
        renderReferences(refs);
        refs.querySelector('.references-scroll').scrollTop=scroll;
      }else updateReferenceControls(refs);
      if(workbenchNeedsImages||previous.series!==workbenchData.series||JSON.stringify(previous.gallery)!==JSON.stringify(workbenchData.gallery)){
        renderWorkRail(output);
      }else if(JSON.stringify(previous.task)!==JSON.stringify(workbenchData.task)){
        output.querySelector('.yz-work-tasks')?.replaceWith(taskStatus(workbenchData.task));
      }
    }else renderWorkbench();
    resumePictureRequests();
    workbenchNeedsImages=false;return;
  }

  if(message?.type==='yingzuo:catalogue-result'&&message.route===routeName&&message.request===latest){
    clearTimeout(routeLoading);live.inert=false;
    displayedCatalogue=message.request;
    error=message.error;
    collections=message.collections??[];
    rows=(message.rows??[]).sort((a,b)=>(b.updatedAt??b.createdAt??0)-(a.updatedAt??a.createdAt??0));
    const signature=JSON.stringify([routeName,error,collections,rows]);
    if(catalogueSignature===signature&&!catalogueNeedsImages&&!interruptedGalleryImages.size){
      resumePictureRequests();return;
    }
    catalogueSignature=signature;
    const renewRestricted=catalogueNeedsImages;
    catalogueNeedsImages=false;
    kindChoices=[...new Set(rows.map(row=>row.kind).filter(Boolean))].map(kind=>[
      'kind:'+kind,kinds[kind]??kind,rows.filter(row=>!row.deleted&&row.kind===kind).length]);
    // Catalogue saves reconcile records by asset ID. The shell and existing media keep their DOM nodes.
    if(!error&&imageView?.route===routeName)imageView.refresh(renewRestricted);
    else render();
    interruptedGalleryImages.clear();
    resumePictureRequests();
  }
  if(message?.type==='yingzuo:catalogue-image-result'){
    const pending=imageRequests.get(message.request);
    if(!pending||pending.route!==routeName)return;
    imageRequests.delete(message.request);
    if(pending.tile.isConnected&&pending.catalogue===displayedCatalogue&&typeof message.url==='string'&&/^(data:image\/|blob:)/.test(message.url)){
      if(pending.cacheKey&&message.url.startsWith('data:image/')&&message.url.length<128000){
        if(thumbnails.size>=120)thumbnails.delete(thumbnails.keys().next().value);
        thumbnails.set(pending.cacheKey,{url:message.url,until:Date.now()+15000});
      }
      showPicture(pending.tile,message.url);
    }
  }
});
refresh();

