import {useRef,useState} from 'react';
import seeds from '../../shared/color/palettes.json';
import {harmonies,harmonize,palette,readPalette,swatch,uid,weights,type Color,type Palette} from '../../shared/color/color';
import {adjust,adjustments} from '../../shared/color/perceptual';
import {parseImport,type ImportResult} from '../../shared/color/import';
import {designJSON} from '../../shared/color/assets';
import {Picker} from './Picker';
import {PastePalette} from './PastePalette';
import {PaletteBand} from './PaletteBand';
import {downloadBlob} from '../api';
export const presets=seeds.map(readPalette);
export function Designer({p,set,active,select,notice,saved=[]}:{saved?:Palette[];p:Palette;set:(p:Palette)=>void;active:string;select:(id:string)=>void;notice:(s:string)=>void}){
 const [tool,setTool]=useState('编辑色块'),[search,setSearch]=useState('');
 const tools=['编辑色块','管理色板','自动配色','批量调整'];
 const c=p.colors.find(x=>x.id===active)??p.colors[0],idx=p.colors.indexOf(c);
 const [scheme,setScheme]=useState<keyof typeof harmonies>('邻近色'),[variation,setVariation]=useState(26),[angle,setAngle]=useState(30),[count,setCount]=useState(p.colors.length);
 const [op,setOp]=useState<typeof adjustments[number]>('旋转色相'),[amount,setAmount]=useState(25),[mix,setMix]=useState(presets[0].id),[importing,showImport]=useState(false),[raw,setRaw]=useState(''),[imports,setImports]=useState<ImportResult>(),[candidate,setCandidate]=useState<Palette>(),[format,setFormat]=useState('JSON');
 const partners=[...presets,...saved.filter(s=>!presets.some(p=>p.id===s.id))];const dragged=useRef(''),proportion=weights(p.colors);
 const change=(v:Color)=>set({...p,colors:p.colors.map(x=>x.id===v.id?v:x)});
 function move(id:string,dest:number){const from=p.colors.findIndex(c=>c.id===id);if(from<0||from===dest||dest<0||dest>=p.colors.length)return;const colors=[...p.colors];colors.splice(dest,0,colors.splice(from,1)[0]);set({...p,colors});}
 function add(copy:boolean){if(p.colors.length>=24)return;const color=copy?{...c,id:uid(),locked:false}:swatch('#808080');set({...p,colors:[...p.colors,color]});select(color.id);}
 function generate(){
  const n=Math.max(count,p.colors.reduce((n,c,i)=>c.locked?i+1:n,1)),colors=p.colors.slice(0,n);
  while(colors.length<n)colors.push({...swatch(c.hex),id:'harmony-'+colors.length+'-'+p.id});
  setCandidate(harmonize({...p,colors},c.hex,scheme,variation,0,angle,n));
 }
 function usePalette(next:Palette){
  set(next);setTool('编辑色块');select(next.colors[0].id);setCount(next.colors.length);setCandidate(undefined);
 }
 const strip=(colors:Color[])=><div className="cs-band">{colors.map(x=><i key={x.id} title={x.hex} style={{background:x.hex,flex:x.weight||.2}}/>)}</div>;
 return <div className="cs-cols cs-design-layout"><aside className="cs-design-presets"><h2>配色预设</h2><input type="search" aria-label="搜索配色预设" placeholder="搜索预设" value={search} onChange={e=>setSearch(e.target.value)}/>{presets.filter(x=>x.name.includes(search.trim())).map(x=><button className="cs-preset" key={x.id} aria-label={x.name} aria-pressed={x.id===p.id} onClick={()=>usePalette(structuredClone(x))}>{strip(x.colors)}{x.name}</button>)}</aside>
 <section><div className="cs-design-title"><h2>{p.name}</h2><select aria-label="切换配色预设" value={presets.some(x=>x.id===p.id)?p.id:''} onChange={e=>{const next=presets.find(x=>x.id===e.target.value);if(next)usePalette(structuredClone(next));}}><option value="" disabled>选择预设</option>{presets.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><PastePalette adopt={usePalette}/></div><PaletteBand palette={p} selected={c.id} onMove={move} onChange={set} onSelect={id=>{select(id);setTool('编辑色块');setCandidate(undefined);}}/>
 <div className="cs-tool-tabs" role="group" aria-label="配色工具">{tools.map(t=><button key={t} aria-pressed={t===tool} onClick={()=>{setTool(t);setCandidate(undefined);}}>{t}</button>)}</div>
 {tool==='编辑色块'&&<><Picker c={c} onChange={change} notice={notice}/>
 </>}
 {tool==='管理色板'&&<><div className="cs-swatches">{p.colors.map(x=><button key={x.id} draggable onDragStart={()=>dragged.current=x.id} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(dragged.current,p.colors.indexOf(x));}} aria-pressed={x.id===c.id} onClick={()=>select(x.id)}><i style={{background:x.hex}}/>{x.locked?'🔒 ':''}{x.name||x.hex}</button>)}</div>
 <div className="cs-actions"><button disabled={p.colors.length>=24} onClick={()=>add(false)}>添加色块</button><button disabled={p.colors.length>=24} onClick={()=>add(true)}>复制</button><button disabled={c.locked||p.colors.length<2} onClick={()=>set({...p,colors:p.colors.filter(x=>x.id!==c.id)})}>删除</button><button disabled={!idx} onClick={()=>move(c.id,idx-1)}>前移</button><button disabled={idx===p.colors.length-1} onClick={()=>move(c.id,idx+1)}>后移</button></div>
 </>}
 {tool==='自动配色'&&<><div className="cs-fields"><label>关系<select value={scheme} onChange={e=>setScheme(e.target.value as typeof scheme)}>{Object.keys(harmonies).map(k=><option key={k}>{k}</option>)}</select></label><label>色数<input type="number" min="1" max="24" value={count} onChange={e=>{if(e.target.validity.valid)setCount(+e.target.value);}}/></label><label>邻近／分裂夹角<input type="number" min="1" max="89" value={angle} onChange={e=>{if(e.target.validity.valid)setAngle(+e.target.value);}}/></label><label>明度与彩度变化<input type="range" min="0" max="75" value={variation} onChange={e=>setVariation(+e.target.value)}/></label></div><button onClick={generate}>预览自动配色</button>
 </>}
 {tool==='批量调整'&&<><div className="cs-actions"><select value={op} onChange={e=>setOp(e.target.value as typeof op)}>{adjustments.map(k=><option key={k}>{k}</option>)}</select><input aria-label="调整量" type="number" min="-100" max="100" value={amount} onChange={e=>{if(e.target.validity.valid)setAmount(+e.target.value);}}/><button onClick={()=>setCandidate(adjust(p,op,amount,c.hex))}>预览调整</button></div>
 <div className="cs-actions"><select aria-label="第二组配色" value={mix} onChange={e=>setMix(e.target.value)}>{partners.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><button onClick={()=>{const b=partners.find(s=>s.id===mix)!;setCandidate({...p,colors:p.colors.map((c,i)=>adjust({...p,colors:[c]},'向选色插值',amount,b.colors[Math.floor(i*b.colors.length/p.colors.length)].hex).colors[0])});}}>预览两组配色插值</button></div>
 </>}
 {candidate&&<div className="cs-review"><strong>候选配色 · {candidate.name}</strong>{strip(candidate.colors)}<button onClick={()=>{usePalette(candidate);}}>采用候选配色</button><button onClick={()=>setCandidate(undefined)}>取消候选</button></div>}</section>
 <aside><h2>色块属性</h2><label>色块名称<input disabled={c.locked} value={c.name??''} onChange={e=>change({...c,name:e.target.value})}/></label><label>用途<input disabled={c.locked} value={c.role} onChange={e=>change({...c,role:e.target.value})}/></label>
 <label>设计权重<input disabled={c.locked} type="number" min="0" value={c.weight} onChange={e=>{if(e.target.validity.valid)change({...c,weight:+e.target.value});}}/></label><label><input type="checkbox" checked={c.locked} onChange={e=>change({...c,locked:e.target.checked})}/>锁定色块</label>
 {c.sourcePercent!==undefined&&<p>样片统计 {c.sourcePercent.toFixed(1)}%{c.legacyRole?' · 原角色 '+c.legacyRole:''}</p>}<p>{proportion?'相对设计权重 '+proportion[idx].toFixed(1)+'%':'全部权重为零，请调整后再应用'}</p>
 <h3>配色文件</h3><button onClick={()=>showImport(!importing)}>导入配色</button>
 {importing&&<><textarea aria-label="待解析配色" rows={4} placeholder="HEX、RGB、HSL、CSV、CSS、JSON 或 Coolors 链接" value={raw} onChange={e=>{setRaw(e.target.value);setImports(undefined);}}/><input aria-label="导入配色文件" type="file" accept=".json,.txt,.csv,.css,.gpl,.aco,.ase" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>2*1024*1024)throw Error('文件超过 2 MiB');const {readPaletteFile}=await import('../../shared/color/swatch-files');setImports(await readPaletteFile(f));}catch(err){notice((err as Error).message);}}}/>
 <button onClick={()=>setImports(parseImport(raw))}>解析并预览</button>{imports&&<div className="cs-review">{imports.errors.length>0&&<p role="alert">未解析 {imports.errors.slice(0,25).join('、')}</p>}{imports.palettes.map((x,i)=><div key={i}>{strip(x.colors)}<small>{x.colors.length} 色 · {x.colors.length-new Set(x.colors.map(c=>c.hex)).size} 个重复色值</small><button onClick={()=>{usePalette(x);setImports(undefined);showImport(false);}}>采用 {x.name}</button></div>)}<button onClick={()=>{setImports(undefined);showImport(false);}}>取消导入</button></div>}</>}
 <select aria-label="导出格式" value={format} onChange={e=>setFormat(e.target.value)}>{['JSON','CSV','HEX'].map(x=><option key={x}>{x}</option>)}</select>{format!=='JSON'&&<small>此格式仅导出色值。</small>}<button onClick={()=>downloadBlob(new Blob([format==='JSON'?JSON.stringify(designJSON(p),null,2):p.colors.map(c=>c.hex).join(format==='CSV'?',':'\n')]),p.name+'.'+(format==='HEX'?'txt':format.toLowerCase()))}>导出配色</button>
 </aside></div>;
}
