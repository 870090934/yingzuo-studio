import {assetItems,generationModels,people,referenceItems} from './studio-data';
import {mediaFor} from './studio-workflows';
import {Button,Switch} from './studio-ui';

const otherReferences=referenceItems.filter(row=>row.group==='其他参考');
const otherAssets=assetItems.filter(row=>row.category==='图片素材');
const referenceGroups=[
  {key:'identity',label:'人物卡',group:'人物卡'},
  {key:'sample',label:'样片参考',group:'样片'},
  {key:'processed',label:'加工参考',group:'加工参考'},
];

function executionSummary(plan){
  return [plan.model,plan.resolution,plan.ratio,plan.count+' 张'].join(' · ');
}
function promptCount(plan){
  const texts=plan.perShot?.map(shot=>shot.text)??[plan.text];
  return texts.reduce((count,text)=>count+[...(text??'')].length,0);
}
export function ShootingSummary({plan}){
  const names=plan.visualRows?.filter(row=>row.group==='人物卡').map(row=>row.name.replace(/^人物卡 · /,''))??[];
  const references=plan.photos.length-names.length-(plan.kind==='局部修改'?1:0);
  return <span className="dock-extra">
    {names.length?names.join('、')+' / ':''}参考 {references} / {promptCount(plan)?'正文已选':'无参与正文'} / {executionSummary(plan)}
  </span>;
}

function SheetRow({title,description,status,include,onChange}){
  return <div className="shooting-row" data-excluded={include===false||undefined}>
    <span>{title}</span>
    <span className="shooting-description">{description}</span>
    <small>{status}</small>
    {onChange&&<Switch ariaLabel={title+'参与生图（拍摄单）'} checked={include}
      onChange={event=>onChange(event.currentTarget.checked)}/>}
  </div>;
}
function OtherReferences({studio,rows,patch,act}){
  const {usedReferences,usedAssets,workflow}=studio;
  const links=workflow.linkedReferences.filter(row=>!row.group||row.group==='其他参考');
  const items=[
    ...links.map(row=>({
      ...row,name:workflow.localSources.find(item=>item.id===row.media)?.label||mediaFor(row.media)?.label,
      update:include=>act({type:'reference-include',id:row.id,include}),
    })).filter(row=>row.name),
    ...[['usedReferences',otherReferences,usedReferences],['usedAssets',otherAssets,usedAssets]].flatMap(([key,catalog,selected])=>
      catalog.map(row=>({...row,include:selected.includes(row.id),
        update:include=>patch({[key]:include?[...selected,row.id]:selected.filter(id=>id!==row.id)})}))),
  ];
  return <details className="shooting-other">
    <summary><span>其他参考</span><span className="shooting-description">{rows.map(row=>row.name).join('、')||'未选'}</span>
      <small>{rows.length} 张</small></summary>
    <div className="shooting-choices">{items.map(row=><SheetRow key={row.id} title={row.name}
      status={row.include?'参与':'排除'} include={row.include} onChange={row.update}/>)}</div>
  </details>;
}
export function ShootingSheet({studio,plan,patch,act,openSettings,openPreflight}){
  const rows=plan.visualRows??[];
  const retouch=plan.kind==='局部修改';
  const n=promptCount(plan);
  const person=people.find(row=>row.id===(studio.appliedPerson||studio.person));
  const nameFor=id=>studio.workflow.localSources.find(row=>row.id===id)?.label||mediaFor(id)?.label||id;
  const model=generationModels.find(row=>row.label===plan.model);
  return <section className="dock-details" id="shooting-sheet" aria-labelledby="shooting-title">
    <header className="shooting-head"><h2 id="shooting-title">拍摄单 · 本次拟发送内容</h2>
      <p>开关与各栏同步。当前为离线预检。</p></header>
    {retouch?<div className="shooting-inputs">
      <SheetRow title="唯一底图" description={nameFor(plan.photos[0])} status="必需"/>
      <SheetRow title="修改参考" description={plan.photos.slice(1).map(nameFor).join('、')||'未选'} status={(plan.photos.length-1)+' 张'}/>
      <SheetRow title="修改要求" description={plan.text||'未填写'} status={n+' 字'}/>
    </div>:<div className="shooting-inputs">
      {referenceGroups.map(({key,label,group})=>{
        const selected=rows.filter(row=>row.group===group);
        const include=studio.referenceMask[key];
        const description=(key==='identity'&&studio.referenceSelection.identity?person?.name:selected.map(row=>row.name).join('、'))||
          (include?'未选':'本轮不带入');
        return <SheetRow key={key} title={label} description={description} status={include?selected.length+' 张':'已排除'}
          include={include} onChange={checked=>patch({referenceMask:{...studio.referenceMask,[key]:checked}})}/>;
      })}
      <OtherReferences {...{studio,patch,act}} rows={rows.filter(row=>!referenceGroups.some(({group})=>row.group===group))}/>
      <SheetRow title="提示词" description={plan.perShot?'系列本轮 '+plan.perShot.length+' 镜正文':'当前草稿正文'}
        status={studio.promptIncluded?n+' 字':'已排除'} include={studio.promptIncluded} onChange={promptIncluded=>patch({promptIncluded})}/>
    </div>}
    <dl className="shooting-settings">
      {!!plan.preserve?.length&&<div><dt>明确保留</dt><dd>{plan.preserve.join('、')}</dd></div>}
      {plan.semantic&&<div><dt>专业参数</dt><dd>{plan.semantic}{plan.palette?' · 已采用语义色板':''}</dd></div>}
      <div><dt>执行设置</dt><dd>{executionSummary(plan)}</dd></div>
    </dl>
    <footer className="shooting-footer"><span aria-live="polite">视觉输入 {plan.photos.length}{model?' / '+model.maxImages:''} 张</span>
      <div><Button className="studio-control" onClick={openSettings}>模型与快速配方</Button>
        <Button className="studio-control" onClick={openPreflight}>执行预检</Button></div>
    </footer>
  </section>;
}
