import {useState} from 'react';
import {designDescription,type Wording} from '../../shared/color/creation';
import type {ParameterBlock} from '../../shared/parameter-blocks';
import type {Palette} from '../../shared/color/color';
import {gradingDescription,type Recipe} from '../../shared/color/grading';

export type CreationHost={
 version:string;caption:string;
 commit:(block:ParameterBlock,append:boolean,version:string)=>Promise<void>;
};
export function CreationBar({host,palette,recipe,notice,children}:{host:CreationHost;palette?:Palette;recipe?:Recipe;notice:(s:string)=>void;children?:React.ReactNode}){
 const [mode,setMode]=useState<Wording>('混合'),[pending,setPending]=useState<{version:string;append:boolean;text:string}>(),[busy,setBusy]=useState(false);
 const text=recipe?gradingDescription(recipe,mode):palette?designDescription(palette,mode):'';
 const block:ParameterBlock=recipe?{id:'color_grading',name:'摄影调色',text,gradingRecipe:recipe}:{id:'design_palette',name:palette?.name||'画面配色',text,designPalette:palette};
 const stale=pending&&(pending.version!==host.version||pending.text!==text);
 async function apply(){if(!pending||stale||busy)return;setBusy(true);try{await host.commit(block,pending.append,pending.version);setPending(undefined);notice('已写入当前创作草稿');}catch(e){notice((e as Error).message);}finally{setBusy(false);}}
 return <section className="cs-creation-bar" aria-label="本次创作"><small>{host.caption}</small>
 {recipe?.lut&&recipe.lutStrength>0&&<small>本地 LUT 保留在配方快照中，生图文字仅传递可描述的调整。</small>}{pending&&<div className="cs-review"><strong>{pending.append?'追加到当前主提示词':'更新本次生图的色彩要求'}</strong><p>{pending.text}</p>{stale&&<p>创作或色彩已改变，请重新预览。</p>}<button disabled={busy||!!stale} onClick={()=>void apply()}>确认写入草稿</button><button onClick={()=>setPending(undefined)}>取消</button></div>}
 <div className="cs-actions"><select aria-label="色彩描述方式" value={mode} onChange={e=>setMode(e.target.value as Wording)}>{['自然语言','技术','混合'].map(v=><option key={v}>{v}</option>)}</select>
 <button className="cs-primary" disabled={!text||busy} onClick={()=>setPending({version:host.version,text,append:false})}>应用到本次生图</button><button disabled={!text||busy} onClick={()=>setPending({version:host.version,text,append:true})}>追加到主提示词</button>{children}</div></section>;
}
