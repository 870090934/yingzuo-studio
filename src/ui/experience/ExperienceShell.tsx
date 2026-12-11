import {
  useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,
  type CSSProperties,type KeyboardEvent,type ReactNode,
} from 'react';
import {Icon} from '../common';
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
type RightRegion=Exclude<WorkbenchRegion,'director'>;
const rightRegions=regionOrder.filter((region):region is RightRegion=>region!=='director');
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
  const {theme,surface,regions,dock,tools,workspace}=props;
  const id=useId();
  const root=useRef<HTMLDivElement>(null);
  const workbenchTitle=useRef<HTMLHeadingElement>(null);
  const grid=useRef<HTMLDivElement>(null);
  const workspaceHeading=useRef<HTMLHeadingElement>(null);
  const workspaceOpener=useRef<HTMLElement|null>(null);
  const lastShellFocus=useRef<HTMLElement|null>(null);
  const previousWorkspace=useRef<string|undefined>(undefined);
  const leavingViaNavigation=useRef(false);
  const focusVersion=useRef(0);
  const [page,setPage]=useState<ExperiencePage>('workbench');
  const [mountedPages,setMountedPages]=useState<ReadonlySet<ExperiencePage>>(()=>new Set(['workbench']));
  const [compactRegion,setCompactRegion]=useState<RightRegion>('references');
  const [compactDirectorOpen,setCompactDirectorOpen]=useState(false);
  const [width,setWidth]=useState(0);
  const [layouts,setLayouts]=useState(()=>Object.fromEntries(layoutScopes.map(scope=>{
    try{return [scope,readLayout(scope,props.layoutPreferences?.read(scope))];}
    catch{return [scope,layoutDefaults(scope)];}
  })) as Record<LayoutScope,ExperienceLayout>);
  const latestLayouts=useRef(layouts);
  const systemTheme=useSystemTheme();
  const scope:LayoutScope=surface.mode==='series'?'series':'standard';
  const layout=layouts[scope];
  const wide=width>1170;
  const sideBySide=width>780;
  const standardRegions=regionOrder.filter(region=>region==='director'||!layout.collapsed.includes(region));
  const standardIndices=standardRegions.map(region=>regionOrder.indexOf(region));
  const visibleRegions:readonly WorkbenchRegion[]=workspace?['director']:!wide
    ? ['director',compactRegion] : standardRegions;
  const visiblePage=workspace?'workbench':page;
  const workspaceId=workspace?.id;
  const directorWidth=(layout.weights[0]/standardIndices.reduce((sum,index)=>sum+layout.weights[index],0))*100+'%';
  const toolsReason=blockedReason(tools.settings,tools.search,tools.notices,tools.tasks);
  const headerReason=id+'-tools-reason';
  const toolbarReason=blockedReason(surface.actions?.draft,surface.actions?.save,surface.actions?.history);
  const extraToolsReason=blockedReason(dock.preview,dock.reverse,!tools.tasks?dock.tasks:undefined);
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
  const focusLater=useCallback((selector?:string,opener?:HTMLElement|null,scroll=false,focusKey?:string)=>{
    const version=++focusVersion.current;
    const restore=(remaining:number)=>{
      if(version!==focusVersion.current||!root.current)return;
      const selected=selector?root.current.querySelector<HTMLElement>(selector):undefined;
      if(focusVisible(opener))return;
      if(focusKey){
        const targets=Array.from(root.current.querySelectorAll<HTMLElement>('[data-yz-return-focus]'));
        const replacement=targets.find(target=>target.dataset.yzReturnFocus===focusKey&&!target.closest('[hidden],[inert]'));
        if(focusVisible(replacement)){
          replacement?.scrollIntoView({block:'nearest'});
          return;
        }
        if(remaining>0){
          requestAnimationFrame(()=>restore(remaining-1));
          return;
        }
      }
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
    requestAnimationFrame(()=>restore(focusKey?45:3));
  },[]);

  useLayoutEffect(()=>{
    if(previousWorkspace.current===workspaceId)return;
    if(workspaceId){
      if(!previousWorkspace.current){
        const opener=lastShellFocus.current;
        const menu=opener?.closest<HTMLDetailsElement>('.yz-x-workbench-tools');
        workspaceOpener.current=menu?.querySelector('summary')??opener;
        if(menu)menu.open=false;
      }
      focusVisible(workspaceHeading.current);
    }else if(!leavingViaNavigation.current){
      focusLater('[data-yz-page-heading="'+page+'"]',workspaceOpener.current);
    }
    leavingViaNavigation.current=false;
    previousWorkspace.current=workspaceId;
  },[workspaceId,page,focusLater]);

  const movePage=useCallback((next:ExperiencePage,opener?:HTMLElement|null,focusKey?:string)=>{
    setPage(next);
    setMountedPages(current=>current.has(next)?current:new Set([...current,next]));
    props.onPageChange?.(next);
    focusLater('[data-yz-page-heading="'+next+'"]',opener,false,focusKey);
  },[props.onPageChange,focusLater]);
  const entryPage=props.pageEntry?.page,entryIntent=props.pageEntry?.intent,entryOrigin=props.pageEntry?.origin;
  const entryFocusKey=props.pageEntry?.focusKey;
  const returnToWorkbench=useCallback(()=>movePage('workbench',entryOrigin),[movePage,entryOrigin]);
  function navigate(next:ExperiencePage){
    if(workspace){
      leavingViaNavigation.current=true;
      workspace.close();
    }
    movePage(next);
  }
  const observedEntry=useRef<{page:ExperiencePage;intent?:ExperienceEntryIntent;origin?:HTMLElement|null;focusKey?:string}|undefined>(undefined);
  useEffect(()=>{
    const previous=observedEntry.current;
    if(!entryPage){observedEntry.current=undefined;return;}
    if(previous?.page===entryPage&&previous.intent===entryIntent&&previous.origin===entryOrigin&&previous.focusKey===entryFocusKey)return;
    observedEntry.current={page:entryPage,intent:entryIntent,origin:entryOrigin,focusKey:entryFocusKey};
    movePage(entryPage,props.pageEntry?.focusOnEntry,entryFocusKey);
  },[entryPage,entryIntent,entryOrigin,entryFocusKey,movePage]);

  function selectRegion(region:WorkbenchRegion){
    if(region==='director'){
      if(!sideBySide)setCompactDirectorOpen(true);
    }else{
      setCompactRegion(region);
      if(layout.collapsed.includes(region)){
        updateLayout(scope,current=>({...current,collapsed:current.collapsed.filter(item=>item!==region)}),true);
      }
    }
    focusLater('[data-yz-heading="'+region+'"]',undefined,true);
  }
  function collapse(region:WorkbenchRegion){
    updateLayout(scope,current=>({...current,collapsed:[...new Set([...current.collapsed,region])]}),true);
    focusLater('[data-yz-restore="'+region+'"]');
  }
  function handleKey(event:KeyboardEvent<HTMLDivElement>){
    if(event.defaultPrevented||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229||
      root.current?.ownerDocument.querySelector('dialog[open], [popover]:popover-open'))return;
    if(event.code==='KeyK'&&(event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&!event.repeat&&tools.search?.available){
      event.preventDefault();
      tools.search.run();
      return;
    }
    if(visiblePage!=='workbench')return;
    if(event.key==='Escape'&&workspace){
      event.preventDefault();
      workspace.close();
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
    const index=standardRegions.indexOf(region);
    if(!wide||workspace||index<0||index===standardRegions.length-1)return;
    const own=standardIndices[index],next=standardIndices[index+1];
    const percent=Math.round(100*layout.weights[own]/standardIndices.reduce((n,i)=>n+layout.weights[i],0));
    return <Divider label={'调整'+regionNames[region]+'与下一栏宽度'} value={percent}
      onMove={delta=>adjust(own,next,delta,standardIndices,grid.current?.clientWidth??0)}
      onCommit={()=>persistLayout(scope)}/>;
  }

  return <div ref={root} className="yz-experience" data-experience-theme={theme.value==='system'?systemTheme:theme.value}
    data-experience-width={wide?'wide':sideBySide?'medium':width>=576?'compact':'narrow'} onKeyDown={handleKey}
    onFocusCapture={event=>{lastShellFocus.current=event.target;}}>
    <header className="yz-x-header">
      <button className="yz-x-brand" type="button" onClick={()=>navigate('workbench')} aria-label="映作，返回工作台">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M4 3h12l-5.5 6.5 5.5 7.5H4l5.5-7.5L4 3Z"/>
        </svg>映作
      </button>
      <nav className="yz-x-nav" aria-label="主导航">
        {pages.map(item=><button type="button" key={item} aria-current={visiblePage===item?'page':undefined} onClick={()=>navigate(item)}>
          {pageNames[item]}
        </button>)}
      </nav>
      <div className="yz-x-tools">
        {tools.search&&<button type="button" className="yz-x-search" aria-label="搜索" aria-keyshortcuts="Control+K Meta+K"
          disabled={!tools.search.available} aria-describedby={!tools.search.available?headerReason:undefined}
          onClick={tools.search.available?tools.search.run:undefined}>
          <Icon name="search" size={13}/><span>搜索方案、作品、人物</span><kbd aria-hidden="true">Ctrl K</kbd>
        </button>}
        {tools.tasks&&<button type="button" className="yz-x-task-link" aria-label={tools.taskCount===undefined?'任务':'任务 '+tools.taskCount}
          disabled={!tools.tasks.available} aria-describedby={!tools.tasks.available?headerReason:undefined}
          onClick={tools.tasks.available?tools.tasks.run:undefined}>
          {!!tools.taskCount&&<i aria-hidden="true"/>}任务{tools.taskCount!==undefined?' '+tools.taskCount:''}
        </button>}
        {tools.notices&&<CommandButton command={tools.notices} label="通知" reasonId={headerReason}/>}
        <CommandButton command={tools.settings} label="设置" reasonId={headerReason}/>
        {tools.accountStatus&&<small>{tools.accountStatus}</small>}{tools.minimize}
        {toolsReason&&<small id={headerReason}>{toolsReason}</small>}
      </div>
    </header>
    <main hidden={visiblePage!=='workbench'} className="yz-x-main" style={{
      '--yz-x-tracks':tracks(layout.weights,standardIndices),
      '--yz-x-director-width':directorWidth,
    } as CSSProperties}>
      <div className="yz-x-deck">
        <div className="yz-x-deck-title">
          <fieldset className="yz-x-mode"><legend className="yz-x-visually-hidden">创作方式</legend>
            {(['single','series'] as const).map(mode=><label key={mode}>
              <input type="radio" name={id+'-mode'} value={mode} checked={surface.mode===mode}
                onChange={()=>surface.modeChange(mode)}/>{mode==='single'?'单张':'系列'}
            </label>)}
          </fieldset>
          <h1 data-yz-page-heading="workbench" ref={workbenchTitle} tabIndex={-1}>{surface.title}</h1><small>{surface.draftLabel}</small>
        </div>
        <div className="yz-x-toolbar yz-x-deck-actions">
          {surface.toolbar}
          {surface.actions?.draft&&<CommandButton command={surface.actions.draft} label="草稿" reasonId={id+'-workbench-reason'}/>}
          {surface.actions?.save&&<CommandButton command={surface.actions.save} label="保存方案" reasonId={id+'-workbench-reason'}/>}
          {surface.actions?.history&&<CommandButton command={surface.actions.history} label="历史" reasonId={id+'-workbench-reason'}/>}
          {toolbarReason&&<small className="yz-x-visually-hidden" id={id+'-workbench-reason'}>{toolbarReason}</small>}
          <details className="yz-x-workbench-tools" onKeyDown={event=>{
            if(event.key!=='Escape'||event.defaultPrevented||!event.currentTarget.open)return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.open=false;
            event.currentTarget.querySelector('summary')?.focus();
          }}>
            <summary>工具</summary>
            <div className="yz-x-workbench-menu">
          <select aria-label="界面主题" value={theme.value} onChange={event=>theme.set(event.target.value as typeof theme.value)}>
            <option value="system">跟随系统</option><option value="dark">深色</option><option value="light">浅色</option>
          </select>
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
          <CommandButton command={dock.preview} label="执行预览" reasonId={id+'-workbench-tools-reason'}/>
          <CommandButton command={dock.reverse} label="反推加工" reasonId={id+'-workbench-tools-reason'}/>
          {!tools.tasks&&<CommandButton command={dock.tasks} label="任务" reasonId={id+'-workbench-tools-reason'}/>}
          {extraToolsReason&&<small id={id+'-workbench-tools-reason'}>{extraToolsReason}</small>}
            </div>
          </details>
        </div>
      </div>
      {surface.mode==='series'&&surface.seriesTrack&&<div className="yz-x-series">{surface.seriesTrack}</div>}
      <div ref={grid} className="yz-x-grid" data-presentation={workspace?'professional':wide?'standard':'compact'}>
        {regionOrder.map(region=><RegionFrame key={region} id={id+'-'+region} region={region}
          visible={visiblePage==='workbench'&&visibleRegions.includes(region)&&(region!=='director'||sideBySide||compactDirectorOpen)}
          collapsed={!visibleRegions.includes(region)}
          docked={region==='director'&&!sideBySide}
          dockedOpen={compactDirectorOpen}
          toggleDocked={()=>setCompactDirectorOpen(value=>!value)}
          navigation={!workspace&&region===(wide?standardRegions[1]:compactRegion)&&
            (!wide||standardRegions.length!==regionOrder.length)
            ? <nav className="yz-x-nav yz-x-subnav" aria-label="工作台栏目">
              {rightRegions.map(item=><button type="button" key={item} data-yz-restore={item}
                aria-current={(!wide?compactRegion:undefined)===item?'page':undefined}
                onClick={()=>selectRegion(item)}>{layout.collapsed.includes(item)?'恢复':''}{regionNames[item]}</button>)}
            </nav> : undefined}
          slot={regions[region]} divider={divider(region)} focusLater={focusLater} returnToWorkbench={returnToWorkbench}
          canCollapse={wide&&region!=='director'&&standardRegions.length>2} onCollapse={()=>collapse(region)}/>)}
        {workspace&&<section className="yz-x-region yz-x-tool-space" data-workspace={workspace.id}
          aria-labelledby={id+'-tool-heading'}>
          <header className="yz-x-region-header">
            <h2 id={id+'-tool-heading'} ref={workspaceHeading} tabIndex={-1}>{workspace.title}</h2>
            <button type="button" onClick={workspace.close} aria-label={'关闭'+workspace.title}>返回</button>
          </header>
          <div className="yz-x-scroll yz-x-tool-content" key={workspace.id}>{workspace.content}</div>
        </section>}
      </div>
      <ExecutionDock dock={dock} id={id} generationKey={generationKey}/>
    </main>
    {hostedPages.filter(item=>mountedPages.has(item)).map(item=><HostedPage key={item} name={item}
      active={visiblePage===item} render={props.pages[item]} intent={entryPage===item?entryIntent??'browse':'browse'}
      onFocus={focusLater} returnToWorkbench={returnToWorkbench}/>)}
  </div>;
}

function blockedReason(...commands:(ExperienceCommand|undefined)[]){
  return [...new Set(commands.flatMap(command=>command&&!command.available?[command.reason]:[]))].join(' · ');
}

function ExecutionDock({dock,id,generationKey}:{dock:ExperienceShellProps['dock'];id:string;generationKey?:string}){
  const shooting=useRef<HTMLDetailsElement>(null);
  const shootingTrigger=useRef<HTMLElement>(null);
  const settings=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const controls=settings.current;
    function closeShootingOnSettings(event:Event){
      const target=event.target;
      if(target instanceof HTMLDetailsElement&&target.parentElement===controls&&target.open&&shooting.current){
        shooting.current.open=false;
      }
    }
    // Native details toggle does not bubble.
    controls?.addEventListener('toggle',closeShootingOnSettings,true);
    return ()=>controls?.removeEventListener('toggle',closeShootingOnSettings,true);
  },[]);
  const reasons=Object.entries(dock.execution).flatMap(([key,command])=>{
    if(command.available)return [];
    return [<p key={key} id={id+'-exec-'+key}>{key==='generate'?dock.generateLabel:executionLabels[key as 'prepare'|'pipeline']} · {command.reason}</p>];
  });
  const blockerTitle=blockedReason(dock.execution.generate,dock.execution.prepare,dock.execution.pipeline);
  return <footer className="yz-x-dock" role="region" aria-label="全局生成控制栏" onKeyDown={event=>{
    if(event.key!=='Escape'||event.defaultPrevented||!(event.target instanceof HTMLElement))return;
    const details=event.target.closest('details[open]');
    if(details?.parentElement!==settings.current)return;
    event.preventDefault();
    event.stopPropagation();
    (details as HTMLDetailsElement).open=false;
    details.querySelector('summary')?.focus();
  }}>
    <div className="yz-x-dock-primary">
      <div className="yz-x-dock-line">
      {dock.shooting&&<details className="yz-x-shooting" ref={shooting} onToggle={event=>{
        if(!event.currentTarget.open)return;
        const openSettings=settings.current?.querySelector<HTMLDetailsElement>(':scope > details[open]');
        if(openSettings)openSettings.open=false;
      }} onKeyDown={event=>{
        if(event.key!=='Escape'||!shooting.current?.open)return;
        event.preventDefault();
        event.stopPropagation();
        shooting.current.open=false;
        shootingTrigger.current?.focus();
      }}>
        <summary ref={shootingTrigger}>拍摄单</summary>
        {dock.shooting}
      </details>}
      <span className="yz-x-execution-scope" title={dock.summary??dock.scopeText}>{dock.summary??dock.scopeText}</span>
      <div ref={settings} className="yz-x-dock-controls">{dock.controls}</div>
      </div>
      {!!reasons.length&&<div className="yz-x-reasons" role="status" title={blockerTitle}>{reasons}</div>}
    </div>
    <div className="yz-x-actions yz-x-run-actions">
      <ExecutionAction command={dock.execution.prepare} label={executionLabels.prepare} description="只做所选加工" reasonId={id+'-exec-prepare'}/>
      <ExecutionAction command={dock.execution.pipeline} label={executionLabels.pipeline} description="加工完成后生成" reasonId={id+'-exec-pipeline'}/>
      <ExecutionAction command={dock.execution.generate} label={dock.generateLabel} description="用已选配置" reasonId={id+'-exec-generate'}
        id={id+'-generate-button'} keyShortcut={generationKey} primary/>
    </div>
  </footer>;
}

function ExecutionAction({command,label,description,reasonId,id,keyShortcut,primary}:{
  command:ExperienceCommand;label:string;description:string;reasonId:string;id?:string;keyShortcut?:string;primary?:boolean;
}){
  return <button type="button" className={primary?'yz-x-primary':undefined} id={id} aria-keyshortcuts={keyShortcut}
    aria-label={label} disabled={!command.available} aria-describedby={!command.available?reasonId:undefined}
    title={command.available?description:command.reason} onClick={command.available?command.run:undefined}>
    <strong>{label}</strong><span aria-hidden="true">{description}</span>
  </button>;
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
  id,region,visible,collapsed,docked,dockedOpen,toggleDocked,navigation,slot,divider,focusLater,returnToWorkbench,canCollapse,onCollapse,
}:{
  id:string;region:WorkbenchRegion;visible:boolean;collapsed:boolean;
  docked:boolean;dockedOpen:boolean;toggleDocked():void;navigation?:ReactNode;
  slot:ExperienceShellProps['regions'][WorkbenchRegion];divider?:ReactNode;
  focusLater:FocusLater;returnToWorkbench():void;canCollapse:boolean;onCollapse():void;
}){
  const [scrollHost,setScrollHost]=useState<HTMLDivElement|null>(null);
  const scrollPosition=useRef(0);
  useLayoutEffect(()=>{
    if(visible&&scrollHost)scrollHost.scrollTop=scrollPosition.current;
  },[scrollHost,visible]);
  const context=useMemo(()=>surfaceContext(region,visible,false,'browse',()=>scrollHost,
    '[data-yz-heading="'+region+'"]',focusLater,returnToWorkbench),[region,visible,scrollHost,focusLater,returnToWorkbench]);
  const {content}=scrollHost?slot(context):{content:null};
  return <section className="yz-x-region" aria-labelledby={id} hidden={collapsed} data-yz-region={region}>
    {navigation}
    <div className="yz-x-region-header">
      <h2 id={id} data-yz-heading={region} tabIndex={-1}>{regionNames[region]}</h2>
      <div className="yz-x-actions">
        <button type="button" hidden={!canCollapse} aria-label={'折叠'+regionNames[region]} onClick={onCollapse}>−</button>
        {docked&&<button type="button" aria-controls={id+'-body'} aria-expanded={dockedOpen}
          onClick={toggleDocked}>{dockedOpen?'收起导演':'打开导演'}</button>}
      </div>
    </div>
    <div id={id+'-body'} hidden={docked&&!dockedOpen} className="yz-x-frame" style={{'--yz-x-space-tracks':'minmax(0,1fr)'} as CSSProperties}>
      <div ref={setScrollHost} className="yz-x-scroll" onScroll={event=>{
        if(visible)scrollPosition.current=event.currentTarget.scrollTop;
      }}>{content}</div>
    </div>
    {divider}
  </section>;
}
