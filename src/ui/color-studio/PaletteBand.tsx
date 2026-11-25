import {useEffect,useRef,useState} from 'react';
import type {Palette} from '../../shared/color/color';

export function PaletteBand({palette,selected,onSelect,onChange,onMove}:{palette:Palette;selected:string;onMove:(id:string,dest:number)=>void;onSelect:(id:string)=>void;onChange:(p:Palette)=>void}){
 const band=useRef<HTMLDivElement>(null);
 const drag=useRef<{pointer:number;startX:number;initial:number;width:number}|undefined>(undefined);
 const hold=useRef<{id:string;pointer:number;x:number;y:number;timer:number;dragging:boolean}|undefined>(undefined);
 const [moving,setMoving]=useState(''),[over,setOver]=useState('');
 const suppressClick=useRef(false);
 function clearHold(){
  if(hold.current)window.clearTimeout(hold.current.timer);
  hold.current=undefined;setMoving('');setOver('');
 }
 useEffect(()=>()=>{if(hold.current)window.clearTimeout(hold.current.timer);},[]);
 function drop(id:string,target:string){
  const destination=palette.colors.findIndex(c=>c.id===target);
  if(destination<0||target===id)return;
  onMove(id,destination);onSelect(id);
 }
 function targetAt(x:number,y:number){
  const el=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-band-color]');
  return el&&band.current?.contains(el)?el.dataset.bandColor??'':'';
 }
 const colors=palette.colors,total=colors.reduce((sum,c)=>sum+c.weight,0);
 const percent=(weight:number)=>total?100*weight/total:0;
 function resize(index:number,next:number){
  const left=colors[index],right=colors[index+1],pair=left.weight+right.weight;
  if(left.locked||right.locked||!pair)return;
  const weight=Math.min(pair,Math.max(0,Number(next.toFixed(6))));
  if(weight===left.weight)return;
  onChange({...palette,colors:colors.map((color,i)=>i===index?{...color,weight}:i===index+1?{...color,weight:Math.max(0,pair-weight)}:color)});
 }
 let boundary=0;
 return <div className="cs-hero-palette" ref={band}>
  <div className="cs-band" role="group" aria-label="选择要编辑的色块">{colors.map((c,i)=>
   <button key={c.id} type="button" data-band-color={c.id} data-moving={moving===c.id||undefined}
    data-target={over===c.id&&over!==moving||undefined} title={(c.name||c.hex)+' · '+percent(c.weight).toFixed(1)+'% · 单击选色，直接拖动排序'} aria-label={'色块 '+(i+1)+' · '+(c.name||c.hex)} aria-pressed={selected===c.id} style={{background:c.hex,flex:total?String(c.weight)+' 1 0px':1}} onClick={e=>{if(e.detail===0||!suppressClick.current)onSelect(c.id);}}
    onPointerDown={e=>{
     if(!e.isPrimary||e.button!==0)return;
     clearHold();suppressClick.current=false;
     const el=e.currentTarget,pointer=e.pointerId;
     el.setPointerCapture(pointer);
     const timer=window.setTimeout(()=>{if(hold.current?.pointer===pointer){hold.current.dragging=true;suppressClick.current=true;setMoving(c.id);}},350);
     hold.current={id:c.id,pointer,x:e.clientX,y:e.clientY,timer,dragging:false};
    }}
    onPointerMove={e=>{
     const h=hold.current;if(!h||h.pointer!==e.pointerId)return;
     if(!h.dragging){
      if(Math.hypot(e.clientX-h.x,e.clientY-h.y)<=5)return;
      window.clearTimeout(h.timer);h.dragging=true;suppressClick.current=true;setMoving(h.id);
     }
     setOver(targetAt(e.clientX,e.clientY));
    }}
    onPointerUp={e=>{
     const h=hold.current;if(!h||h.pointer!==e.pointerId)return;
     if(h.dragging){const dest=targetAt(e.clientX,e.clientY);if(dest)drop(h.id,dest);}
     clearHold();
    }}
    onLostPointerCapture={clearHold} onPointerCancel={clearHold}
    onContextMenu={e=>e.preventDefault()}
    onKeyDown={e=>{
     if(e.key==='Escape'&&hold.current){e.preventDefault();e.stopPropagation();suppressClick.current=true;clearHold();}
     if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
     const dest=colors[i+(e.key==='ArrowLeft'?-1:1)];
     if(dest){e.preventDefault();drop(c.id,dest.id);}
    }}><span className="cs-band-share">{Number(percent(c.weight).toFixed(1))}%</span></button>
  )}</div>
  {colors.length>1&&<div className="cs-boundaries">{colors.slice(0,-1).map((left,i)=>{
   const right=colors[i+1],label='色块 '+(i+1)+' 与 '+(i+2)+' 的分界',pair=left.weight+right.weight;
   boundary+=total?percent(left.weight):100/colors.length;
   return <button key={left.id} type="button" role="slider" aria-label={label} aria-orientation="horizontal"
    aria-valuemin={0} aria-valuemax={Number(percent(pair).toFixed(2))} aria-valuenow={Number(percent(left.weight).toFixed(2))}
    aria-valuetext={'左侧 '+percent(left.weight).toFixed(1)+'%，右侧 '+percent(right.weight).toFixed(1)+'%'}
    title={left.locked||right.locked?'相邻色块已锁定':label+' · 拖动或按左右方向键'} disabled={!pair||left.locked||right.locked}
    style={{left:boundary+'%'}}
    onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={pointer:e.pointerId,startX:e.clientX,initial:left.weight,width:band.current!.getBoundingClientRect().width};}}
    onPointerMove={e=>{const d=drag.current;if(d?.pointer===e.pointerId&&d.width)resize(i,d.initial+(e.clientX-d.startX)*total/d.width);}}
    onLostPointerCapture={()=>{drag.current=undefined;}}
    onKeyDown={e=>{const step=total*(e.shiftKey ? .1 : .01);const next=({'ArrowLeft':left.weight-step,'ArrowRight':left.weight+step,Home:0,End:pair} as Record<string,number>)[e.key];if(next!==undefined){e.preventDefault();resize(i,next);}}}
   ><span aria-hidden="true">↔</span></button>;
  })}</div>}
 </div>;
}
