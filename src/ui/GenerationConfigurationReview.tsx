import {bodyConfigurationReadback} from '../shared/body-configuration';
import type {ParameterBlock} from '../shared/parameter-blocks';
import type {Template} from '../shared/types';
import {AssetImage,Icon} from './common';
import type {GenerationExclusion,GenerationReferenceEntry} from './frontend-first/generation-configuration';

export function GenerationConfigurationReview({blocks,body,text,extra,references,disabled,onRemoveBlock,onExclude}:{
 blocks:readonly ParameterBlock[];body?:Template;text:string;extra:string;references:GenerationReferenceEntry[];
 disabled:boolean;onRemoveBlock:(block:ParameterBlock)=>void;onExclude:(selection:GenerationExclusion,label:string)=>void;
}){
 const imageCount=references.reduce((count,entry)=>count+entry.images.length,0);
 return <section className="generation-configuration-summary">
  <h3>参考图片 · {imageCount} 张</h3>
  {references.length?<ul className="generation-reference-list" aria-label="本次参考图片">
   {references.map(entry=><li key={entry.key}>
    <div className="generation-configuration-row">
     <strong>{entry.title}</strong>
     <button type="button" className="text-button" disabled={disabled}
      aria-label={'取消参与 '+entry.title+' '+(entry.images.length===1?entry.images[0].name:'')}
      onClick={()=>onExclude(entry.exclusion,entry.title)}>取消参与</button>
    </div>
    {entry.status&&<p className="muted">{entry.status}</p>}
    {entry.images.map(image=><div key={image.id} className="generation-reference-image">
     {image.available&&<AssetImage id={image.id} alt={image.name}/>}
     <div><strong>{image.name}</strong><small>来源 · {image.origin}</small><small>用途 · {image.use}</small></div>
    </div>)}
   </li>)}
  </ul>:<p className="muted">当前没有参与的参考图片。</p>}
  <h3>已采用配置</h3>
  {blocks.length||body?<ul>
   {body&&<li className="generation-configuration-row"><span><strong>身材配方</strong> · {body.name} · v{body.version}</span>
    <button type="button" className="icon-button compact" disabled={disabled} aria-label={'移除 '+body.name}
     onClick={()=>onExclude({key:'body'},body.name)}><Icon name="close" size={14}/></button>
   </li>}
   {blocks.map(block=>{
    const match=bodyConfigurationReadback(block),preset=block.presetOrigin;
    const origin=preset??match?.matched;
    return <li key={block.id}><div className="generation-configuration-row">
     <span><strong>{block.name}</strong>{origin&&<> · {origin.name} ({origin.id})</>}
      {match?.optionIds.length&&!origin?<> · 自定义参数 ({match.optionIds.join(' · ')})</>:null}</span>
     <button type="button" className="icon-button compact" disabled={disabled}
      aria-label={'移除 '+(preset?.name??block.name)} title="移除这组配置"
      onClick={()=>onRemoveBlock(block)}><Icon name="close" size={14}/></button>
    </div></li>;
   })}
  </ul>:<p className="muted">当前尚未应用专业配置。</p>}
  {text&&<><h3>配置提示词 · {text.length.toLocaleString()} 字</h3><pre>{text.trimStart()}</pre></>}
  {extra&&<><h3>固定附加提示词</h3><pre>{extra}</pre></>}
 </section>;
}
