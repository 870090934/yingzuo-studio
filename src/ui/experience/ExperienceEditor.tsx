import {useId,useState,type ReactNode} from 'react';
import {CommandButton} from './controls';
import type {ExperienceCommand} from './contract';
import {ExperienceTabs} from './ExperienceTabs';

type EditorTab='recipe'|'modification'|'preview';

export function ExperienceEditor({expanded,recipe,modification,preview}:{
  expanded:boolean;recipe:ReactNode;modification:ReactNode;preview:ExperienceCommand;
}) {
  const [tab,setTab]=useState<EditorTab>('recipe');
  const reasonId=useId();
  const previewControls=<div className="yz-x-editor-preview">
    <p>按当前草稿核对预计使用的正文长度、画幅和有序参考。</p>
    <CommandButton command={preview} label="查看当前执行预检" reasonId={reasonId}/>
    {!preview.available&&<p id={reasonId} role="status">{preview.reason}</p>}
  </div>;
  return <div className="yz-x-editor" data-expanded={expanded}>
    <div className="yz-x-editor-main">
      <ExperienceTabs<EditorTab> label="创作编辑方式" value={tab} onChange={setTab} tabs={[
        {id:'recipe',label:'画面配方',content:recipe},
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
