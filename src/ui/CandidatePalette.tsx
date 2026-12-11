import {useState} from 'react';
import {palette,swatch} from '../shared/color/color';
import {makeAsset,type StudioAsset} from '../shared/color/assets';
import type {CandidateSwatch,AdoptedPalette} from '../shared/color/photographic';
import {rpc} from './api';

const roleLabels:Record<string,string>={dominant:'主色',secondary:'辅助色',accent:'点缀色',balance:'平衡色',deep:'深色',support:'支撑色'};
export function CandidatePalette({name,colors,adopted,busy,onBusy,onChange,notify}:{name:string;colors:CandidateSwatch[];adopted?:AdoptedPalette;busy:boolean;onBusy:(s:boolean)=>void;onChange:(a?:AdoptedPalette)=>void;notify:(s:string,error?:boolean)=>void}){
 const [review,setReview]=useState(false),[weights,setWeights]=useState<number[]>([]);
 async function adopt(){
  if(busy||!weights.some(w=>w>0)||weights.some(w=>!Number.isFinite(w)||w<0))return;
  onBusy(true);
  try{
   const p=palette(colors.map((c,i)=>({...swatch(c.hex),role:roleLabels[c.role]??c.role,legacyRole:c.role,weight:weights[i]})),name);
   const asset=await rpc<StudioAsset>('studio.colors.save',{asset:makeAsset(name,{kind:'palette',palette:p},['摄影配色'])});
   if(asset.data.kind!=='palette')throw Error('色库未返回色板');
   onChange({assetId:asset.id,revision:asset.revision,palette:asset.data.palette});setReview(false);notify('已保存到色库并采用此版本');
  }catch(e){notify((e as Error).message,true);}finally{onBusy(false);}
 }
 return <section className="vc-candidate" aria-label="候选色板">
 {colors.length>0&&<><strong>候选色板</strong><div className="vc-swatches">{colors.map(c=><span key={c.hex} title={(roleLabels[c.role]??c.role)+' '+c.hex} style={{backgroundColor:c.hex}}/>)}</div>
 {!review&&<button type="button" onClick={()=>{setWeights(colors.map(c=>c.weight??1));setReview(true);}}>采用候选色板…</button>}</>}
 {review&&<fieldset><legend>确认设计权重</legend>{colors.map((c,i)=><label key={c.hex}>{roleLabels[c.role]??c.role} {c.hex}<input type="number" min="0" step="any" value={Number.isNaN(weights[i])?'':weights[i]} onChange={e=>{const value=e.currentTarget.valueAsNumber;setWeights(old=>old.map((w,j)=>j===i?value:w));}}/></label>)}<button disabled={!weights.some(w=>w>0)||weights.some(w=>!Number.isFinite(w)||w<0)} onClick={()=>void adopt()}>确认采用到色库</button><button onClick={()=>setReview(false)}>取消</button></fieldset>}
 {adopted&&<div>已采用 {adopted.palette.name} · v{adopted.revision} <button onClick={()=>onChange(undefined)}>取消采用</button></div>}
 </section>;
}
