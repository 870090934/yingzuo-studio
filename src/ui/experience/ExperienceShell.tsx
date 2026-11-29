import {
  useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,
  type CSSProperties,type KeyboardEvent,type ReactNode,
} from 'react';
import {CommandButton,Divider} from './controls';
import {
  distribute,layoutDefaults,layoutScopes,readLayout,regionNames,regionOrder,tracks,
} from './layout';
import type {
  ExperienceCommand,ExperienceEntryIntent,ExperienceLayout,ExperiencePage,
  ExperienceShellProps,ExperienceSurfaceContext,LayoutScope,WorkbenchRegion,
} from './contract';

const pageNames:Readonly<Record<ExperiencePage,string>>={
  workbench:'工作台',libraries:'专业库',characters:'人物卡',assets:'我的资产',
};
const pages=Object.keys(pageNames) as ExperiencePage[];
const hostedPages=pages.filter(page=>page!=='workbench') as Exclude<ExperiencePage,'workbench'>[];
const executionLabels={prepare:'确认输出',pipeline:'一键生成'} as const;

function focusVisible(target?:HTMLElement|null):boolean {
  if(!target?.isConnected||target.closest('[hidden],[inert]')||!target.getClientRects().length)return false;
  target.focus({preventScroll:true});
  return target.ownerDocument.activeElement===target;
}

function useSystemTheme(){
  const [dark,setDark]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(()=>{
    if(typeof matchMedia==='undefined')return;
    const media=matchMedia('(prefers-color-scheme: dark)');
    const onChange=()=>setDark(media.matches);
    media.addEventListener('change',onChange);
    onChange();
    return ()=>media.removeEventListener('change',onChange);
  },[]);
  return dark?'dark':'light';
}

export function ExperienceShell(props:ExperienceShellProps){
  const {theme,surface,regions,dock,tools}=props;
  const id=useId();
  const root=useRef<HTMLDivElement>(null);
  const workbenchTitle=useRef<HTMLHeadingElement>(null);
  const grid=useRef<HTMLDivElement>(null);
  const focusAnchor=useRef<{trigger:HTMLElement;region:WorkbenchRegion}|undefined>(undefined);
  const focusVersion=useRef(0);
  const [page,setPage]=useState<ExperiencePage>('workbench');
  const [mountedPages,setMountedPages]=useState<ReadonlySet<ExperiencePage>>(()=>new Set(['workbench']));
  const [professional,setProfessional]=useState<WorkbenchRegion>();
  const [width,setWidth]=useState(0);
  const [layouts,setLayouts]=useState(()=>Object.fromEntries(layoutScopes.map(scope=>{
    try{return [scope,readLayout(scope,props.layoutPreferences?.read(scope))];}
    catch{return [scope,layoutDefaults(scope)];}
  })) as Record<LayoutScope,ExperienceLayout>);
  const latestLayouts=useRef(layouts);
  const systemTheme=useSystemTheme();
  const scope:LayoutScope=professional??(surface.mode==='series'?'series':'standard');
  const layout=layouts[scope];
  const wide=width>=1180;
  const three=width>=760;
  const visibleRegions=regionOrder.filter(region=>!layout.collapsed.includes(region));
  const visibleIndices=visibleRegions.map(region=>regionOrder.indexOf(region));
  const toolsReason=blockedReason(tools.settings,tools.search,tools.notices);
  const headerReason=id+'-tools-reason';
  const generationShortcut=props.shortcuts?.generation;
  const generationKey=generationShortcut==='KeyG'?'Alt+Shift+G':generationShortcut==='KeyJ'?'Alt+Shift+J':undefined;

  useLayoutEffect(()=>{
    const container=root.current;
    if(!container)return;
    const measure=()=>setWidth(container.clientWidth);
    measure();
    if(typeof ResizeObserver!=='undefined'){
      const observer=new ResizeObserver(measure);
      observer.observe(container);
      return ()=>observer.disconnect();
    }
    window.addEventListener('resize',measure);
    return ()=>window.removeEventListener('resize',measure);
  },[]);

  function updateLayout(layoutScope:LayoutScope,update:(current:ExperienceLayout)=>ExperienceLayout,save:boolean){
    const updated=update(latestLayouts.current[layoutScope]);
    const next={...latestLayouts.current,[layoutScope]:updated};
    latestLayouts.current=next;
    setLayouts(next);
    if(save)persistLayout(layoutScope);
  }
  function persistLayout(layoutScope:LayoutScope){
    try{props.layoutPreferences?.save(layoutScope,latestLayouts.current[layoutScope]);}
    catch{/* Read-only capability or UI storage unavailable. The in-memory layout remains usable. */}
  }
  const focusLater=useCallback((selector?:string,opener?:HTMLElement|null,scroll=false)=>{
    const version=++focusVersion.current;
    const restore=(remaining:number)=>{
      if(version!==focusVersion.current||!root.current)return;
      const selected=selector?root.current.querySelector<HTMLElement>(selector):undefined;
      if(focusVisible(opener))return;
      if(focusVisible(selected)){
        if(scroll)selected?.scrollIntoView({block:'nearest'});
        return;
      }
      if(remaining>0){
        requestAnimationFrame(()=>restore(remaining-1));
        return;
      }
      if(!focusVisible(workbenchTitle.current))focusVisible(root.current.querySelector('.yz-x-brand'));
    };
    requestAnimationFrame(()=>restore(3));
  },[]);

  const movePage=useCallback((next:ExperiencePage,opener?:HTMLElement|null)=>{
    setPage(next);
    setMountedPages(current=>current.has(next)?current:new Set([...current,next]));
    props.onPageChange?.(next);
    focusLater('[data-yz-page-heading="'+next+'"]',opener);
  },[props.onPageChange,focusLater]);
  const entryPage=props.pageEntry?.page,entryIntent=props.pageEntry?.intent,entryOrigin=props.pageEntry?.origin;
  const returnToWorkbench=useCallback(()=>movePage('workbench',entryOrigin),[movePage,entryOrigin]);
  const observedEntry=useRef<{page:ExperiencePage;intent?:ExperienceEntryIntent;origin?:HTMLElement|null}|undefined>(undefined);
  useEffect(()=>{
    const previous=observedEntry.current;
    if(!entryPage){observedEntry.current=undefined;return;}
    if(previous?.page===entryPage&&previous.intent===entryIntent&&previous.origin===entryOrigin)return;
    observedEntry.current={page:entryPage,intent:entryIntent,origin:entryOrigin};
    movePage(entryPage,props.pageEntry?.focusOnEntry);
  },[entryPage,entryIntent,entryOrigin,movePage]);

  function maximize(region:WorkbenchRegion,trigger:HTMLElement){
    focusAnchor.current={trigger,region};
    setProfessional(region);
    focusLater('[data-yz-heading="'+region+'"]');
  }
  function leaveProfessional(){
    setProfessional(undefined);
    const anchor=focusAnchor.current;
    focusAnchor.current=undefined;
    focusLater(anchor?'[data-yz-heading="'+anchor.region+'"]':undefined,anchor?.trigger);
  }
  function selectRegion(region:WorkbenchRegion){
    if(professional)setProfessional(region);
    else if(layout.collapsed.includes(region)){
      updateLayout(scope,current=>({...current,collapsed:current.collapsed.filter(item=>item!==region)}),true);
    }
    focusLater('[data-yz-heading="'+region+'"]',undefined,!professional);
  }
  function collapse(region:WorkbenchRegion){
    updateLayout(scope,current=>({...current,collapsed:[...new Set([...current.collapsed,region])]}),true);
    focusLater('[data-yz-restore="'+region+'"]');
  }
  function handleKey(event:KeyboardEvent<HTMLDivElement>){
    if(event.defaultPrevented||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229||
      page!=='workbench'||root.current?.ownerDocument.querySelector('dialog[open], [popover]:popover-open'))return;
    if(event.key==='Escape'&&professional){
      event.preventDefault();
      leaveProfessional();
      return;
    }
    if(!generationKey||event.code!==generationShortcut||!event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey||
      event.repeat||!(event.target instanceof HTMLElement)||event.target.isContentEditable||
      event.target.closest('input,textarea,select,[role="textbox"],[role="combobox"]'))return;
    const button=root.current?.querySelector<HTMLButtonElement>('#'+CSS.escape(id+'-generate-button'));
    if(!button||button.disabled)return;
    event.preventDefault();
    button.scrollIntoView({block:'nearest'});
    focusVisible(button);
  }

  function adjust(first:number,second:number,delta:number,visible:readonly number[],frameWidth:number){
    updateLayout(scope,current=>({...current,
      weights:distribute(current.weights,first,second,delta,frameWidth,visible)}),false);
  }
  function divider(region:WorkbenchRegion){
    const index=visibleRegions.indexOf(region);
    if(!wide||professional||index<0||index===visibleRegions.length-1)return;
    const own=visibleIndices[index],next=visibleIndices[index+1];
    const percent=Math.round(100*layout.weights[own]/visibleIndices.reduce((n,i)=>n+layout.weights[i],0));
    return <Divider label={'调整'+regionNames[region]+'与下一栏宽度'} value={percent}
      onMove={delta=>adjust(own,next,delta,visibleIndices,grid.current?.clientWidth??0)}
      onCommit={()=>persistLayout(scope)}/>;
  }

  return <div ref={root} className="yz-experience" data-experience-theme={theme.value==='system'?systemTheme:theme.value}
    data-experience-width={wide?'wide':three?'medium':width>=576?'compact':'narrow'} onKeyDown={handleKey}>
    <header className="yz-x-header">
      <button className="yz-x-brand" type="button" onClick={()=>movePage('workbench')} aria-label="映作，返回工作台"><span aria-hidden="true">映</span>映作</button>
      <nav className="yz-x-nav" aria-label="主导航">
        {pages.map(item=><button type="button" key={item} aria-current={page===item?'page':undefined} onClick={()=>movePage(item)}>{pageNames[item]}</button>)}
      </nav>
      <div className="yz-x-tools">
        {tools.search&&<CommandButton command={tools.search} label="搜索" reasonId={headerReason}/>}
        <select aria-label="界面主题" value={theme.value} onChange={event=>theme.set(event.target.value as typeof theme.value)}>
          <option value="system">跟随系统</option><option value="dark">深色</option><option value="light">浅色</option>
        </select>
        <CommandButton command={tools.settings} label="设置" reasonId={headerReason}/>
        {tools.notices&&<CommandButton command={tools.notices} label="通知" reasonId={headerReason}/>}
        {tools.accountStatus&&<small>{tools.accountStatus}</small>}{tools.minimize}
        {toolsReason&&<small id={headerReason}>{toolsReason}</small>}
      </div>
    </header>
    <main hidden={page!=='workbench'} className="yz-x-main">
      <div className="yz-x-deck">
        <div><h1 data-yz-page-heading="workbench" ref={workbenchTitle} tabIndex={-1}>{surface.title}</h1><small>{surface.draftLabel}</small></div>
        <div className="yz-x-toolbar">
          <fieldset><legend className="yz-x-visually-hidden">创作方式</legend>
            {(['single','series'] as const).map(mode=><label key={mode}>
              <input type="radio" name={id+'-mode'} value={mode} checked={surface.mode===mode}
                onChange={()=>surface.modeChange(mode)}/>{mode==='single'?'单张':'系列'}
            </label>)}
          </fieldset>
          {surface.toolbar}
          {props.shortcuts&&<select aria-label="定位生成按钮的快捷键" value={props.shortcuts.generation}
            onChange={event=>{
              const value=event.target.value;
              if(value==='off'||value==='KeyG'||value==='KeyJ')props.shortcuts?.setGeneration(value);
            }}>
            <option value="off">快捷定位生成 · 关闭</option>
            <option value="KeyG">定位生成 · Alt+Shift+G</option>
            <option value="KeyJ">定位生成 · Alt+Shift+J</option>
          </select>}
          <select aria-label="布局预设" value="" onChange={event=>{
            const preset=event.target.value;
            updateLayout(scope,current=>({...current,weights:preset==='balanced'?current.weights.map(()=>1):
              current.weights.length===5?[1,1,1,2,1]:[1,3,1]}),true);
          }}>
            <option value="" disabled>布局预设</option><option value="balanced">均衡</option><option value="editing">编辑优先</option>
          </select>
          <button type="button" onClick={()=>updateLayout(scope,()=>layoutDefaults(scope),true)}>恢复默认布局</button>
        </div>
      </div>
      {surface.mode==='series'&&surface.seriesTrack&&<div className="yz-x-series">{surface.seriesTrack}</div>}
      {professional?<nav className="yz-x-nav yz-x-subnav" aria-label="专业空间">
        {regionOrder.map(region=><button type="button" key={region} aria-current={region===professional?'page':undefined}
          onClick={()=>selectRegion(region)}>{regionNames[region]}</button>)}
        <button type="button" onClick={leaveProfessional}>返回常规</button>
      </nav>:(!wide||layout.collapsed.length>0)&&<nav className="yz-x-nav yz-x-subnav" aria-label="工作台栏目">
        {regionOrder.map(region=><button type="button" key={region} data-yz-restore={region}
          onClick={()=>selectRegion(region)}>{layout.collapsed.includes(region)?'恢复':'前往'}{regionNames[region]}</button>)}
      </nav>}
      <div ref={grid} className="yz-x-grid" data-presentation={professional?'professional':'standard'}
        style={{'--yz-x-tracks':tracks(layout.weights,visibleIndices)} as CSSProperties}>
        {regionOrder.map(region=><RegionFrame key={region} id={id+'-'+region} region={region}
          visible={page==='workbench'&&(professional?professional===region:visibleRegions.includes(region))}
          collapsed={professional?professional!==region:!visibleRegions.includes(region)}
          professional={professional===region} layout={layouts[region]} slot={regions[region]}
          showDivider={three} divider={divider(region)} focusLater={focusLater} returnToWorkbench={returnToWorkbench}
          canCollapse={visibleRegions.length>1}
          onMaximize={trigger=>maximize(region,trigger)} onCollapse={()=>collapse(region)}
          onSide={side=>updateLayout(region,current=>({...current,[side]:current[side]===false}),true)}
          onResize={adjust} onCommit={()=>persistLayout(region)}/>)}
      </div>
      <ExecutionDock dock={dock} id={id} generationKey={generationKey}/>
    </main>
    {hostedPages.filter(item=>mountedPages.has(item)).map(item=><HostedPage key={item} name={item}
      active={page===item} render={props.pages[item]} intent={entryPage===item?entryIntent??'browse':'browse'}
      onFocus={focusLater} returnToWorkbench={returnToWorkbench}/>)}
  </div>;
}

function blockedReason(...commands:(ExperienceCommand|undefined)[]){
  return [...new Set(commands.flatMap(command=>command&&!command.available?[command.reason]:[]))].join(' · ');
}

function ExecutionDock({dock,id,generationKey}:{dock:ExperienceShellProps['dock'];id:string;generationKey?:string}){
  const toolsReason=blockedReason(dock.reverse,dock.preview,dock.tasks);
  const reasons=Object.entries(dock.execution).flatMap(([key,command])=>{
    if(command.available)return [];
    return [<p key={key} id={id+'-exec-'+key}>{key==='generate'?dock.generateLabel:executionLabels[key as 'prepare'|'pipeline']} · {command.reason}</p>];
  });
  return <footer className="yz-x-dock" role="region" aria-label="全局生成控制栏">
    <div className="yz-x-toolbar">
      {dock.controls}<strong>{dock.scopeText}</strong>
      <CommandButton command={dock.tasks} label="任务" reasonId={id+'-dock-tools'}/>
      <CommandButton command={dock.preview} label="执行预览" reasonId={id+'-dock-tools'}/>
      <CommandButton command={dock.reverse} label="反推加工" reasonId={id+'-dock-tools'}/>
    </div>
    {toolsReason&&<small id={id+'-dock-tools'}>{toolsReason}</small>}
    <div className="yz-x-toolbar">
      {!!reasons.length&&<div className="yz-x-reasons" role="status">{reasons}</div>}
      <div className="yz-x-actions">
        <CommandButton command={dock.execution.prepare} label={executionLabels.prepare} reasonId={id+'-exec-prepare'}/>
        <CommandButton command={dock.execution.pipeline} label={executionLabels.pipeline} reasonId={id+'-exec-pipeline'}/>
        <CommandButton command={dock.execution.generate} label={dock.generateLabel} reasonId={id+'-exec-generate'}
          id={id+'-generate-button'} keyShortcut={generationKey} primary/>
      </div>
    </div>
  </footer>;
}

type FocusLater=(selector?:string,opener?:HTMLElement|null,scroll?:boolean)=>void;

function surfaceContext(
  scope:ExperienceSurfaceContext['scope'],visible:boolean,expanded:boolean,entryIntent:ExperienceEntryIntent,
  element:()=>HTMLElement|null,selector:string,onFocus:FocusLater,returnToWorkbench:()=>void,
):ExperienceSurfaceContext{
  return {scope,visible,expanded,entryIntent,getScrollHost:element,restoreFocus:opener=>onFocus(selector,opener),returnToWorkbench};
}

function HostedPage({name,active,render,intent,onFocus,returnToWorkbench}:{
  name:Exclude<ExperiencePage,'workbench'>;active:boolean;render(context:ExperienceSurfaceContext):ReactNode;
  intent:ExperienceEntryIntent;onFocus:FocusLater;returnToWorkbench():void;
}){
  const [scrollHost,setScrollHost]=useState<HTMLDivElement|null>(null);
  const context=useMemo(()=>surfaceContext(name,active,false,intent,()=>scrollHost,
    '[data-yz-page-heading="'+name+'"]',onFocus,returnToWorkbench),[name,active,intent,scrollHost,onFocus,returnToWorkbench]);
  return <main hidden={!active} className="yz-x-hosted-page">
    <h1 tabIndex={-1} data-yz-page-heading={name}>{pageNames[name]}</h1>
    <div className="yz-x-page-scroll" ref={setScrollHost}>{scrollHost&&render(context)}</div>
  </main>;
}

function RegionFrame({
  id,region,visible,collapsed,professional,layout,slot,showDivider,divider,focusLater,returnToWorkbench,canCollapse,
  onMaximize,onCollapse,onSide,onResize,onCommit,
}:{
  id:string;region:WorkbenchRegion;visible:boolean;collapsed:boolean;professional:boolean;
  layout:ExperienceLayout;slot:ExperienceShellProps['regions'][WorkbenchRegion];showDivider:boolean;divider?:ReactNode;
  focusLater:FocusLater;returnToWorkbench():void;canCollapse:boolean;
  onMaximize(trigger:HTMLElement):void;onCollapse():void;onSide(side:'leftVisible'|'rightVisible'):void;
  onResize(first:number,second:number,delta:number,visible:readonly number[],width:number):void;onCommit():void;
}){
  const [scrollHost,setScrollHost]=useState<HTMLDivElement|null>(null);
  const frame=useRef<HTMLDivElement>(null);
  const context=useMemo(()=>surfaceContext(region,visible,professional,'browse',()=>scrollHost,
    '[data-yz-heading="'+region+'"]',focusLater,returnToWorkbench),[region,visible,professional,scrollHost,focusLater,returnToWorkbench]);
  const {content,left,right}=scrollHost?slot(context):{content:null};
  const leftVisible=professional&&left!=null&&layout.leftVisible!==false;
  const rightVisible=professional&&right!=null&&layout.rightVisible!==false;
  const included=[...(leftVisible?[0]:[]),1,...(rightVisible?[2]:[])];
  const area=included.reduce((sum,index)=>sum+layout.weights[index],0);
  const position=(weight:number)=>Math.round(100*weight/area);
  return <section className="yz-x-region" aria-labelledby={id} hidden={collapsed} data-yz-region={region}>
    <div className="yz-x-region-header">
      <h2 id={id} data-yz-heading={region} tabIndex={-1}>{regionNames[region]}</h2>
      <div className="yz-x-actions">
        {professional&&<>{left!=null&&<button type="button" aria-pressed={leftVisible}
          onClick={()=>onSide('leftVisible')}>左侧栏</button>}
          {right!=null&&<button type="button" aria-pressed={rightVisible}
            onClick={()=>onSide('rightVisible')}>右侧栏</button>}</>}
        <button type="button" hidden={professional||!canCollapse} aria-label={'折叠'+regionNames[region]} onClick={onCollapse}>−</button>
        <button type="button" hidden={professional} aria-label={'最大化'+regionNames[region]} onClick={event=>onMaximize(event.currentTarget)}>↗</button>
      </div>
    </div>
    <div ref={frame} className="yz-x-frame" style={{'--yz-x-space-tracks':tracks(layout.weights,included)} as CSSProperties}>
      <aside className="yz-x-left" hidden={!leftVisible}>{left}</aside>
      <div ref={setScrollHost} className="yz-x-scroll">{content}</div>
      <aside className="yz-x-right" hidden={!rightVisible}>{right}</aside>
      {showDivider&&leftVisible&&<Divider label={'调整'+regionNames[region]+'左边栏宽'}
        value={position(layout.weights[0])} position={position(layout.weights[0])+'%'}
        onMove={delta=>onResize(0,1,delta,included,frame.current?.clientWidth??0)} onCommit={onCommit}/>}
      {showDivider&&rightVisible&&<Divider label={'调整'+regionNames[region]+'右边栏宽'}
        value={position(area-layout.weights[2])} position={position(area-layout.weights[2])+'%'}
        onMove={delta=>onResize(1,2,delta,included,frame.current?.clientWidth??0)} onCommit={onCommit}/>}
    </div>
    {divider}
  </section>;
}
