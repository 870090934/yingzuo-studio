import {useEffect,useRef,useState} from 'react';
import {artFamilies, artFusions, artModes, artOptions, artPreset, artPresetOptions, artPresets, artVariables,
  type ArtFamily, type ArtMode, type ArtPreset} from '../shared/art-style/catalog';
import {artChoices, artContextIssue, artLayerVariables, artNeedsApproval, artProtection, artSemanticTarget, artTargetLabel, artTargets,
  makeArtStyleBlock, newArtChoice, previewArtStyle, targetsForMode, type ArtAdoption, type ArtChoice,
  type ArtContext, type ArtEntryId, type ArtLayer, type ArtTarget} from '../shared/art-style/recipe';
import {draftSignature} from '../shared/draft-comparison';
import type {ParameterBlock} from '../shared/parameter-blocks';

type Props = {
  locatePreset?:string;
  adoption?: ArtAdoption;
  context: ArtContext;
  onApply: (block:ParameterBlock) => void | Promise<void>;
  onRemove?: () => void | Promise<void>;
};
const entryNames = {primary:'主技法',aux1:'辅助技法一',aux2:'辅助技法二'} as const;
const none:ArtTarget={kind:'full'};

export function ArtStyleEditor({adoption,context,locatePreset,onApply,onRemove}:Props) {
  const targets=artTargets(context);
  const [choice,setChoice]=useState<ArtChoice>(()=>adoption?.choice??newArtChoice(artPresets[0]!,'background',{kind:'background'}));
  const [family,setFamily]=useState<ArtFamily|''>('');
  const [query,setQuery]=useState('');
  const [areaNames,setAreaNames]=useState<Partial<Record<ArtEntryId,string>>>({});
  const [visible,setVisible]=useState<'catalog'|'edit'|'preview'>(locatePreset?'catalog':'edit');
  const located=useRef<HTMLButtonElement>(null);
  useEffect(()=>{located.current?.focus();},[locatePreset]);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const preview=previewArtStyle(choice);
  const targetIssue=artContextIssue(choice,context);
  const norm=query.toLowerCase().trim();
  const items=artPresets.filter(item=>(!family||item.family===family)&&[item.name,item.origin,item.observation,artFamilies[item.family]]
    .some(term=>term?.toLowerCase().includes(norm)));
  const primary=artPreset(choice.primary.preset)!;
  const stale=Object.keys({...choice.winners,...choice.locks}).filter(key=>!preview.rows.some(row=>row.key===key));
  function updateLayer(id:ArtEntryId,layer:ArtLayer) {
    setChoice(previous=>id==='primary'?{...previous,primary:layer}:{...previous,auxiliaries:{...previous.auxiliaries,[id]:layer}});
  }
  function choosePreset(preset:ArtPreset) {
    const mode=preset.modes.includes(choice.mode)?choice.mode:preset.modes[0]!;
    const available=targetsForMode(targets,mode);
    const target=available.find(target=>draftSignature(target)===draftSignature(choice.primary.target))??
      (mode==='overlay'&&['ornament','collage','eastern'].includes(preset.family)?available.find(t=>t.kind==='ornament'):undefined)??available[0]??none;
    setChoice({...choice,mode,primary:{preset:preset.id,target,picks:{}}});
    setVisible('edit');
  }
  function changeMode(mode:ArtMode) {
    const options=targetsForMode(targets,mode);
    const target=options.find(target=>draftSignature(target)===draftSignature(choice.primary.target))??options[0]??none;
    setChoice({...choice,mode,primary:{...choice.primary,target}});
  }
  function addOrChange(id:'aux1'|'aux2',value:string) {
    if (!value) {
      const auxiliaries={...choice.auxiliaries};
      delete auxiliaries[id];
      setChoice({...choice,auxiliaries});
      return;
    }
    const options=targetsForMode(targets,choice.mode,true);
    const old=choice.auxiliaries[id]?.target;
    const target=old??options.find(target=>target.kind==='background')??options[0]??none;
    updateLayer(id,{preset:value,target,picks:{}});
  }
  async function save(action:()=>void|Promise<void>) {
    if(saving) return;
    setSaving(true);setError('');
    try {await action();} catch (reason) {setError((reason as Error).message);} finally {setSaving(false);}
  }
  function renderLayer(id:ArtEntryId,layer:ArtLayer) {
    const preset=artPreset(layer.preset)!;
    const borrowing=id!=='primary'&&choice.fusion==='property-borrow';
    const available=targetsForMode([...targets,...(layer.target.kind==='area'?[layer.target]:[])],choice.mode,id!=='primary');
    const semantic=artSemanticTarget(areaNames[id]??'',context);
    const mayName=!!context.baseId&&(choice.mode==='local'||choice.mode==='overlay'||choice.mode==='full'&&id!=='primary');
    const targetValue=draftSignature(layer.target);
    const found=available.some(target=>draftSignature(target)===targetValue);
    return <fieldset key={id} className="art-layer"><legend>{entryNames[id]} · {preset.name}</legend>
      <label>作用范围<select aria-label={entryNames[id]+'作用范围'} value={found?targetValue:''} onChange={event=>{
        const target=available.find(item=>draftSignature(item)===event.target.value);
        if(target)updateLayer(id,{...layer,target});
      }}>
        <option value="" disabled>请选择当前对象或区域</option>
        {available.map(target=><option key={draftSignature(target)} value={draftSignature(target)}>{artTargetLabel(target)}</option>)}
      </select></label>
      {mayName&&<div className="art-fields"><label>底图上已有的非人物区域<input maxLength={80}
        value={areaNames[id]??''} placeholder="例如右侧墙面" onChange={event=>setAreaNames({...areaNames,[id]:event.target.value})}/></label>
        <button type="button" className="button small" disabled={!semantic} onClick={()=>{if(semantic)updateLayer(id,{...layer,target:semantic});}}>
         绑定已确认区域
        </button></div>}
      {!available.length&&<p className="muted">可选当前样片中的非人物区域、已采用的场景物件或当前人物部位。</p>}
      <p className="muted">{preset.observation}</p>
      <div className="art-fields">{artLayerVariables(preset,choice,id!=='primary').map(variable=>{
        const options=artPresetOptions(preset,variable);
        const item=layer.picks[variable];
        return <label key={variable}>{artVariables[variable]}<select value={item===null?'omit':item??'inherit'}
          onChange={event=>{
            const chosen=event.target.value, picks={...layer.picks};
            if(chosen==='inherit')delete picks[variable];
            else picks[variable]=chosen==='omit'?null:chosen;
            updateLayer(id,{...layer,picks});
          }}>
          <option value="inherit">{borrowing?'未借用':'沿用 · '+options[preset.picks[variable]!]}</option>
          <option value="omit">省略</option>
          {Object.entries(options).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>;
      })}</div>
    </fieldset>;
  }
  return <div className="art-editor">
    <nav className="art-nav" aria-label="艺术表现分区">
      {([[ 'catalog','风格库'],['edit','技法与范围'],['preview','正文与裁决']] as const).map(([id,label])=>
        <button type="button" key={id} aria-pressed={visible===id} className="button small" onClick={()=>setVisible(id)}>{label}</button>)}
    </nav>
    <div className="art-layout" data-visible={visible}>
      <section data-panel="catalog" aria-label="艺术家族">
        <label>艺术家族<select value={family} onChange={event=>setFamily(event.target.value as typeof family)}>
          <option value="">全部家族</option>
          {Object.entries(artFamilies).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>搜索技法<input value={query} placeholder="名称、视觉特征或 AS 编号" onChange={event=>setQuery(event.target.value)}/></label>
        <div className="art-cards">{items.map(item=><button type="button" className="button art-card" key={item.id} ref={item.id===locatePreset?located:undefined}
          aria-pressed={item.id===primary.id} onClick={()=>choosePreset(item)}>
          <strong>{item.name}</strong><small>{artFamilies[item.family]}{item.origin?' · '+item.origin:''}</small>
        </button>)}{!items.length&&<p className="muted">没有符合条件的技法</p>}</div>
      </section>
      <section data-panel="edit" aria-label="技法与保护范围">
        <div className="art-fields">
          <label>应用模式<select value={choice.mode} onChange={event=>changeMode(event.target.value as ArtMode)}>
            {Object.entries(artModes).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
          <label>融合方式<select value={choice.fusion} onChange={event=>setChoice({...choice,fusion:event.target.value as ArtChoice['fusion']})}>
            {Object.entries(artFusions).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
        </div>
        {renderLayer('primary',choice.primary)}
        {(['aux1','aux2'] as const).map(id=><div key={id}>
          <label>{entryNames[id]}<select aria-label={entryNames[id]} value={choice.auxiliaries[id]?.preset??''} onChange={event=>addOrChange(id,event.target.value)}>
            <option value="">无</option>
            {artPresets.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          {choice.auxiliaries[id]&&renderLayer(id,choice.auxiliaries[id]!)}
        </div>)}
        <fieldset className="art-layer"><legend>附加保护范围</legend>
          <div className="art-protect">{Object.entries(artProtection).map(([id,label])=>{
            const key=id as ArtChoice['protect'][number];
            return <label key={id}><input type="checkbox" checked={choice.protect.includes(key)} onChange={event=>
              setChoice({...choice,protect:event.target.checked?[...choice.protect,key]:choice.protect.filter(item=>item!==key)})}/>{label}</label>;
          })}</div>
          <p className="muted">保留人物身份、结构、妆服和原有画幅。作用区以当前画面的语义目标表达。</p>
        </fieldset>
      </section>
      <section data-panel="preview" aria-label="正文与裁决">
        <label>正文长度<select value={choice.compact?'compact':'full'} onChange={event=>setChoice({...choice,compact:event.target.value==='compact'})}>
          <option value="full">完整</option><option value="compact">精简</option>
        </select></label>
        {artNeedsApproval(choice)&&<p className="art-note">生成时会确认当前指定的转译范围。</p>}
        <div aria-live="polite" className="art-result">
          {targetIssue&&<p role="status">{targetIssue}</p>}
          {preview.issues.length?preview.issues.map(issue=><p key={issue}>{issue}</p>):<p>{choice.compact?preview.short:preview.full}</p>}
        </div>
        <details open={preview.issues.length>0||undefined}>
          <summary>属性来源与锁定</summary>
          {preview.rows.map(row=><div className="art-row" key={row.key}>
            <span>{artTargetLabel(row.target)} · {artVariables[row.variable]}</span>
            {row.candidates.length>1||choice.winners[row.key]?<select aria-label={artVariables[row.variable]+'来源'}
              value={choice.winners[row.key]??''} onChange={event=>{
                const winners={...choice.winners};
                if(event.target.value)winners[row.key]=event.target.value as ArtEntryId;
                else delete winners[row.key];
                setChoice({...choice,winners});
              }}>
                <option value="">自动 · 相同值合并</option>
                {row.candidates.map(item=><option key={item.entry} value={item.entry}>{entryNames[item.entry]} · {artOptions[row.variable]?.[item.value]??item.value}</option>)}
              </select>:<small>{entryNames[row.candidates[0]!.entry]}</small>}
            <label><input type="checkbox" checked={Object.hasOwn(choice.locks,row.key)} disabled={!row.value&&!choice.locks[row.key]} onChange={event=>{
              const locks={...choice.locks};
              if(event.target.checked&&row.value)locks[row.key]=row.value;else delete locks[row.key];
              setChoice({...choice,locks});
            }}/>锁定</label>
          </div>)}
          {stale.length>0&&<button type="button" className="button small" onClick={()=>
            setChoice({...choice,winners:Object.fromEntries(Object.entries(choice.winners).filter(([key])=>!stale.includes(key))),
              locks:Object.fromEntries(Object.entries(choice.locks).filter(([key])=>!stale.includes(key)))})}>解除失效范围的锁定与裁决</button>}
        </details>
      </section>
    </div>
    <footer className="art-actions">
      {error&&<p role="alert">{error}</p>}
      {onRemove&&<button type="button" className="button" disabled={saving} onClick={()=>void save(onRemove)}>移除本次艺术表现</button>}
      <button type="button" className="button primary" disabled={saving||!!targetIssue||!!preview.issues.length}
        onClick={()=>void save(()=>onApply(makeArtStyleBlock(choice)))}>采用艺术表现</button>
    </footer>
  </div>;
}
