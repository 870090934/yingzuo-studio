import {seriesCandidates} from '../shared/storyboard-history';
import type {AppState,Creation} from '../shared/types';
import {AssetImage,ImageButton} from './common';

export function StoryboardCandidates({state,creation,onOpen}:{state:AppState;creation:Creation;onOpen:(id:string)=>void}){
 const shot=creation.snapshot?.storyboard;
 if(!shot)return null;
 const records=seriesCandidates(shot,state.creations,state.jobs,state.assets);
 return <details className="detail-section" aria-label="同镜候选记录">
  <summary>同镜候选 · {records.length} 张可核对</summary>
  {records.length?<ul aria-label="可核对候选">{records.map(item=><li key={item.creation.id}>
   <ImageButton className="lineage-link" onClick={()=>onOpen(item.asset.id)}>
    <AssetImage id={item.asset.id}/>
    <span>{item.asset.name}<small>分镜修订 {item.revision}{item.creation.id===creation.id?' · 当前作品':''}</small></span>
   </ImageButton>
  </li>)}</ul>:<p>当前没有可核对的同镜候选。</p>}
 </details>;
}
