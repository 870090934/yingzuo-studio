
'use strict';
(() => {
  const groups=[
    ['姿态',[['pose','姿势'],['depth','深度姿势']]],
    ['服饰',[['costume','服装'],['anime','动画服装'],['dyn','历代服饰']]],
    ['人物造型',[['portrait','人像'],['expr','表情'],['hair','发型']]],
    ['环境与物件',[['scene','场景'],['light','光影'],['prop','道具'],['furn','家具']]],
  ];
  const libraries=new Map(groups.flatMap(([,entries])=>entries));
  const imageOrigins=new Set(['https://posewear.pages.dev','https://pwimg.0vo.pro','https://charadb-2fi.pages.dev']);
  const data=new Map();
  const stateByLibrary=new Map();
  const pageSize=36;
  let folderOpen=false;

  function folder(selected,choose,{element,button}){
    const tree=element('details','studio-group yz-poseware-folder');
    tree.open=folderOpen||libraries.has(selected);
    tree.addEventListener('toggle',()=>{folderOpen=tree.open;});
    tree.append(element('summary',undefined,'POSEWARE'));
    for(const [title,entries] of groups){
      const group=element('div','yz-poseware-group');
      group.setAttribute('role','group');group.setAttribute('aria-label',title);
      group.append(element('h3',undefined,title));
      const choices=element('div','choice-list');
      for(const [id,name] of entries)choices.append(button(name,()=>choose(id),{
        pressed:id===selected,className:id===selected?'active':'',
      }));
      group.append(choices);tree.append(group);
    }
    return tree;
  }

  function load(id){
    if(!data.has(id)){
      const pending=fetch(new URL('poseware-catalogue/'+id+'.json',location.href)).then(async result=>{
        if(!result.ok)throw Error('目录文件暂时不可读。');
        return result.json();
      });
      data.set(id,pending);
      pending.catch(()=>{if(data.get(id)===pending)data.delete(id);});
    }
    return data.get(id);
  }

  function imageAddress(input){
    try{
      const url=new URL(input);
      return imageOrigins.has(url.origin)&&!url.username&&!url.password?url.href:undefined;
    }catch{return undefined;}
  }

  function show(id,grid,{element,button,pane,placeMasonry,watchMasonry,send}){
    const name=libraries.get(id);
    if(!name)return;
    let state=stateByLibrary.get(id);
    if(!state){
      state={query:'',facets:new Map(),expandedFacets:new Set(),selected:undefined,views:new Map(),includeRestricted:false,limit:pageSize,scroll:0};
      stateByLibrary.set(id,state);
    }
    const results=pane('POSEWARE · '+name,'results-pane yz-poseware-results');
    const detail=pane('参考详情','inspector-pane yz-poseware-detail');
    detail.body.classList.add('inspector-content');
    const toolbar=element('div','studio-toolbar yz-poseware-toolbar');
    const search=element('input','studio-control');
    search.type='search';search.value=state.query;search.placeholder='搜索名称、编号或标签';
    search.setAttribute('aria-label','搜索 POSEWARE 素材');
    const activeFilters=element('div','yz-poseware-active');
    const facetBox=element('div','yz-poseware-facets');
    const cards=element('div','yz-poseware-grid');
    const tail=element('div','yz-poseware-tail');
    tail.setAttribute('aria-hidden','true');
    tail.hidden=true;
    const footer=element('p','studio-list-foot');
    footer.setAttribute('role','status');
    toolbar.append(search);
    results.body.append(toolbar,activeFilters,facetBox,cards,tail);
    results.box.append(footer);
    grid.append(results.box,detail.box);
    footer.textContent='正在读取目录…';
    let current;
    const counterparts=new Map(),cardNodes=new Map();
    let available=[];
    let layoutFrame;
    let revealFrame;
    let viewerDialog;
    const nextPage=new IntersectionObserver(entries=>{
      if(!results.box.isConnected){nextPage.disconnect();return;}
      if(!entries.some(entry=>entry.isIntersecting)||cardNodes.size>=available.length)return;
      state.limit=cardNodes.size+pageSize;
      appendCards();
    },{root:results.body,rootMargin:'0px 0px 220px',threshold:0});
    function resizeCards(){
      if(layoutFrame!==undefined)return;
      layoutFrame=requestAnimationFrame(()=>{
        layoutFrame=undefined;
        if(cards.isConnected)placeMasonry(cards.children);
      });
    }
    const masonryResize=watchMasonry(cards);
    results.body.addEventListener('scroll',()=>{state.scroll=results.body.scrollTop;},{passive:true});
    function restoreScroll(top){
      requestAnimationFrame(()=>{
        if(results.box.isConnected)results.body.scrollTop=top;
      });
    }

    function reset(){
      state.limit=pageSize;state.scroll=0;
      results.body.scrollTop=0;render();
    }

    search.addEventListener('input',()=>{state.query=search.value;reset();});
    function paired(row,type,angle){
      const candidate=type===id?row:counterparts.get(row.id);
      if(!row.paired||!candidate?.paired||candidate.restricted&&!state.includeRestricted)return;
      const view=candidate.views.find(item=>item.label===angle);
      if(view)return {row:candidate,view,type};
    }
    function currentPicture(row){
      const saved=state.views.get(row.id);
      const label=saved?.angle??state.facets.get('ang')??row.views[0].label;
      const variant=saved?.type&&saved.type!==id?paired(row,saved.type,label):undefined;
      return variant??{row,view:row.views.find(item=>item.label===label)??row.views[0],type:id};
    }
    function changePicture(row,angle,type){
      state.views.set(row.id,{angle,type});
      state.selected=row.id;
      for(const [key,node] of cardNodes)node.picture.setAttribute('aria-pressed',String(key===row.id));
      const node=cardNodes.get(row.id);
      if(node)paintCard(row,node);
      renderDetail(row);
    }
    function focusView(container,key){
      const target=[...container.querySelectorAll('button')].find(node=>node.dataset.viewKey===key);
      if(target)requestAnimationFrame(()=>target.isConnected&&target.focus({preventScroll:true}));
    }
    function controls(row,className,update,{focusKey}={}){
      const box=element('div',className);
      const selected=currentPicture(row);
      function control(label,value,key,active,disabled=false){
        const item=button(label,()=>{
          if(key==='type')changePicture(row,selected.view.label,value);
          else changePicture(row,value,selected.type);
          update?.(key+':'+value);
        },{pressed:active,disabled});
        item.dataset.viewKey=key+':'+value;
        if(disabled)item.title='此素材没有可用的对应视图';
        return item;
      }
      if(row.paired){
        const variants=element('div','yz-poseware-angles');
        variants.setAttribute('role','group');variants.setAttribute('aria-label','图片类型');
        for(const [type,label] of [['pose','线稿'],['depth','深度图']]){
          variants.append(control(label,type,'type',selected.type===type,type!==id&&!paired(row,type,selected.view.label)));
        }
        box.append(variants);
      }
      if(selected.row.views.some(view=>view.label)){
        const angles=element('div','yz-poseware-angles');
        angles.setAttribute('role','group');angles.setAttribute('aria-label','素材视图');
        for(const view of selected.row.views)if(view.label)angles.append(
          control(view.label,view.label,'angle',view===selected.view,selected.type!==id&&!paired(row,selected.type,view.label))
        );
        box.append(angles);
      }
      if(focusKey)focusView(box,focusKey);
      return box;
    }
    function img(row,view,large=false){
      const address=imageAddress(large?view.display:view.thumb);
      const picture=element('img');picture.draggable=false;
      picture.alt=row.name;picture.loading=large?'eager':'lazy';picture.decoding='async';picture.referrerPolicy='no-referrer';
      if(!large){
        if(row.size){[picture.width,picture.height]=row.size;}
        picture.addEventListener('load',resizeCards,{once:true});
        picture.addEventListener('error',resizeCards,{once:true});
      }
      if(address)picture.src=address;
      return picture;
    }
    function original(view){
      const address=imageAddress(view.display);
      if(address)return button('打开来源图片',()=>send({type:'yingzuo:poseware-open-source',url:address}));
    }
    function sourceActions(view){
      const actions=element('div','yz-poseware-angles');
      const link=original(view);
      if(link)actions.append(link);
      actions.append(button('PoseWear 来源',()=>send({type:'yingzuo:poseware-open-source',url:'https://posewear.pages.dev/'})));
      return actions;
    }
    function addSilhouetteFilters(owner){
      const svg=(type,attrs={})=>{
        const node=document.createElementNS('http://www.w3.org/2000/svg',type);
        for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
        return node;
      };
      const definitions=svg('svg',{width:'0',height:'0','aria-hidden':'true',class:'yz-poseware-filter-defs'});
      const defs=svg('defs');
      for(const [name,levels] of [
        ['line','0.06 0.06 0.06 0.06 0.06 0.06 0.96 0.96'],
        ['depth','0.08 0.94 0.94 0.94 0.94 0.94 0.94 0.94 0.94'],
      ]){
        const filter=svg('filter',{id:'yz-poseware-sil-'+name,'color-interpolation-filters':'sRGB'});
        const transfer=svg('feComponentTransfer');
        for(const channel of ['R','G','B'])transfer.append(svg('feFunc'+channel,{type:'discrete',tableValues:levels}));
        filter.append(svg('feColorMatrix',{type:'saturate',values:'0'}),transfer);
        defs.append(filter);
      }
      definitions.append(defs);owner.append(definitions);
    }

    function zoom(start,opener){
      let row=start;
      const panel=element('dialog','yz-poseware-zoom');viewerDialog=panel;
      const head=element('header','yz-poseware-zoom-head');
      const title=element('h2',undefined,'图片预览');
      head.append(title,button('关闭',()=>panel.close()));
      const layout=element('div','yz-poseware-zoom-layout');
      const viewer=element('section','yz-poseware-media-pane');
      const viewport=element('div','yz-poseware-viewport');
      const canvas=element('div','yz-poseware-pan');
      const stage=element('div','yz-poseware-stage');
      const dock=element('div','yz-poseware-dock');
      const toolbar=element('div','yz-poseware-tools');
      toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','参考查看工具');
      const slider=element('input','yz-poseware-split');
      slider.type='range';slider.min='0';slider.max='100';slider.value='50';
      slider.setAttribute('aria-label','线稿与深度图对比');
      slider.addEventListener('input',()=>stage.style.setProperty('--split',slider.value+'%'));
      const side=element('aside','yz-poseware-zoom-info');
      const options={zoom:false,mirror:false,guide:false,silhouette:false,compare:false};
      const tools=new Map();
      let reference;
      let pointer;
      function step(direction){
        const position=available.findIndex(item=>item.id===row.id);
        const next=position>=0?available[position+direction]:undefined;
        if(!next)return;
        const active=currentPicture(row);
        const angle=next.views.some(view=>view.label===active.view.label)?active.view.label:undefined;
        const type=angle&&active.type!==id&&paired(next,active.type,angle)?active.type:id;
        row=next;
        options.zoom=false;
        changePicture(row,angle,type);
        paint();
      }
      const previous=button('‹',()=>step(-1),{className:'studio-control yz-poseware-prev'});
      const next=button('›',()=>step(1),{className:'studio-control yz-poseware-next'});
      previous.setAttribute('aria-label','上一张');next.setAttribute('aria-label','下一张');
      function centreZoom(){
        if(!options.zoom)return;
        requestAnimationFrame(()=>{
          if(options.zoom&&viewport.isConnected)viewport.scrollTo((viewport.scrollWidth-viewport.clientWidth)/2,(viewport.scrollHeight-viewport.clientHeight)/2);
        });
      }
      function toggle(key){
        if(key==='compare'&&!reference)return;
        options[key]=!options[key];
        if(key==='compare'&&options.compare)options.zoom=false;
        if(key==='zoom'&&options.zoom)options.compare=false;
        paintTools();
        if(key==='zoom')centreZoom();
      }
      for(const [key,label] of [['zoom','2×'],['mirror','镜像'],['guide','参考线'],['silhouette','剪影'],['compare','透视对比']]){
        const item=button(label,()=>toggle(key),{pressed:false});
        tools.set(key,item);toolbar.append(item);
      }
      function paintTools(){
        slider.hidden=!options.compare;
        tools.get('compare').hidden=!reference;
        viewport.toggleAttribute('data-pannable',options.zoom);
        if(!options.zoom)viewport.scrollTo(0,0);
        for(const [key,item] of tools){
          stage.toggleAttribute('data-'+key,options[key]);
          item.setAttribute('aria-pressed',String(options[key]));
        }
      }
      function paint(focusKey){
        const active=currentPicture(row);
        const kind=active.type==='pose'?'depth':'pose';
        reference=row.paired?paired(row,kind,active.view.label):undefined;
        if(!reference)options.compare=false;
        const main=img(active.row,active.view,true);
        main.className='yz-poseware-stage-image';
        main.dataset.pictureType=active.type;
        function measure(){
          if(main.naturalWidth&&main.naturalHeight){
            viewport.style.setProperty('--ratio',String(main.naturalWidth/main.naturalHeight));
            centreZoom();
          }
        }
        viewport.style.setProperty('--ratio',active.row.size?String(active.row.size[0]/active.row.size[1]):'0.75');
        main.addEventListener('load',measure,{once:true});
        stage.replaceChildren(main);
        measure();
        if(reference){
          const overlay=img(reference.row,reference.view,true);
          overlay.className='yz-poseware-overlay';overlay.dataset.pictureType=reference.type;
          stage.append(overlay,element('div','yz-poseware-split-line'));
        }
        stage.append(element('div','yz-poseware-guides'));
        panel.setAttribute('aria-label',row.name);
        const position=available.findIndex(item=>item.id===row.id);
        previous.disabled=position<=0;next.disabled=position<0||position>=available.length-1;
        side.replaceChildren(element('p','subtle',name+(position>=0?' · '+(position+1)+' / '+available.length:'')+' 项'),
          element('h3',undefined,row.name),
          element('p','subtle',[row.code,active.view.label].filter(Boolean).join(' · ')),
          controls(row,'yz-poseware-view-controls',paint,{focusKey}));
        if(active.row.description){
          const text=active.row.description;
          if(text.original)side.append(element('p','subtle','日文原名 · '+text.original));
          for(const [label,words] of [
            ['中文描述',[text.zh,active.row.facets.line?.[0],active.view.label]],
            ['英文提示词',[text.en,text.series,active.view.english]],
          ]){
            const value=words.filter(Boolean).join(label==='中文描述'?'，':', ');
            if(!value)continue;
            const section=element('section','yz-poseware-description');
            section.append(element('h4',undefined,label),element('p',undefined,value));
            side.append(section);
          }
        }
        side.append(sourceActions(active.view));
        paintTools();
      }
      canvas.append(stage);viewport.append(canvas);dock.append(slider,toolbar);
      const media=element('div','yz-poseware-frame');
      media.append(viewport,previous,next);
      viewer.append(media,dock);layout.append(viewer,side);panel.append(head,layout);
      viewport.addEventListener('pointerdown',event=>{
        if(!options.zoom||event.button!==0||event.pointerType==='touch')return;
        pointer={id:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
        viewport.setPointerCapture(event.pointerId);
        viewport.setAttribute('data-dragging','');
      });
      viewport.addEventListener('pointermove',event=>{
        if(pointer?.id!==event.pointerId)return;
        viewport.scrollTo(pointer.left+pointer.x-event.clientX,pointer.top+pointer.y-event.clientY);
      });
      function stopDragging(event){
        if(pointer?.id!==event.pointerId)return;
        pointer=undefined;viewport.removeAttribute('data-dragging');
      }
      viewport.addEventListener('pointerup',stopDragging);
      viewport.addEventListener('lostpointercapture',stopDragging);
      addSilhouetteFilters(panel);
      panel.addEventListener('keydown',event=>{
        if(event.target instanceof HTMLInputElement)return;
        if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
          event.preventDefault();step(event.key==='ArrowLeft'?-1:1);return;
        }
        const keys={z:'zoom',h:'mirror',g:'guide',u:'silhouette',v:'compare'};
        const key=keys[event.key.toLowerCase()];
        if(key&&!event.ctrlKey&&!event.altKey&&!event.metaKey){event.preventDefault();toggle(key);}
      });
      panel.addEventListener('close',()=>{
        panel.remove();if(viewerDialog===panel)viewerDialog=undefined;
        if(opener.isConnected)opener.focus({preventScroll:true});
      },{once:true});
      document.body.append(panel);paint();panel.showModal();
    }

    function renderDetail(row,focusKey){
      detail.body.replaceChildren();
      if(!row){
        detail.body.append(element('p','subtle','选中素材查看详情和可用视图。'));
        return;
      }
      const active=currentPicture(row);
      const preview=button('',()=>zoom(row,preview),{className:'yz-poseware-preview'});
      preview.setAttribute('aria-label','放大 '+row.name);
      preview.append(img(active.row,active.view,true));
      detail.body.append(preview,element('h3',undefined,row.name),element('p','subtle',name+' · '+row.code),
        controls(row,'yz-poseware-view-controls',key=>focusView(detail.body,key),{focusKey}));
      for(const [key,label] of current.filters){
        const value=row.facets[key];
        if(value?.length&&key!=='ang')detail.body.append(element('p','subtle',label+' · '+value.join('、')));
      }
      detail.body.append(sourceActions(active.view));
    }
    function paintCard(row,node,focusKey){
      const active=currentPicture(row);
      node.picture.replaceChildren(img(active.row,active.view),element('span',undefined,row.name));
      node.controls.replaceChildren(controls(row,'yz-poseware-card-views',key=>focusView(node.controls,key),{focusKey}));
      resizeCards();
    }

    function pickFacet(key,value){
      if(value)state.facets.set(key,value);else state.facets.delete(key);
      if(key==='ang')for(const [rowId,choice] of state.views)state.views.set(rowId,{type:choice.type});
      reset();
    }
    function renderFacets(visible){
      activeFilters.replaceChildren();
      const filterLabels=new Map(current.filters);
      for(const [key,value] of state.facets)activeFilters.append(button(filterLabels.get(key)+' · '+value+' ×',()=>{
        pickFacet(key,'');search.focus({preventScroll:true});
      }));
      if(state.facets.size)activeFilters.append(button('清空筛选',()=>{
        state.facets.clear();
        for(const [rowId,choice] of state.views)state.views.set(rowId,{type:choice.type});
        reset();search.focus({preventScroll:true});
      }));
      facetBox.replaceChildren();
      for(const [key,label] of current.filters){
        const counts=new Map();
        for(const row of visible)for(const item of new Set(row.facets[key]))counts.set(item,(counts.get(item)??0)+1);
        const values=[...counts].sort((a,b)=>b[1]-a[1]);
        if(values.length<2&&!state.facets.has(key))continue;
        const expanded=state.expandedFacets.has(key);
        const shown=expanded?values:values.slice(0,8);
        const active=values.find(([value])=>state.facets.get(key)===value);
        if(active&&!shown.includes(active))shown.push(active);
        const line=element('div','yz-poseware-facet-row');
        line.setAttribute('role','group');line.setAttribute('aria-label',label);
        const choices=element('div','yz-poseware-chips');
        line.append(element('span','subtle',label),choices);
        const add=(value,text)=>{
          const control=button(text,()=>{
            const scroll=choices.scrollLeft;
            pickFacet(key,value);
            const row=[...facetBox.children].find(el=>el.getAttribute('aria-label')===label);
            const strip=row?.querySelector('.yz-poseware-chips');
            if(strip)strip.scrollLeft=scroll;
            [...(strip?.children??[])].find(el=>el.dataset.value===value)?.focus({preventScroll:true});
          },{pressed:(state.facets.get(key)??'')===value});
          if(key==='col'&&/^#[0-9a-f]{6}$/i.test(current.swatches?.[value]??'')){
            const swatch=element('span','yz-poseware-swatch');
            swatch.setAttribute('aria-hidden','true');swatch.style.backgroundColor=current.swatches[value];
            control.prepend(swatch);
          }
          control.dataset.value=value;choices.append(control);
        };
        add('','全部');
        for(const [value,count] of shown)add(value,value+' '+count);
        if(values.length>8){
          const more=button(expanded?'收起':'更多 '+(values.length-shown.length),()=>{
            if(expanded)state.expandedFacets.delete(key);else state.expandedFacets.add(key);
            renderFacets(visible);
            facetBox.querySelector('[data-facet-more="'+key+'"]')?.focus({preventScroll:true});
            resizeCards();
          });
          more.dataset.facetMore=key;
          more.setAttribute('aria-expanded',String(expanded));
          choices.append(more);
        }
        facetBox.append(line);
      }
    }
    function appendCards(){
      const selected=state.selected;
      for(const row of available.slice(cardNodes.size,state.limit)){
        const tile=element('article','studio-card yz-poseware-card');
        const picture=button('',()=>{
          state.selected=row.id;
          for(const [key,node] of cardNodes)node.picture.setAttribute('aria-pressed',String(key===row.id));
          renderDetail(row);
        },{className:'yz-poseware-card-picture',pressed:row.id===selected});
        picture.setAttribute('aria-label',row.name);
        picture.addEventListener('dblclick',()=>zoom(row,picture));
        const choices=element('div','yz-poseware-tile-controls');
        const node={picture,controls:choices};
        cardNodes.set(row.id,node);tile.append(picture,choices);cards.append(tile);
        if(row.paired)paintCard(row,node);
        else{
          const active=currentPicture(row);
          picture.append(img(active.row,active.view),element('span',undefined,row.name));
        }
      }
      resizeCards();
      nextPage.unobserve(tail);
      tail.hidden=cardNodes.size>=available.length;
      if(!tail.hidden){
        if(revealFrame!==undefined)cancelAnimationFrame(revealFrame);
        revealFrame=requestAnimationFrame(()=>{
          revealFrame=undefined;
          if(tail.isConnected&&!tail.hidden)nextPage.observe(tail);
        });
      }
    }

    function render(){
      if(!current||!results.box.isConnected)return;
      const visible=state.includeRestricted?current.rows:current.rows.filter(row=>!row.restricted);
      available=visible.filter(row=>{
        const hasFacets=[...state.facets].every(([key,value])=>row.facets[key].includes(value));
        const haystack=[row.name,row.code,...Object.values(row.facets).flat()].join(' ').toLocaleLowerCase();
        return hasFacets&&state.query.trim().toLocaleLowerCase().split(/\s+/).every(word=>haystack.includes(word));
      });
      renderFacets(visible);
      cards.replaceChildren();cardNodes.clear();
      appendCards();
      if(!available.length)cards.append(element('p','studio-empty','没有符合条件的素材。'));
      footer.textContent='共 '+available.length+' 项'+(available.length===visible.length?'':' / '+visible.length+' 项可见');
      renderDetail(available.find(row=>row.id===state.selected));
    }
    function read(){
      load(id).then(payload=>{
        if(!results.box.isConnected)return;
        current=payload;
        if(current.rows.some(row=>row.restricted)){
          const label=element('label','yz-poseware-restricted');
          const checkbox=element('input');
          checkbox.type='checkbox';checkbox.checked=state.includeRestricted;
          checkbox.addEventListener('change',()=>{
            state.includeRestricted=checkbox.checked;
            if(!checkbox.checked){state.facets.clear();state.views.clear();}
            reset();
          });
          label.append(checkbox,document.createTextNode('显示成人向素材'));toolbar.append(label);
        }
        const top=state.scroll;render();restoreScroll(top);
        if(id==='pose'||id==='depth')void load(id==='pose'?'depth':'pose').then(other=>{
          if(!results.box.isConnected)return;
          for(const row of other.rows)counterparts.set(row.id,row);
          const top=state.scroll;render();restoreScroll(top);
        }).catch(()=>{});
      }).catch(()=>{
        if(!results.box.isConnected)return;
        footer.textContent='暂时无法读取此素材目录。';
        cards.replaceChildren(button('重试',read));
      });
    }
    read();
    return ()=>{
      nextPage.disconnect();masonryResize.disconnect();
      if(layoutFrame!==undefined)cancelAnimationFrame(layoutFrame);
      if(revealFrame!==undefined)cancelAnimationFrame(revealFrame);
      if(viewerDialog?.open)viewerDialog.close();
    };
  }

  window.YingzuoPoseware={folder,show};
})();
