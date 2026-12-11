import {useId,useRef,useState} from 'react';
import {Button,Pane,Search,Tabs} from './studio-ui';
import {MEDIA,mediaFor} from './studio-workflows';

export function ImageView({id,w,alt,className='',empty='请选择图片'}){
  const source=w?.localSources.find(row=>row.id===id)||mediaFor(id);
  if(!source)return <div className={'extra-empty '+className}>{empty}</div>;
  return <div className={'flow-image '+className}><img src={source.url||'reference/r05/media/'+source.file}
    alt={alt||source.label} loading="eager" /></div>;
}
const workMedia=['source','seated','portrait','wide','back','glass'];
export function WorkImage({id,className='',label}){
  const media=mediaFor(workMedia[id-1])||mediaFor('portrait');
  return <img className={'preview-art '+className} src={'reference/r05/media/'+media.file} alt={label||'第 '+id+' 张作品'}/>;
}
export function Grid({left,children,right,body=''}){
  return <div className={'flow-grid '+body}>{left}{children}{right}</div>;
}
export function Rail({title,children,bottom}){return <Pane title={title} className="flow-rail">
  <div className="studio-scroll flow-pad">{children}</div>{bottom&&<footer className="studio-actions">{bottom}</footer>}</Pane>;}
export function Middle({title,children,top,bottom}){return <Pane title={title} className="flow-main">
  {top&&<div className="studio-toolbar">{top}</div>}<div className="studio-scroll flow-pad">{children}</div>
  {bottom&&<footer className="studio-actions">{bottom}</footer>}</Pane>;}
export function Aside({title,children,bottom}){return <Pane title={title} className="flow-inspector">
  <div className="studio-scroll flow-pad">{children}</div>{bottom&&<footer className="studio-actions">{bottom}</footer>}</Pane>;}
export function Field({label,children}){
  return <label className="flow-field"><span>{label}</span>{children}</label>;
}
export function Check({label,checked,change,disabled=false}){
  return <label className="flow-check"><input type="checkbox" checked={checked} onChange={e=>change(e.target.checked)} disabled={disabled}/><span>{label}</span></label>;
}
export function Status({w}){return w.last?<p className={'flow-notice '+(w.last.ok?'':'flow-error')} role="status">{w.last.message}</p>:null;}
export function KeyValues({rows}){return <dl className="studio-def">{rows.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;}
export function LocalTabs({label,items,value,change}){return <Tabs className="row-tabs flow-tabs" label={label} options={items} active={value} change={change}/>;}
export function Confirm({show,title,message,commit}){
  show(title,<><p>{message}</p><p className="subtle">仅更新隔离样机。</p>
    <div className="flow-confirm"><Button className="studio-primary" onClick={()=>{commit();show(null);}}>确认模拟操作</Button></div></>);
}
export function openPicker({show,studio,act,title,multiple=false,pick,uploadOnly=false}){
  show(title,<Picker w={studio.workflow} uploadOnly={uploadOnly} pick={(ids,files)=>{
    if(files.length)act({type:'upload',files});
    pick(multiple?ids:ids[0]);
    show(null);
  }} multiple={multiple}/>);
}
function Picker({w,multiple,pick,uploadOnly}){
  const [selected,setSelected]=useState([]);
  const [query,setQuery]=useState('');
  const [uploads,setUploads]=useState([]);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const input=useRef(null);
  const busyRef=useRef(false);
  const id=useId();
  const rows=(uploadOnly?uploads:[...MEDIA,...w.localSources,...uploads]).filter(row=>row.label.includes(query.trim()));
  async function onFiles(list){
    if(busyRef.current)return;
    const files=[...list];
    if(!files.length||files.length>5||files.some(file=>!/^image\/(png|jpeg|webp)$/.test(file.type)||!file.size||file.size>12*1024*1024)){
      setStatus('请选择 1–5 张 PNG、JPEG 或 WebP，每张最多 12 MB。');return;
    }
    setStatus('正在校验本地图片');
    setBusy(true);busyRef.current=true;
    try{
      const next=await Promise.all(files.map(async file=>{
        const decoded=await createImageBitmap(file);
        if(decoded.width*decoded.height>24_000_000){decoded.close();throw Error('图片尺寸过大');}
        decoded.close();
        const url=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);
        });
        return {id:'file-'+crypto.randomUUID(),label:file.name,type:file.type,size:file.size,url,usage:'本地演示'};
      }));
      setUploads(current=>[...current,...next]);setSelected(multiple?next.map(item=>item.id):[next[0].id]);
      setStatus('文件已在本机读取，可选择使用。');
    }catch{setStatus('图片无法解码或尺寸过大。当前选择保持。');}
    finally{if(input.current)input.current.value='';setBusy(false);busyRef.current=false;}
  }
  function choose(item){setSelected(current=>multiple?(current.includes(item)?current.filter(x=>x!==item):current.length<5?[...current,item]:current):[item]);}
  return <div className="flow-picker">
    <Search label="搜索本地图片" value={query} change={setQuery}/>
    <div className="flow-drop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void onFiles(event.dataTransfer.files);}}>
      <label htmlFor={id}>拖入本地图片，或选择文件</label>
      <input id={id} ref={input} disabled={busy} type="file" accept="image/png,image/jpeg,image/webp" multiple={multiple}
        onChange={event=>void onFiles(event.currentTarget.files)}/>
    </div>
    <p className="subtle" role="status">{status||'当前使用隔离样机素材。可随时取消选择。'}</p>
    <div className="flow-picker-grid">{rows.map(row=><Button key={row.id} className="flow-pick-thumb" aria-label={row.label}
      aria-pressed={selected.includes(row.id)} onClick={()=>choose(row.id)}><ImageView id={row.id} w={{localSources:[...w.localSources,...uploads]}}/><span>{row.label}</span></Button>)}</div>
    {!rows.length&&<p>没有匹配图片。</p>}
    <Button className="studio-primary" disabled={busy||!selected.length} onClick={()=>pick(selected,uploads.filter(item=>selected.includes(item.id)))}>{uploadOnly?'导入':'选用'} {selected.length} 张</Button>
  </div>;
}
export function MediaChooser({props,title='选择图片',multiple=false,onPick}){
  return <Button className="studio-control" onClick={()=>openPicker({...props,title,multiple,pick:onPick})}>{title}</Button>;
}
export function Thumb({w,id,label,onClick,selected=false}){
  return <Button className="flow-pick-thumb" onClick={onClick} aria-pressed={selected}><ImageView id={id} w={w}/><span>{label}</span></Button>;
}
export function Explainer({show,title,children}){
  return <Button className="text-action" onClick={()=>show(title,children)}>查看专业解释</Button>;
}
