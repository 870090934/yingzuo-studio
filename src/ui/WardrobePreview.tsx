import {wardrobeLayers,wardrobeSelectedFields} from '../shared/wardrobe';
import type {Choice, Preset} from '../shared/configurator';

const archive={
 tailoring:['V&A · Harris Tweed 套装实物','https://www.vam.ac.uk/dundee/articles/scottish-design-icons-vivienne-westwood-harris-tweed-suit'],
 qipao:['史密森尼 · 立领裙实物与接缝档案','https://nmaahc.si.edu/object/nmaahc_2007.3.685'],
 jersey:['The Met · 针织日装实物及历史时装影像','https://www.metmuseum.org/exhibitions/listings/2009/model-as-muse/photo-gallery'],
 utilities:['The Met · McCardell 工装结构档案','https://www.metmuseum.org/art/collection/search/84029'],
 beach:['The Met · McCardell 海岸便装实物','https://www.metmuseum.org/art/collection/search/155939'],
 bias:['The Met · Vionnet 斜裁礼服实物','https://www.metmuseum.org/art/collection/search/83258'],
 volume:['V&A · Balenciaga 结构和穿着档案','https://www.vam.ac.uk/articles/secrets-of-balenciagas-construction'],
 jacket:['V&A · Schiaparelli 结构夹克与饰件','https://www.vam.ac.uk/info/schiaparelli-fashion-becomes-art-exhibition-large-print-guide'],
 tailoringPhoto:['The Met · Irving Penn 真人时装照片','https://www.metmuseum.org/art/collection/search/714816'],
 dressPhoto:['The Met · Irving Penn 真人礼服照片','https://www.metmuseum.org/art/collection/search/714709'],
 fantasy:['The Met · 礼服与披挂实物','https://www.metmuseum.org/art/collection/search/175133'],
 costume:['海德堡民族学博物馆 · Cosplay 实物与展览','https://www.vkm-vpst.de/cosplay/'],
} as const;

const referenceKeys:Record<string,(keyof typeof archive)[]>={
 WA_P_CITY:['tailoring','tailoringPhoto'],
 WA_P_KNIT:['jersey'],
 WA_P_STREET:['utilities'],
 WA_P_COAST:['beach'],
 WA_P_SATIN:['bias','dressPhoto'],
 WA_P_BIAS:['bias'],
 WA_P_VOLUME:['volume','dressPhoto'],
 WA_P_METAL:['jacket'],
 WA_P_RETRO:['qipao'],
 WA_P_DARK:['fantasy','dressPhoto'],
 WA_P_PASTEL:['volume'],
 WA_P_FANTASY:['fantasy','costume'],
 WA_P_COS:['costume'],
 WA_P_COS_REAL:['costume'],
};

export function WardrobeReferences({preset}: {preset:Preset}){
 const references=referenceKeys[preset.id];
 if(!references)return null;
 return <details className="wardrobe-references">
  <summary>图例与出处</summary>
  <p>本套搭配的真人示范待补。馆藏图例用于观察结构与质感。</p>
  {!!references.length&&<ul>{references.map(key=>{
   const [label,url]=archive[key];
   return <li key={key}><a href={url} target="_blank" rel="noopener noreferrer">{label}</a></li>;
  })}</ul>}
 </details>;
}

export function WardrobeOverview({choice}: {choice:Choice}){
 const layers=wardrobeLayers(choice);
 const fields=wardrobeSelectedFields(choice);
 return <>
  {!!layers.length&&<div className="wardrobe-layers" aria-label="衣装层次">
   <span>由内到外</span>
   <ul>{layers.map(({layer,detail})=><li key={layer}><strong>{layer}</strong><span>{detail}</span></li>)}</ul>
  </div>}
  {!!fields.length&&<details className="wardrobe-selection">
   <summary>已选衣装和饰件 · {fields.length} 项</summary>
   <dl>{fields.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </details>}
 </>;
}
