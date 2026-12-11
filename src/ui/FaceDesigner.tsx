import {useState} from 'react';
import type {AppState,CreateRequest,ModificationReference,Ratio} from '../shared/types';
import type {ParameterBlock} from '../shared/parameter-blocks';
import {FACE_ID,combineMakeupBlocks,faceCandidateBlock,faceStylingSuggestions,isFaceCandidate} from '../shared/face-morphology';
import {makeSnapshot,generationPrompt} from '../shared/domain';
import type {Values} from '../shared/configurator';
import {workspaceParameterLibraries} from '../shared/parameter-catalog';
import {makeupLibraryId} from '../shared/makeup-styling';
import {AssetImage,Field,Icon,ImageButton} from './common';
import {rpc} from './api';
import {VerticalConfigurator} from './VerticalConfigurator';
import {ModificationEditor,modificationError} from './ModificationEditor';

const groups={
 face:{label:'面部结构与五官',id:FACE_ID},
 makeup:{label:'妆容',id:makeupLibraryId,section:'makeup'},
 hair:{label:'发型',id:makeupLibraryId,section:'hair'},
 skin:{label:'肤质',id:'skin_surface'}
} as const;
type Group=keyof typeof groups;
const keys=Object.keys(groups) as Group[];
type Props={state:AppState;notify:(text:string,error?:boolean)=>void;onClose:()=>void;onUse:(id:string)=>void};

export function FaceDesigner({state,notify,onClose,onUse}:Props){
 const [panel,setPanel]=useState<Group>();
 const [opened,setOpened]=useState<Partial<Record<Group,true>>>({});
 const [adopted,setAdopted]=useState<Partial<Record<Group,ParameterBlock>>>({});
 const [locked,setLocked]=useState<Partial<Record<Group,boolean>>>({});
 const [preset,selectPreset]=useState('');
 const [filledSuggestion,setFilledSuggestion]=useState<Partial<Record<Group,Values>>>({});
 const [direction,setDirection]=useState('');
 const [references,setReferences]=useState<ModificationReference[]>([]);
 const [ratio,setRatio]=useState<Ratio>('3:4');
 const [count,setCount]=useState(1);
 const [busy,setBusy]=useState(false);
 const [uploading,setUploading]=useState(false);
 const [history,setHistory]=useState(false);
 const [selected,setSelected]=useState<string>();
 const provider=state.prefs.quick.provider??'codex';
 const parameters=[faceCandidateBlock,adopted.face,combineMakeupBlocks([adopted.makeup,adopted.hair].filter((b):b is ParameterBlock=>!!b)),adopted.skin].filter((b):b is ParameterBlock=>!!b);
 const results=new Map(state.assets.filter(a=>a.kind==='result'&&!a.deletedAt).map(a=>[a.id,a]));
 const done=new Set(state.jobs.filter(j=>j.status==='done').map(j=>j.id));
 const available=state.creations.filter(c=>results.has(c.assetId)&&!c.snapshot.preparation&&(isFaceCandidate(c.snapshot)?done.has(c.jobId):history)).sort((a,b)=>b.createdAt-a.createdAt);
 const picked=available.find(c=>c.assetId===selected);
 const pending=state.jobs.filter(j=>isFaceCandidate(j.snapshot)&&['queued','loading','generating','interrupted'].includes(j.status));
 const request:CreateRequest={kind:'generate',mode:'prompt',provider,ratio,count,batch:'variants',prompt:direction.trim(),modifications:'',
   modificationReferences:references,preserveFrom:{identity:[],reference:[]},
   inputs:{identity:false,source:false,recipe:true,decompose:false,white:false,parameters},forceNew:true};
 let error=modificationError(direction,references,[]),prompt='';
 if(!error){
  try{prompt=generationPrompt(makeSnapshot(request,state.cards,state.templates,state.prefs,state.creations));}
  catch(e){error=(e as Error).message;}
 }
 const presets=workspaceParameterLibraries[FACE_ID].presets;
 const suggestion=faceStylingSuggestions.find(row=>row.presetId===preset);
 const suggestedFace=presets.find(row=>row.id===preset);
 function open(key:Group){setOpened(current=>({...current,[key]:true}));setPanel(key);}
 function openSuggestion(key:Group,selections:Values){
  setFilledSuggestion(current=>({...current,[key]:structuredClone(selections)}));open(key);
 }
 async function generate(){
  if(busy||uploading||error)return;
  setBusy(true);
  try{await rpc('job.create',{request});notify('候选原照已加入任务队列');}
  catch(e){notify((e as Error).message,true);}
  finally{setBusy(false);}
 }
 function clear(key:Group){
  setFilledSuggestion(current=>{const next={...current};delete next[key];return next;});
  setAdopted(current=>{const next={...current};delete next[key];return next;});
  setOpened(current=>{const next={...current};delete next[key];return next;});
  if(panel===key)setPanel(undefined);
 }
 return <div className="face-designer">
  <button className="text-button" onClick={onClose} disabled={busy||uploading}><Icon name="back"/>全部人物卡</button>
  <h3>设计新面孔</h3>
  <p className="muted">为成年虚构人物生成候选原照。可以从空白开始，逐组采用表中的参数，再从作品中挑选一张进入新人物卡。</p>
  <div className="face-design-groups">
   {keys.map(key=><div key={key} className="face-design-group">
    <button className="button small" aria-pressed={panel===key} disabled={busy||uploading||locked[key]} onClick={()=>panel===key?setPanel(undefined):open(key)}>{groups[key].label}</button>
    <span className="muted">{locked[key]?'已锁定':adopted[key]?'已采用':opened[key]?'可继续编辑':'未指定'}</span>
    {adopted[key]&&<button className="text-button" aria-pressed={!!locked[key]} disabled={busy||uploading} onClick={()=>{setLocked(current=>({...current,[key]:!current[key]}));if(panel===key)setPanel(undefined);}}>{locked[key]?'解锁':'锁定'}{groups[key].label}</button>}
    {(opened[key]||adopted[key])&&<button className="text-button" disabled={busy||uploading||locked[key]} onClick={()=>clear(key)}>清除{groups[key].label}</button>}
   </div>)}
  </div>
  {keys.filter(key=>opened[key]).map(key=>{
   const group=groups[key];
   return <section hidden={panel!==key} key={key} aria-label={group.label+'配置'}>
    <VerticalConfigurator initialId={group.id} activeBlocks={adopted.skin?[adopted.skin]:[]} temporary makeupSection={'section' in group?group.section:undefined}
     suggestedParameters={filledSuggestion[key]} applyLabel={'采用'+group.label} notify={notify} onApply={block=>{setAdopted(current=>({...current,[key]:block}));setPanel(undefined);}}/>
   </section>;
  })}
  {!panel&&<>
   <details className="face-suggestion">
    <summary>搭配建议</summary>
    <Field label="造型搭配方向"><select value={preset} onChange={e=>selectPreset(e.target.value)} disabled={busy||uploading}>
     <option value="">请选择方向</option>{faceStylingSuggestions.map(row=><option key={row.presetId} value={row.presetId}>{presets.find(p=>p.id===row.presetId)?.name??row.presetId}</option>)}
    </select></Field>
    {suggestion&&suggestedFace&&<>
     <p>{suggestion.reason} 选一组载入配置器，可逐项修改并确认采用。</p>
     <ul>{(['face','makeup','hair'] as const).map(key=>{
      const entries=Object.entries(key==='face'?suggestedFace.selections:suggestion[key]).filter((entry):entry is [string,string[]]=>Array.isArray(entry[1]));
      const labels=entries.flatMap(([id,ids])=>{
       const field=workspaceParameterLibraries[groups[key].id].variables.find(v=>v.id===id);
       return field?.options.filter(o=>ids.includes(o.id)).map(o=>field.name+' · '+o.name)??[];
      });
      return <li key={key}><button className="button small" disabled={busy||uploading||locked[key]} onClick={()=>openSuggestion(key,Object.fromEntries(entries))}>载入{groups[key].label}建议</button> {labels.join('、')}</li>;
     })}</ul>
    </>}
   </details>
   <div className="form-grid">
    <Field label="候选画幅"><select value={ratio} onChange={e=>setRatio(e.target.value as Ratio)} disabled={busy||uploading}><option>3:4</option><option>1:1</option><option>4:3</option></select></Field>
    <Field label="候选数量"><select value={count} onChange={e=>setCount(Number(e.target.value))} disabled={busy||uploading}>{[1,2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select></Field>
   </div>
   <ModificationEditor modifications={direction} references={references} onChange={setDirection} onReferencesChange={setReferences} baseReferenceIds={[]}
    mode="prompt" disabled={busy} onUploadingChange={setUploading} candidate/>
   <details className="recipe-note"><summary>本次候选采用范围</summary>
    <p>{count} 张 · {ratio} · {provider==='evolink'?'EvoLink':provider==='chatgpt'?'ChatGPT 网页':'Codex'} · 已添加 {references.length} 张指定用途参考</p>
    {references.map((ref,index)=><p key={ref.assetId}>第 {index+1} 张 · {state.assets.find(a=>a.id===ref.assetId)?.name??'已选参考'} · {ref.instruction||'待填写用途'}</p>)}
    <pre className="face-preview" aria-label="候选实际提示词">{prompt||error}</pre>
   </details>
   {error&&<p className="requirements-error" role="alert">{error}</p>}
   <div className="actions"><button className="primary" disabled={busy||uploading||!!error} onClick={()=>void generate()}><Icon name="spark"/>生成候选原照</button></div>
   <div className="section-heading"><h3>选择人物卡原照</h3><label><input type="checkbox" checked={history} onChange={e=>{setSelected(undefined);setHistory(e.target.checked);}}/>浏览已有作品</label></div>
   {!!pending.length&&<p className="muted" aria-live="polite">{pending.length} 项候选任务进行中或待核对，可在任务中心查看。</p>}
   {!available.length&&<p className="muted">完成的候选会显示在这里。</p>}
   <div className="source-grid">
    {available.map(c=><div key={c.id} className={'source-tile'+(selected===c.assetId?' selected':'')}>
     <ImageButton className="image-button character-reference-toggle" aria-label={'选择候选 '+results.get(c.assetId)?.name} aria-pressed={selected===c.assetId}
      onClick={()=>setSelected(c.assetId)}><AssetImage id={c.assetId} alt="可供选用的人物原照"/></ImageButton>
     <span className="muted">{isFaceCandidate(c.snapshot)?'新面孔候选':'已有作品'}</span>
    </div>)}
   </div>
   <div className="actions"><button className="primary" disabled={!picked||busy||uploading} onClick={()=>picked&&onUse(picked.assetId)}>用选中的作品新建人物卡</button></div>
  </>}
 </div>;
}
