import {useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ExperienceShell,type ExperienceShellProps,type ExperienceTheme} from '../../../src/ui/experience';
import '../../../src/ui/experience/experience.css';

declare global {
  interface Window {
    experienceProof:{
      calls:string[];
      routes:string[];
      scopeWrites:string[];
      bindAssets():void;
      changeWidth(width:number):void;
    };
  }
}
const calls:string[]=[],routes:string[]=[],scopeWrites:string[]=[];
const bridge=window.experienceProof={calls,routes,scopeWrites,bindAssets:()=>{},changeWidth:(_width:number)=>{}};
const command=(name:string)=>({available:true as const,run:()=>{calls.push(name);}});

function Probe({label,context}:{label:string;context:Parameters<ExperienceShellProps['regions']['editor']>[0]}){
  const host=useRef<HTMLParagraphElement>(null);
  useLayoutEffect(()=>{
    const node=context.getScrollHost();
    host.current?.setAttribute('data-scroll-host',node?.className??'missing');
  },[context]);
  return <p ref={host}>{label} · {context.entryIntent} · {context.visible?'可见':'隐藏'}</p>;
}

function Fixture(){
  const [theme,setTheme]=useState<ExperienceTheme>('dark');
  const [mode,setMode]=useState<'single'|'series'>('single');
  const [entry,setEntry]=useState<ExperienceShellProps['pageEntry']>();
  const [width,setWidth]=useState<number>();
  const [note,setNote]=useState('北窗自然光');
  const [filter,setFilter]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  bridge.bindAssets=()=>setEntry({page:'assets',intent:'pickForWorkbench'});
  bridge.changeWidth=width=>setWidth(width);
  const regions:ExperienceShellProps['regions']={
    director:()=>({content:<label>导演输入<textarea/></label>,left:<p>会话</p>,right:<p>建议</p>}),
    references:()=>({content:<><label>参考筛选<input value={filter} onChange={event=>setFilter(event.target.value)}/></label>
      <button type="button" onClick={event=>setEntry({page:'assets',intent:'pickForWorkbench',origin:event.currentTarget})}>选择原素材</button></>,left:<p>来源</p>,right:<p>详情</p>}),
    config:()=>({content:<p>专业现值</p>,left:<p>方案</p>,right:<p>参数</p>}),
    editor:context=>({content:<><label>现有正文<textarea value={note} onChange={event=>setNote(event.target.value)}/></label><Probe label="编辑区域" context={context}/></>,left:<p>段落</p>,right:<p>执行预览</p>}),
    works:()=>({content:<p>原历史任务</p>,left:<p>导航</p>,right:<p>冻结</p>}),
  };
  return <div style={{width,maxWidth:'100%'}}>
    <ExperienceShell theme={{value:theme,set:setTheme}}
      surface={{title:'创作工作台',mode,modeChange:setMode,draftLabel:'隔离组件验证',
        seriesTrack:<div aria-label="原分镜轨道">沿 App 提供</div>}}
      regions={regions} pages={{
        libraries:context=><Probe label="原专业浏览" context={context}/>,
        characters:context=><Probe label="原人物选择" context={context}/>,
        assets:context=><><Probe label="原资产选择" context={context}/><button type="button" onClick={context.returnToWorkbench}>返回创作</button></>,
      }}
      tools={{settings:command('settings'),search:{available:false,reason:'已授权索引尚未接入'}}}
      dock={{scopeText:'示例显示范围',generateLabel:mode==='series'?'拍一套':'生成',
        execution:{prepare:command('prepare'),pipeline:mode==='series'?{available:false,reason:'分镜先完成加工'}:command('pipeline'),generate:command('generate')},
        tasks:command('tasks'),preview:command('preview'),
        reverse:{available:true,run:()=>{calls.push('reverse.open');dialog.current?.showModal();}},
      }}
      layoutPreferences={{
        read:scope=>JSON.parse(sessionStorage.getItem('isolated-' + scope)??'null')??undefined,
        save:(scope,layout)=>{scopeWrites.push(scope);sessionStorage.setItem('isolated-'+scope,JSON.stringify(layout));},
      }}
      pageEntry={entry} onPageChange={page=>{routes.push(page);if(page==='workbench')setEntry(undefined);}}
    />
    <dialog aria-label="分类反推原入口" ref={dialog}><button type="button" onClick={()=>dialog.current?.close()}>关闭</button></dialog>
  </div>;
}

const app=document.getElementById('app');
if(!app)throw Error('隔离入口未挂载');
createRoot(app).render(<Fixture/>);
