import {useState} from 'react';
import {Picker} from './Picker';
import {palette,swatch,type Palette} from '../../shared/color/color';
export function ParameterColor({label,current,initial,onApply,onMore,onClose}:{label:string;current:string;initial?:Palette;onApply:(p:Palette,id:string)=>void;onMore:(p:Palette)=>void;onClose:()=>void}){
 const [p,setP]=useState(()=>initial?structuredClone(initial):palette([swatch(/^#[0-9a-f]{6}$/i.test(current)?current:'#808080')],label)),[message,setMessage]=useState('');
 const c=p.colors.find(v=>v.hex===current)??p.colors[0];
 return <section className="cs-studio cs-quick"><header className="cs-top"><strong>{label}</strong><button onClick={onClose}>关闭</button></header><p>当前 · {current}</p><Picker c={c} onChange={v=>setP({...p,colors:p.colors.map(s=>s.id===c.id?v:s)})} notice={setMessage}/><p>{current} → {c.hex}</p><div className="cs-actions"><button className="cs-primary" onClick={()=>onApply(p,c.id)}>确认应用到参数</button><button onClick={()=>onMore(p)}>完整色彩工作室</button></div><small role="status">{message}</small></section>;
}
