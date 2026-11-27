import {useState} from 'react';
import {ACTIVE_STATUSES} from '../../shared/domain';
import type {AssetMeta,Job,Template} from '../../shared/types';
import {dateLabel} from '../api';
import {jobStatusNames} from '../jobDetails';

type TemplateMatch=Pick<Template,'id'|'kind'|'version'>;
const templateLabels:Record<Template['kind'],string>={
  body:'身材模板',continue:'继续创作模板',generation:'生图配方',reverse:'反推方案',
};

export function ExperienceSearch({assets,templates,onAsset,onTemplate}:{
  assets:readonly AssetMeta[];
  templates:readonly Template[];
  onAsset:(id:string)=>void;
  onTemplate:(template:TemplateMatch)=>void;
}) {
  const [query,setQuery]=useState('');
  const text=query.trim().toLocaleLowerCase();
  const match=(words:string[])=>words.some(word=>word.toLocaleLowerCase().includes(text));
  const matchingAssets=text?assets.filter(asset=>!asset.deletedAt&&
    match([asset.name,asset.collection,...asset.tags])):[];
  const matchingTemplates=text?templates.filter(template=>!template.deletedAt&&
    match([template.name,template.category,templateLabels[template.kind]])):[];
  return <section className="experience-activity">
    <label className="field"><span className="field-label">搜索本机资产或方案</span>
      <input type="text" role="searchbox" inputMode="search" value={query} onChange={event=>setQuery(event.target.value)} autoFocus/>
    </label>
    {text?<>
      <p role="status">找到 {matchingAssets.length} 项资产、{matchingTemplates.length} 项方案</p>
      {!!matchingAssets.length&&<><h3>资产</h3><ul>{matchingAssets.slice(0,30).map(asset=><li key={asset.id}>
        <button type="button" className="button" onClick={()=>onAsset(asset.id)}>{asset.name}</button>
      </li>)}</ul></>}
      {!!matchingTemplates.length&&<><h3>方案</h3><ul>{matchingTemplates.slice(0,30).map(template=><li key={template.id}>
        <button type="button" className="button" onClick={()=>onTemplate({id:template.id,kind:template.kind,version:template.version})}>
          {template.name} · {templateLabels[template.kind]} · v{template.version}
        </button>
      </li>)}</ul></>}
      {(matchingAssets.length>30||matchingTemplates.length>30)&&<small>每类最多显示 30 项，可缩小搜索范围。</small>}
    </>:<p>按名称、分类或素材关键词查找。</p>}
  </section>;
}

export function ExperienceNotices({jobs,onJob}:{
  jobs:readonly Job[];
  onJob:(id:string)=>void;
}) {
  const pending=jobs.filter(job=>job.status==='interrupted');
  const failures=jobs.filter(job=>job.status==='failed');
  const active=jobs.filter(job=>ACTIVE_STATUSES.has(job.status));
  const sections=[
    {label:'待核对',jobs:pending},
    {label:'失败',jobs:failures},
    {label:'进行中',jobs:active},
  ];
  return <section className="experience-activity">
    <p role="status">进行中 {active.length} · 待核对 {pending.length} · 失败 {failures.length}</p>
    {!sections.some(section=>section.jobs.length)&&<p>当前没有任务通知。</p>}
    {sections.filter(section=>section.jobs.length).map(section=><section key={section.label}>
      <h3>{section.label}</h3><ul>
        {section.jobs.sort((left,right)=>right.updatedAt-left.updatedAt).map(job=><li key={job.id}>
          <button type="button" className="button" onClick={()=>onJob(job.id)}>
            {job.stage||jobStatusNames[job.status]} · {dateLabel(job.updatedAt)}
            {job.hidden&&' · 已隐藏'}
          </button>
        </li>)}
      </ul>
    </section>)}
  </section>;
}
