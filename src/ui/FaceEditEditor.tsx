import {useState} from 'react';
import {faceEditDirectionText,faceEditDirections,faceEditFields,faceEditStrengths,faceEditText,type FaceEdit,type FaceEditChange,type FaceEditField} from '../shared/face-morphology';
import {Field} from './common';

const fields=Object.keys(faceEditFields) as FaceEditField[];
const singleSubject='画面中唯一人物';
type Props={value?:FaceEdit;onChange:(value?:FaceEdit)=>void;disabled:boolean};

export function FaceEditEditor({value,onChange,disabled}:Props){
 const [subject,setSubject]=useState(value?.subject===singleSubject?'':value?.subject??'');
 const [specific,setSpecific]=useState(!!value&&value.subject!==singleSubject);
 const [changes,setChanges]=useState<FaceEditChange[]>(value?.changes??[]);
 const [field,setField]=useState<FaceEditField|''>('');
 const [direction,setDirection]=useState<FaceEditChange['direction']|''>('');
 const [strength,setStrength]=useState<FaceEditChange['strength']|''>('');
 const target=specific?subject.trim():singleSubject;
 const canAdd=!!field&&!!direction&&!!strength&&changes.length<4&&!changes.some(change=>change.field===field);
 const preview=target&&changes.length?faceEditText({subject:target,changes}):'';
 const applied=!!value&&preview===faceEditText(value);
 return <details className="face-edit-editor">
  <summary>调整脸型与五官{value?' · 已采用':''}</summary>
  <p className="muted">在当前底图上选择最多四个结构属性。眼线、眉妆和刘海可以在局部妆造中单独选择。</p>
  <fieldset disabled={disabled}>
   <Field label="调整对象"><select value={specific?'specific':'single'} onChange={e=>setSpecific(e.target.value==='specific')}>
    <option value="single">画面中唯一人物</option><option value="specific">按位置或服装指定一人</option>
   </select></Field>
   {specific&&<Field label="人物定位"><input value={subject} maxLength={100} onChange={e=>setSubject(e.target.value)} placeholder="例如：左侧穿深色衬衫的人"/></Field>}
   <div className="face-edit-controls">
    <Field label="面部调整部位"><select value={field} onChange={e=>{setField(e.target.value as typeof field);setDirection('');}}>
     <option value="">请选择</option>{fields.map(key=><option key={key} value={key} disabled={changes.some(c=>c.field===key)}>{faceEditFields[key].name}</option>)}
    </select></Field>
    <Field label="变化方向"><select value={direction} disabled={!field} onChange={e=>setDirection(e.target.value as typeof direction)}>
     <option value="">请选择方向</option>{field&&faceEditDirections(field).map(row=><option key={row.value} value={row.value}>{row.label}</option>)}
    </select></Field>
    <Field label="变化幅度"><select value={strength} onChange={e=>setStrength(e.target.value as typeof strength)}><option value="">请选择幅度</option>{Object.entries(faceEditStrengths).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></Field>
    <button type="button" className="button small" disabled={!canAdd} onClick={()=>{if(!field||!direction||!strength||!canAdd)return;setChanges(current=>[...current,{field,direction,strength}]);setField('');setDirection('');setStrength('');}}>加入部位</button>
   </div>
   {!!changes.length&&<ul className="face-edit-list">{changes.map(change=><li key={change.field}>
    <span>{faceEditStrengths[change.strength]}{faceEditDirectionText(change)}</span>
    <button type="button" className="text-button" aria-label={'移除'+faceEditFields[change.field].name} onClick={()=>setChanges(current=>current.filter(c=>c.field!==change.field))}>移除</button>
   </li>)}</ul>}
   {changes.some(c=>c.strength==='strong')&&<p className="requirements-note">明显的结构变化可能降低人物辨识度，建议对照底图检查结果。</p>}
   {preview&&<pre className="face-preview">{preview}</pre>}
   <div className="actions">
    <button className="button small" type="button" disabled={!preview||applied} onClick={()=>onChange({subject:target,changes})}>{applied?'已用于这次修改':'用于这次面部调整'}</button>
    {value&&<button className="text-button" type="button" onClick={()=>{onChange(undefined);setChanges([]);setField('');}}>清除本次面部调整</button>}
   </div>
   {value&&!applied&&<p className="requirements-note">当前生成仍使用上次已采用的面部调整。点击应用可更新。</p>}
  </fieldset>
 </details>;
}
