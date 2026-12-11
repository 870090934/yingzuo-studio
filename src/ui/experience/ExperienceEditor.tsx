import {useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import type {WorkbenchDraft} from '../../shared/types';
import {ART_STYLE_ID} from '../../shared/art-style/catalog';
import {workspaceParameterLibraries} from '../../shared/parameter-catalog';
import {CommandButton} from './controls';
import type {ExperienceCommand} from './contract';
import {ExperienceTabs} from './ExperienceTabs';
import './editor-parity.css';

type EditorTab='recipe'|'modification'|'preview';
const tabNames:Record<EditorTab,string>={recipe:'提示词',modification:'修改要求',preview:'执行预览'};

export function ExperienceEditor({expanded,recipe,preserve,modification,preview,draft,onReviewOwner,
  recipeParticipation,recipeActions,recipeDetails,editableDraft,originalReverse,openDraft}:{
  expanded:boolean;recipe:ReactNode;modification:ReactNode;preview:ExperienceCommand;
  preserve?:ReactNode;
  draft?:WorkbenchDraft;
  onReviewOwner?:(id:string)=>void;
  recipeParticipation?:ReactNode;
  recipeActions?:ReactNode;
  recipeDetails?:ReactNode;
  editableDraft?:WorkbenchDraft;
  originalReverse?:{text:string;jobId:string};
  openDraft?:()=>void;
}) {
  const [tab,setTab]=useState<EditorTab>('recipe');
  const [annotations,setAnnotations]=useState(true);
  const [navigation,setNavigation]=useState<{owner?:string}>();
  const main=useRef<HTMLDivElement>(null);
  const blockPanels=useRef(new Map<string,HTMLDetailsElement>());
  const reasonId=useId();
  const state=editableDraft??draft;
  const automatic=state?.inputs?.parameters??[];
  const origin=state?.promptEdited?'手写／编辑正文':state?.promptSourceId?'来自当前样片的反推':'历史正文 · 来源未记录';
  const text=state?.prompt??'';
  const hasText=!!text.trim();
  const scope=state?.batch==='series'&&state.storyboard?'系列工作台':'单张工作台';

  useLayoutEffect(()=>{
    if(!navigation)return;
    if(navigation.owner){
      const panel=blockPanels.current.get(navigation.owner);
      if(panel){
        panel.open=true;
        panel.querySelector('summary')?.focus();
      }
    }else{
      main.current?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus();
    }
    setNavigation(undefined);
  },[navigation]);

  function navigate(target:EditorTab,owner?:string){
    setTab(target);
    setNavigation({owner});
  }

  const previewControls=<div className="yz-x-editor-preview">
    <CommandButton command={preview} label="查看当前执行预检" reasonId={reasonId}/>
    {!preview.available&&<p id={reasonId} role="status">{preview.reason}</p>}
  </div>;
  return <div className="yz-x-editor" data-expanded={expanded}>
    {expanded&&<nav className="yz-editor-rail" aria-label="创作编辑导航">
      <h3>正文导航</h3>
      {(['recipe','modification','preview'] as const).map(target=>
        <button type="button" key={target} aria-current={tab===target?'true':undefined}
          onClick={()=>navigate(target)}>{tabNames[target]}</button>)}
      {automatic.length>0&&<div className="yz-editor-rail-owners">
        <h4>已采用的专业参数</h4>
        {automatic.map(block=><button type="button" key={block.id}
          onClick={()=>navigate('recipe',block.id)}>{block.name}</button>)}
      </div>}
      {openDraft&&<button type="button" onClick={openDraft}>创作草稿</button>}
    </nav>}
    <div className="yz-x-editor-main" ref={main}>
      {expanded&&<h3 className="yz-editor-section-title">提示词正文</h3>}
      <ExperienceTabs<EditorTab> label="创作编辑方式" value={tab} onChange={setTab} tabs={[
        {id:'recipe',label:'提示词',content:<>
          <div className="yz-editor-meta">
            <div><strong>{scope}</strong>{annotations&&hasText&&<small>{origin}</small>}</div>
            <div><label className="yz-editor-source-toggle">
              <span>标注来源</span><input type="checkbox" role="switch" checked={annotations}
                onChange={event=>setAnnotations(event.currentTarget.checked)}/>
            </label>{recipeParticipation}</div>
          </div>
          <div className="yz-editor-recipe" data-annotations={annotations}>
            {recipe}
            {recipeActions&&<div className="yz-editor-recipe-actions">{recipeActions}</div>}
          </div>
          {automatic.length>0&&<section className="yz-editor-automatic" aria-label="本次已采用的参数正文">
            {automatic.map(block=><details key={block.id} ref={element=>{
              if(element)blockPanels.current.set(block.id,element);
              else blockPanels.current.delete(block.id);
            }}>
              <summary>{block.name}</summary>
              <pre className="prompt-record">{block.text||'此配置没有单独记录的正文。'}</pre>
              {onReviewOwner&&(block.id===ART_STYLE_ID||Object.hasOwn(workspaceParameterLibraries,block.id))&&
                <button type="button" className="button small" onClick={()=>onReviewOwner(block.id)}>
                  核对{block.name}配置
                </button>}
            </details>)}
          </section>}
        </>},
        {id:'modification',label:'修改要求',content:<div className="yz-editor-modification">{modification}</div>},
        {id:'preview',label:'执行预览',content:<div className="yz-editor-execution">{previewControls}</div>},
      ]}/>
      {preserve&&<div className="yz-x-preserve">{preserve}</div>}
      <div className="yz-editor-foot">
        <span>换样片时手写正文保留</span>
        {originalReverse&&<details><summary>原反推正文</summary>
          <p>原任务 {originalReverse.jobId}</p>
          <pre className="prompt-record">{originalReverse.text}</pre>
        </details>}
      </div>
      {tab==='recipe'&&recipeDetails&&<div className="yz-editor-details">{recipeDetails}</div>}
    </div>
    {expanded&&<aside className="yz-editor-inspect" aria-label="执行预览与差异">
      <h3>执行预览与差异</h3>
      <button type="button" onClick={()=>navigate('preview')}>查看执行预览</button>
      <dl>
        <div><dt>本轮范围</dt><dd>{scope}</dd></div>
        <div><dt>当前正文</dt><dd>{hasText?[...text].length+' 字':'未填写'}</dd></div>
        <div><dt>专业配置</dt><dd>{automatic.length?automatic.map(block=>block.name).join('、'):'未采用'}</dd></div>
      </dl>
      <p>冻结正文与实际通道回执在原作品或任务中查看。</p>
    </aside>}
  </div>;
}
