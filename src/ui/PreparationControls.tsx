import type {PreparationKind} from '../shared/types';

export function PreparationControls({value,onChange,disabled=false,apiReverse=false}:{apiReverse?:boolean;value:PreparationKind[];onChange:(value:PreparationKind[])=>void;disabled?:boolean}){
 const kinds=[['reverse','反推',apiReverse?'Gemini 4 Neon':'文字配方'],['decompose','拆解','造型参考图'],['white','白模','姿态参考图'],['sketch','线稿','轮廓姿态图']] as const;
 return <fieldset className="preparation-controls" disabled={disabled}><legend>处理样片</legend><div>{kinds.map(([kind,label,hint])=><label key={kind} className={value.includes(kind)?'selected':''} title={hint}><input type="checkbox" aria-label={`输出${label}`} checked={value.includes(kind)} onChange={event=>onChange(kinds.map(item=>item[0]).filter(item=>item===kind?event.target.checked:value.includes(item)))}/><span>{label}<small>{hint}</small></span></label>)}</div></fieldset>;
}
