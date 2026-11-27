import {useId,useState,type ReactNode} from 'react';
import type {WorkbenchDraft} from '../../shared/types';
import {ART_STYLE_ID} from '../../shared/art-style/catalog';
import {workspaceParameterLibraries} from '../../shared/parameter-catalog';
import {CommandButton} from './controls';
import type {ExperienceCommand} from './contract';
import {ExperienceTabs} from './ExperienceTabs';

type EditorTab='recipe'|'modification'|'preview';

export function ExperienceEditor({expanded,recipe,modification,preview,draft,onReviewOwner}:{
  expanded:boolean;recipe:ReactNode;modification:ReactNode;preview:ExperienceCommand;
  draft?:WorkbenchDraft;
  onReviewOwner?:(id:string)=>void;
}) {
  const [tab,setTab]=useState<EditorTab>('recipe');
  const reasonId=useId();
  const automatic=draft?.inputs?.parameters??[];
  const previewControls=<div className="yz-x-editor-preview">
    <p>按当前草稿核对预计使用的正文长度、画幅和有序参考。</p>
    <CommandButton command={preview} label="查看当前执行预检" reasonId={reasonId}/>
    {!preview.available&&<p id={reasonId} role="status">{preview.reason}</p>}
  </div>;
  return <div className="yz-x-editor" data-expanded={expanded}>
    <div className="yz-x-editor-main">
      <ExperienceTabs<EditorTab> label="创作编辑方式" value={tab} onChange={setTab} tabs={[
        {id:'recipe',label:'画面配方',content:<>
          {recipe}
          {automatic.length>0&&<details className="yz-x-inspector" aria-label="本次已采用的参数正文">
            <summary>本次已采用的参数正文 · {automatic.length} 组</summary>
            {automatic.map(block=><details key={block.id}>
              <summary>{block.name}</summary>
              <pre className="prompt-record">{block.text||'此配置没有单独记录的正文。'}</pre>
              {onReviewOwner&&(block.id===ART_STYLE_ID||Object.hasOwn(workspaceParameterLibraries,block.id))&&
                <button type="button" className="button small" onClick={()=>onReviewOwner(block.id)}>
                核对{block.name}配置
              </button>}
            </details>)}
          </details>}
        </>},
        {id:'modification',label:'修改要求',content:modification},
        {id:'preview',label:'执行预览',content:previewControls},
      ]}/>
    </div>
    {expanded&&<aside className="yz-x-inspector" aria-label="编辑与执行">
      <h3>创作记录</h3>
      <p>已完成任务的归档参数和提示词从「作品／任务」查看。</p>
      <p>实际提交的正文和图像按原任务核对。通道未提供回执时，送达状态为未知。</p>
    </aside>}
  </div>;
}
