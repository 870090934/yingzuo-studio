import {useRef,useState} from 'react';
import {bands,channels,modules,resetModule,parseCube,zones,type Recipe} from '../../shared/color/grading';
import {clamp} from '../../shared/color/color';
import type {Region} from '../../shared/color/extract';
export function GradeControls({r,change,region,notice}:{r:Recipe;change:(r:Recipe)=>void;region:Region;notice:(s:string)=>void}){
 const [module,setModule]=useState<typeof modules[number]>('base');
 const moduleLabels={base:'基础调整',wheels:'色轮',curves:'RGB 曲线',hsl:'HSL 分色',select:'选择性色彩',protect:'肤色与区域保护',lut:'3D LUT'};
 const [zone,setZone]=useState<typeof zones[number]>('mid'),[channel,setChannel]=useState<typeof channels[number]>('RGB'),[band,setBand]=useState(0);
 const [node,setNode]=useState(0),drag=useRef(-1);
 const patch=<K extends keyof Recipe>(k:K,v:Recipe[K])=>change({...r,[k]:v});
 const wheel=r.wheels[zone],setWheel=(p:Partial<typeof wheel>)=>patch('wheels',{...r.wheels,[zone]:{...wheel,...p}});
 const slider=(label:string,value:number,min:number,max:number,step:number,fn:(x:number)=>void)=><label className="cs-range" key={label}>{label}<input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e=>fn(+e.target.value)}/><output>{+value.toFixed(3)}</output></label>;
 const nodes=r.curves[channel],setNodes=(n:[number,number][])=>patch('curves',{...r.curves,[channel]:n});
 const pos=(e:React.PointerEvent<SVGSVGElement>)=>{const b=e.currentTarget.getBoundingClientRect();return [clamp((e.clientX-b.left)/b.width),clamp(1-(e.clientY-b.top)/b.height)] as [number,number];};
 const setPoint=(i:number,x:number,y:number)=>{if(!nodes[i])return;const n=[...nodes];n[i]=[i===0?0:i===n.length-1?1:Math.min(n[i+1][0]-.001,Math.max(n[i-1][0]+.001,x)),clamp(y)];setNodes(n);};
 const hsl=r.hsl[band],updateHsl=(i:number,v:number)=>{const n=structuredClone(r.hsl);n[band][i]=v;patch('hsl',n);};
 return <div className="cs-grade-controls"><label>调色模块<select aria-label="调色模块" value={module} onChange={e=>setModule(e.target.value as typeof module)}>{modules.map(k=><option key={k} value={k}>{moduleLabels[k]}</option>)}</select></label>
 <div className="cs-module-toolbar"><label><input type="checkbox" checked={!r.disabled?.includes(module)} onChange={e=>patch('disabled',e.target.checked?(r.disabled??[]).filter(k=>k!==module):[...new Set([...r.disabled??[],module])])}/>启用此模块</label><button onClick={()=>change(resetModule(r,module))}>重置此模块</button></div>
 {module==='base'&&<>
 {([['相对色温','temperature'],['相对色调','tint'],['饱和度','saturation'],['自然饱和度','vibrance']] as const).map(([name,k])=>slider(name,r[k],-1,1,.01,v=>patch(k,v)))}
 {r.algorithmVersion==='srgb-display-2'&&<><small>sRGB 显示域白平衡</small>{slider('艺术冷暖',r.warmth??0,-1,1,.01,v=>patch('warmth',v))}</>}
 </>}
 {module==='wheels'&&<><select aria-label="分级区域" value={zone} onChange={e=>setZone(e.target.value as typeof zone)}>{zones.map((k,i)=><option key={k} value={k}>{['阴影','中间调','高光','全局'][i]}</option>)}</select>
 <div className="cs-three-wheels">{zones.map((k,i)=>{const value=r.wheels[k];function move(e:React.PointerEvent<HTMLDivElement>){const b=e.currentTarget.getBoundingClientRect(),x=(e.clientX-b.left)/b.width-.5,y=(e.clientY-b.top)/b.height-.5;setZone(k);patch('wheels',{...r.wheels,[k]:{...value,hue:(Math.atan2(y,x)*180/Math.PI+450)%360,strength:clamp(2*Math.hypot(x,y))}});}return <div key={k} className={k===zone?'chosen':''}><small>{['阴影','中间调','高光','全局'][i]}</small><div className="cs-wheel cs-grade-wheel" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e);}}><i style={{left:(50+50*value.strength*Math.sin(value.hue*Math.PI/180))+'%',top:(50-50*value.strength*Math.cos(value.hue*Math.PI/180))+'%'}}/></div></div>;})}</div>
 {slider('色轮色相',wheel.hue,0,360,1,hue=>setWheel({hue}))}{slider('调色强度',wheel.strength,0,1,.01,strength=>setWheel({strength}))}{slider('分区亮度',wheel.lightness,-1,1,.01,lightness=>setWheel({lightness}))}
 {slider('明暗平衡',r.balance,-1,1,.01,v=>patch('balance',v))}{slider('分区混合',r.blend,0,1,.01,v=>patch('blend',v))}
 </>}
 {module==='curves'&&<><select aria-label="曲线通道" value={channel} onChange={e=>{setChannel(e.target.value as typeof channel);setNode(0);}}>{channels.map(k=><option key={k}>{k}</option>)}</select>
 <svg aria-label="色调曲线，点击添加或拖动节点" viewBox="0 0 200 120" preserveAspectRatio="none" className="cs-curve" onPointerDown={e=>{const [x,y]=pos(e);let i=nodes.findIndex(p=>Math.abs(p[0]-x)<.04);if(i<0){if(nodes.length>=64)return;i=nodes.findIndex(p=>p[0]>x);if(i<1)return;setNodes([...nodes.slice(0,i),[x,y],...nodes.slice(i)]);}drag.current=i;setNode(i);e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)&&drag.current>=0)setPoint(drag.current,...pos(e));}} onPointerUp={()=>drag.current=-1}>
 <path d="M0 120L200 0" stroke="#9b8d88" strokeDasharray="3 4"/><polyline points={nodes.map(([x,y])=>[x*200,(1-y)*120].join(',')).join(' ')} fill="none" stroke="#fa4384" strokeWidth="2"/>{nodes.map(([x,y],i)=><circle key={i} cx={x*200} cy={(1-y)*120} r="3.5" fill={i===node?'#fb4384':'white'}/>)}</svg>
 <div className="cs-actions"><button onClick={()=>{const sorted=nodes.slice(1).map((p,i)=>({d:p[0]-nodes[i][0],i})).sort((a,b)=>b.d-a.d)[0];if(nodes.length>=64)return;const i=sorted.i+1;setNodes([...nodes.slice(0,i),[(nodes[i-1][0]+nodes[i][0])/2,(nodes[i-1][1]+nodes[i][1])/2],...nodes.slice(i)]);setNode(i);}}>新增节点</button><select aria-label="曲线节点" value={Math.min(node,nodes.length-1)} onChange={e=>setNode(+e.target.value)}>{nodes.map((_,i)=><option key={i} value={i}>节点 {i+1}</option>)}</select><button disabled={!node||node>=nodes.length-1} onClick={()=>{setNodes(nodes.filter((_,i)=>i!==node));setNode(0);}}>删除节点</button></div>
 {slider('节点输出',nodes[node]?.[1]??0,0,1,.005,v=>setPoint(node,nodes[node][0],v))}
 </>}
 {module==='hsl'&&<><select aria-label="HSL 色域" value={band} onChange={e=>setBand(+e.target.value)}>{bands.map((b,i)=><option key={b} value={i}>{b}</option>)}</select>
 {['色相偏移','饱和度偏移','亮度偏移'].map((n,i)=>slider(n,hsl[i],i? -100:-180,i?100:180,1,x=>updateHsl(i,x)))}
 </>}
 {(['select','protect'] as const).filter(k=>k===module).map(k=><section key={k}><h3>{k==='select'?'选择性色彩':'肤色与区域保护'}</h3>
 {([['中心色相','hue',360],['色相宽度','width',180],['最低饱和度','sMin',1],['最高饱和度','sMax',1],['最低亮度','lMin',1],['最高亮度','lMax',1],['羽化','feather',1]] as const).map(([n,key,max])=>slider(n,r[k][key],0,max,max>1?1:.01,x=>{const changed={...r[k],[key]:x};if(changed.sMin<=changed.sMax&&changed.lMin<=changed.lMax)patch(k,changed);}))}
 {k==='select'?<>{slider('选区色相偏移',r.select.shift,-180,180,1,v=>patch('select',{...r.select,shift:v}))}{slider('选区饱和偏移',r.select.sat,-1,1,.01,v=>patch('select',{...r.select,sat:v}))}{slider('选区亮度偏移',r.select.light,-1,1,.01,v=>patch('select',{...r.select,light:v}))}</>:<>{slider('保护强度',r.protect.amount,0,1,.01,v=>patch('protect',{...r.protect,amount:v}))}{r.algorithmVersion==='srgb-display-2'?<><label>保护范围<select value={r.protect.maskMode??(r.protect.regionOnly?'rectangle':'range')} onChange={e=>patch('protect',{...r.protect,maskMode:e.target.value as Recipe['protect']['maskMode'],rect:{...region}})}><option value="range">色域</option><option value="rectangle">框选</option><option value="intersection">色域与框选交集</option></select></label><button onClick={()=>patch('protect',{...r.protect,rect:{...region}})}>使用当前选框</button>{slider('空间羽化',r.protect.spatialFeather??0,0,1,.01,v=>patch('protect',{...r.protect,spatialFeather:v}))}</>:<label><input type="checkbox" checked={r.protect.regionOnly} onChange={e=>patch('protect',{...r.protect,regionOnly:e.target.checked,rect:{...region}})}/>使用当前框选区域保护</label>}</>}</section>)}
 {module==='lut'&&<><input type="file" accept=".cube" aria-label="导入 CUBE LUT" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>16*1024*1024)throw Error('LUT 超过 16 MiB');patch('lut',parseCube(await f.text(),f.name));}catch(err){notice((err as Error).message);}}}/>
 {r.lut&&<><p>{r.lut.name} · {r.lut.size} 阶</p>{slider('LUT 强度',r.lutStrength,0,1,.01,v=>patch('lutStrength',v))}<button onClick={()=>patch('lut',undefined)}>移除 LUT</button></>}</>}</div>;
}
