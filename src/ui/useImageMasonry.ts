import {useLayoutEffect,useRef,type CSSProperties} from 'react';

export function imageRatio({width,height}:{width:number;height:number}):CSSProperties {
 return {'--work-ratio':width>0&&height>0?width/height:1} as CSSProperties;
}

export function useImageMasonry(enabled=true){
 const ref=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const grid=ref.current;
  if(!enabled||!grid)return;
  function place(){
   const cards=Array.from(grid!.children) as HTMLElement[];
   const heights=cards.map(card=>Math.ceil(card.getBoundingClientRect().height)+8);
   cards.forEach((card,index)=>{card.style.gridRowEnd='span '+heights[index];});
  }
  place();
  if(typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(place);
  observer.observe(grid);
  for(const card of grid.children)observer.observe(card);
  return ()=>observer.disconnect();
 });
 return ref;
}
