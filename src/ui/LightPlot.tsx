import {useRef,useState,type PointerEvent} from 'react';
import type {Choice,Layer} from '../shared/configurator';
import {heading,lightPosition,wrapAngle} from '../shared/light-position';

export function LightPlot({choice,onMove}:{choice:Choice;onMove:(i:number,changes:Record<string,string>)=>void}){
 const drag=useRef<number|null>(null);
 const [draft,setDraft]=useState<{index:number;changes:Record<string,string>}|null>(null);
 const layers=choice.layers??[], positions=layers.map((l,i)=>lightPosition(choice,draft?.index===i?{...l,custom_values:{...l.custom_values,...draft.changes}}:l));
 function finish(){
  if(drag.current!==null&&draft)onMove(draft.index,draft.changes);
  drag.current=null;setDraft(null);
 }
 function update(index:number,changes:Record<string,string>){setDraft({index,changes});}
 // Both projections use the same radial scale, fixed during a drag.
 const scale=useRef(4);
 if(drag.current===null)scale.current=Math.max(4,...positions.filter((_,i)=>layers[i].enabled).map(p=>p.distance*1.2));
 const size=160,center=size/2,radius=65,rad=Math.PI/180;
 function move(e:PointerEvent<SVGSVGElement>,side:boolean){
  const i=drag.current;if(i===null||!layers[i])return;
  const rect=e.currentTarget.getBoundingClientRect(),x=((e.clientX-rect.left)/rect.width*size-center)/radius,y=(center-(e.clientY-rect.top)/rect.height*size)/radius;
  const pos=positions[i],layer:Layer=layers[i];
  if(side){const elev=Math.round(Math.atan2(y,Math.abs(x))/rad);update(i,{LV:String(elev),LD:String(Math.max(.01,Math.min(1000,Math.round(Math.hypot(x,y)*scale.current*100)/100)))});}
  else {const az=wrapAngle(Math.round(Math.atan2(-x,y)/rad)-heading(choice,layer.selections.coordinate?.[0]));const cos=Math.abs(Math.cos(pos.elevation*rad));
   update(i,{LA:String(az),...(cos>.02?{LD:String(Math.max(.01,Math.min(1000,Math.round(Math.hypot(x,y)*scale.current/cos*100)/100)))}:{})});}
 }
 return <div className="pc-plots">{['俯视灯位','侧视高度'].map((title,k)=><figure key={title}><figcaption>{title}</figcaption><svg aria-label={title} viewBox="0 0 160 160" onPointerMove={e=>move(e,!!k)} onPointerUp={finish} onPointerCancel={()=>{drag.current=null;setDraft(null);}} onLostPointerCapture={()=>{drag.current=null;setDraft(null);}}>
  <path d="M12 80H148 M80 12V148" stroke="#d8cec7"/><circle cx={center} cy={center} r={radius} fill="none" stroke="#e6dfd9"/><circle cx={center} cy={center} r="4" fill="#745d52"/>
  <text x="80" y="10" textAnchor="middle" fontSize="8" fill="#745d52">{k?'上':'正面 0°'}</text>
  {positions.map((p,i)=>{if(!layers[i].enabled)return null;const r=radius*p.distance/scale.current,horizontal=r*Math.cos(p.elevation*rad);
   const x=center+(k?horizontal:-horizontal*Math.sin(p.world*rad)),y=center-(k?r*Math.sin(p.elevation*rad):horizontal*Math.cos(p.world*rad));
   return <g key={i} onPointerDown={e=>{drag.current=i;e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId);}}><circle cx={x} cy={y} r="9" fill="#ba315e"/><text x={x} y={y+3} textAnchor="middle" fill="white" fontSize="9">{i+1}</text></g>;
  })}</svg></figure>)}</div>;
}
