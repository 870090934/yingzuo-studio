import {useEffect,useRef,useState} from 'react';
import {clamp,colorName,fromPolar,normalizeHex,polar,rgb,toHex,type Color,type Triple} from '../../shared/color/color';
import {fromLch,lch} from '../../shared/color/perceptual';
type Props={c:Color;onChange:(c:Color)=>void;notice:(s:string)=>void};
const rounded=(v:number[])=>v.map(x=>Number(x.toFixed(4))).join(', ');
export function Picker({c,onChange,notice}:Props){
 const last=useRef(0),[hue,repaint]=useState(0),[favorites,setFavorites]=useState<string[]>(()=>JSON.parse(localStorage.getItem('studio.colorStars')||'[]')),[recent,setRecent]=useState<string[]>(()=>JSON.parse(localStorage.getItem('studio.recent')||'[]'));
 const [h,s,v]=polar(c.hex,'HSV',last.current);
 const starting=useRef('');const [focus,setFocus]=useState(''),[draft,setDraft]=useState('');
 useEffect(()=>{if(s)last.current=h;},[h,s]);
 const hsv=(a:number,b:number,d:number)=>{last.current=a;repaint(a);onChange({...c,hex:fromPolar([a,clamp(b,100),clamp(d,100)],'HSV')});};
 const remember=(hex:string)=>{const next=[hex,...recent.filter(x=>x!==hex)].slice(0,12);setRecent(next);localStorage.setItem('studio.recent',JSON.stringify(next));};
 const values={HEX:c.hex,RGB:rgb(c.hex),HSV:[h,s,v],HSL:polar(c.hex,'HSL',last.current),OKLCH:lch(c.hex)};
 function commit(k:keyof typeof values,input:string){
  try{let hex:string;
   if(k==='HEX')hex=normalizeHex(input);else{
    const words=input.trim().split(/[,\s，]+/);if(words.length!==3||words.some(x=>!x||!Number.isFinite(Number(x))))throw Error('需要三个有效数值');
    const t=words.map(Number) as Triple;
    if(k==='RGB')hex=toHex(t);else if(k==='OKLCH'){const out=fromLch(t);hex=out.hex;if(out.mapped)notice('超出 sRGB，已按相同明度与色相降低彩度');onChange({...c,hex,original_color:{space:'OKLCH D65',values:t,mapped:out.mapped}});return;}
    else{hex=fromPolar(t,k);last.current=t[0];repaint(t[0]);}
   }onChange({...c,hex,original_color:undefined});remember(hex);
  }catch(e){notice((e as Error).message);}finally{setFocus('');}
 }
 function pad(e:React.PointerEvent<HTMLElement>,wheel:boolean){const r=e.currentTarget.getBoundingClientRect(),x=clamp((e.clientX-r.left)/r.width),y=clamp((e.clientY-r.top)/r.height);
  if(wheel)hsv((Math.atan2(y-.5,x-.5)*180/Math.PI+450)%360,Math.min(100,200*Math.hypot(x-.5,y-.5)),v);else hsv(h,100*x,100*(1-y));}
 const area=(wheel:boolean)=>{const fromAngle=(h-90)*Math.PI/180;
  return <div className={wheel?'cs-wheel':'cs-sv'} role="slider" tabIndex={c.locked?-1:0} aria-label={wheel?'圆形色轮':'饱和度与明度'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s)} aria-valuetext={rounded([h,s,v])} style={wheel?{}:{backgroundColor:'hsl('+h+' 100% 50%)'}}
  onKeyDown={e=>{if(c.locked||!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'),dy=Number(e.key==='ArrowUp')-Number(e.key==='ArrowDown');if(wheel)hsv((h+dx+360)%360,s+dy,v);else hsv(h,s+dx,v+dy);}}
  onPointerDown={e=>{if(c.locked)return;e.currentTarget.setPointerCapture(e.pointerId);pad(e,wheel);}} onPointerMove={e=>{if(!c.locked&&e.currentTarget.hasPointerCapture(e.pointerId))pad(e,wheel);}} onPointerUp={()=>remember(c.hex)}>
  <i style={{left:(wheel?50+Math.cos(fromAngle)*s/2:s)+'%',top:(wheel?50+Math.sin(fromAngle)*s/2:100-v)+'%',background:c.hex}}/></div>;};
 const Eye=(window as unknown as {EyeDropper?:new()=>{open:()=>Promise<{sRGBHex:string}>}}).EyeDropper;
 return <fieldset disabled={c.locked} className="cs-picker"><div className="cs-pads">{area(false)}{area(true)}</div>
 <input className="cs-hue" type="range" aria-label="色相" min={0} max={360} value={h||(!s?hue:0)} onChange={e=>hsv(+e.target.value,s,v)}/>
 <div className="cs-values">{(Object.keys(values) as (keyof typeof values)[]).map(k=><label key={k}>{k}<input aria-label={k} value={focus===k?draft:typeof values[k]==='string'?c.hex:rounded(values[k] as number[])} onFocus={e=>{setFocus(k);starting.current=e.target.value;setDraft(e.target.value);}} onChange={e=>setDraft(e.target.value)} onBlur={e=>{if(focus===k&&starting.current!==e.target.value)commit(k,e.target.value);else setFocus('');}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>)}<label>透明度<input type="number" min="0" max="1" step=".01" value={c.alpha??1} onChange={e=>{if(e.currentTarget.validity.valid)onChange({...c,alpha:+e.target.value});}}/></label></div>
 <div className="cs-actions"><button onClick={()=>{const next=favorites.includes(c.hex)?favorites.filter(x=>x!==c.hex):[c.hex,...favorites].slice(0,100);setFavorites(next);localStorage.setItem('studio.colorStars',JSON.stringify(next));}}>{favorites.includes(c.hex)?'★ 已收藏单色':'☆ 收藏单色'}</button>
 {Eye&&<button onClick={async()=>{try{const {sRGBHex}=await new Eye().open();commit('HEX',sRGBHex);}catch{notice('系统吸管已关闭，也可在图片分析中取色');}}}>屏幕吸管</button>}</div>
 {[['收藏',favorites],['最近',recent]].map(([title,list])=>(list as string[]).length>0&&<div className="cs-mini" key={title as string}>{title as string}{(list as string[]).map(hex=><button key={hex} title={colorName(hex)+' '+hex} aria-label={hex} style={{background:hex}} onClick={()=>onChange({...c,hex})}/>)}</div>)}</fieldset>;
}
