import {useId,useState} from 'react';
import type {AppState,CreateRequest,GenerationInputs} from '../../shared/types';
import type {ShotBudget} from '../../shared/prompt-budget';
import {EVOLINK_MODELS} from '../../shared/evolink';
import {projectShootingSheet,type ShootingRow} from '../../shared/shooting-sheet';
import {draftSignature} from '../../shared/draft-comparison';
import {PromptBudgetPanel} from '../global-creative-agent/PromptBudgetPanel';
import {providerName} from '../ProviderSwitch';
import './shooting-sheet-parity.css';

export interface ShootingSheetProps {
  state:Pick<AppState,'assets'|'cards'|'templates'|'creations'|'prefs'>;
  request:CreateRequest;
  ratioLabel?:string;
  revision:string;
  readBudget():Promise<ShotBudget[]>;
  onInputs?(patch:Partial<GenerationInputs>):void;
  onOpenSettings?():void;
  disabled?:boolean;
  sectionId?:string;
}

const processing=new Set<ShootingRow['id']>(['decompose','white','sketch']);

export function ShootingSheet({state,request,ratioLabel,revision,readBudget,onInputs,onOpenSettings,disabled,sectionId='shooting-sheet'}:ShootingSheetProps) {
  const view=projectShootingSheet(request,state);
  const basis=draftSignature([revision,request])??revision;
  const heading=useId(),budgetId=useId();
  const [preflight,setPreflight]=useState(false);
  const processed=view.rows.filter(item=>processing.has(item.id));
  const processedNames=processed.filter(item=>item.included).map(item=>item.title);
  const renderRow=(item:ShootingRow)=>{
    const mask=item.change;
    return <div className="shooting-row" key={item.id} data-excluded={item.included===false||undefined}>
      <span>{item.title}</span><span className="shooting-description">{item.description||'未填写'}</span>
      <small>{item.status}</small>
      {mask&&onInputs&&<input type="checkbox" role="switch" checked={item.included===true} disabled={disabled||item.disabled}
        aria-label={item.title+'参与生图（拍摄单）'}
        onChange={event=>onInputs({[mask]:event.currentTarget.checked})}/>}
    </div>;
  };
  const model=request.provider==='evolink'&&EVOLINK_MODELS.find(item=>item.id===request.evolink?.model);
  const settings=[
    request.provider&&providerName(request.provider),
    model&&model.label,
    model&&request.evolink?.resolution,
    request.ratio&&`${request.storyboard?'默认 ':''}${ratioLabel??(request.ratio==='auto'?'自动画幅':request.ratio)}`,
    view.count!==undefined&&`${view.count} ${request.storyboard?'镜':'张'}`,
  ].filter(Boolean).join(' · ');
  const preserve=[...view.preserve.identity.map(value=>'人物卡 · '+value),...view.preserve.reference.map(value=>'样片 · '+value)];
  return <section id={sectionId} className="dock-details yz-shooting-sheet" aria-labelledby={heading}>
    <header className="shooting-head"><h2 id={heading}>拍摄单 · 本次拟发送内容</h2>
      <p>{view.scope}{request.storyboard?' · 按当前镜序':''}{onInputs&&' · 开关与工作台同步'}</p>
    </header>
    <div className="shooting-inputs">{view.rows.map(item=>{
      if(item===processed[0])return <details className="shooting-processed" key="processed">
        <summary className="shooting-row"><span>加工参考</span>
          <span className="shooting-description">{processedNames.join('、')||'未选'}</span>
          <small>{processedNames.length?processedNames.length+' 项':'未选'}</small>
        </summary>
        <div className="shooting-choices">{processed.map(renderRow)}</div>
      </details>;
      return processing.has(item.id)?null:renderRow(item);
    })}</div>
    <dl className="shooting-settings">
      {!!preserve.length&&<div><dt>明确保留</dt><dd>{preserve.join('、')}</dd></div>}
      {!!view.configured.length&&<div><dt>专业参数</dt><dd>{view.configured.map(block=>block.name).join('、')}</dd></div>}
      <div><dt>执行设置</dt><dd>{settings||'待预检'}</dd></div>
    </dl>
    {view.shots.length>0&&<ol aria-label="拍摄单镜序">{view.shots.map(shot=><li key={shot.id}>{shot.purpose}</li>)}</ol>}
    <footer className="shooting-footer">
      <span>逐图顺序与计量见预检</span>
      <div>
        {onOpenSettings&&<button type="button" onClick={onOpenSettings}>模型与快速配方</button>}
        <button type="button" aria-expanded={preflight} aria-controls={budgetId}
          onClick={()=>setPreflight(value=>!value)}>执行预检</button>
      </div>
    </footer>
    <div id={budgetId} hidden={!preflight}>
      {preflight&&<PromptBudgetPanel revision={basis} read={readBudget} initialRead/>}
    </div>
  </section>;
}
