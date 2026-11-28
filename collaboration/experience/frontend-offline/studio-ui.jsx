import {useId,useLayoutEffect,useRef,useState} from 'react';

export function Button({className='',type='button',children,...props}){
  return <button type={type} className={('ui-button '+className).trim()} {...props}>{children}</button>;
}
export function NativeSelect({className='',children,...props}){
  return <select className={('ui-select '+className).trim()} {...props}>{children}</select>;
}
export function Tabs({label,options,active,change,className=''}){
  return <nav aria-label={label} className={'tabs ui-tabs '+className}>
    {options.map(item=><Button key={item} onClick={()=>change(item)} aria-pressed={active===item}
      className={active===item?'current selected':''}>{item}</Button>)}
  </nav>;
}
export function Switch({label,ariaLabel,checked,onChange}){
  return <label className="ui-switch toggle">{label&&<span>{label}</span>}
    <input type="checkbox" aria-label={ariaLabel} checked={checked} onChange={onChange}/>
    <span className="switch" aria-hidden="true"/>
  </label>;
}
function NumericMeterValue({name,value,min,max,step,change,disabled}){
  const [draft,setDraft]=useState(null);
  function commit(){
    const raw=Number(draft);
    if(draft!==null&&draft.trim()&&Number.isFinite(raw)&&!disabled){
      const bounded=Math.max(min,Math.min(max,raw));
      const snapped=min+Math.round((bounded-min)/step)*step;
      change(Number(Math.max(min,Math.min(max,snapped)).toFixed(5)));
    }
    setDraft(null);
  }
  return <input className="ui-meter-number" aria-label={name+'数值'} type="number" min={min} max={max} step={step}
    value={draft??value} disabled={disabled} onChange={event=>setDraft(event.target.value)} onBlur={commit}
    onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}/>;
}

export function Meter({label,value,min=0,max=100,step=1,unit='',change,className='',accessibleName,numeric=false,disabled=false}){
  const name=accessibleName||label;
  return <div className={'ui-meter '+className}><span>{label}</span>
    <input aria-label={name} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
      onChange={event=>change(Number(event.target.value))} style={{'--level':(value-min)/(max-min)*100+'%'}}/>
    {numeric?<NumericMeterValue name={name} value={value} min={min} max={max} step={step} change={change} disabled={disabled}/>
      :<output>{unit?value+unit:step<1?value.toFixed(2):value}</output>}</div>;
}
export function Icon({name,size=14}){
  const paths={
    brand:'M4 3h12l-5.5 6.5 5.5 7.5H4l5.5-7.5L4 3Z',
    folder:'M3 5h5l2 2h7v9H3z',
    grid:'M3.5 3.5h5.5v5.5H3.5zm7.5 0h5.5v5.5H11zM3.5 11h5.5v5.5H3.5zm7.5 0h5.5v5.5H11z',
    list:'M6.5 5h10m-10 5h10m-10 5h10M3.5 5h.2m-.2 5h.2m-.2 5h.2',
    search:'M13.2 13.2 17 17M14.5 9A5.5 5.5 0 1 1 3.5 9a5.5 5.5 0 0 1 11 0Z',
    star:'M10 2.5 12.3 7l5 .7-3.6 3.5.9 5-4.6-2.4L5.4 16l.9-4.9-3.6-3.4 5-.7Z',
    camera:'M4.5 5h3L9 3.5h2l1.5 1.5h3A2 2 0 0 1 17.5 7v7a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM13 10.5a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
    lock:'M6 8V6a4 4 0 0 1 8 0v2M4 8h12v9H4z',
    layers:'m3 7 7-4 7 4-7 4Zm0 4 7 4 7-4m-14 4 7 4 7-4',
    scene:'M3 3h14v14H3zm0 11 5-5 3 3 2-2 4 4M12 7h1',
    expand:'M7 3H3v4m10-4h4v4m0 6v4h-4M3 13v4h4',
    sparkle:'M10 2v5m0 6v5M2 10h5m6 0h5M4 4l3 3m6 6 3 3m0-12-3 3m-6 6-3 3',
    mix:'M6 3H3v3m11-3h3v3m0 8v3h-3M3 14v3h3m1-7h6m-3-3v6',
  };
  return <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}

export function Selectable({children,selected,onClick,label,small=false}){
  return <Button type="button" className={'photo '+(small?'mini ':'')+(selected?'selected':'')}
    aria-label={label} aria-pressed={selected===undefined?undefined:selected} onClick={onClick}>{children}</Button>;
}

export function Dialog({modal,close}){
  const dialog=useRef(null);
  const closeButton=useRef(null);
  const heading=useId();
  useLayoutEffect(()=>{
    const node=dialog.current;
    const origin=document.activeElement;
    node.showModal();
    (node.querySelector('[data-initial-focus]')||closeButton.current)?.focus();
    return ()=>{
      node.close();
      if(origin instanceof HTMLElement&&origin.isConnected){
        origin.focus({preventScroll:true});
      }
    };
  },[]);
  return <dialog ref={dialog} aria-labelledby={heading} onCancel={event=>{event.preventDefault();close();}}>
    <div className="dialog-head"><h2 id={heading}>{modal.title}</h2>
      <Button ref={closeButton} type="button" aria-label="关闭" onClick={close}>×</Button></div>
    <div className="dialog-body">{modal.content}</div>
  </dialog>;
}

export const toggleId=(items,id)=>items.includes(id)?items.filter(item=>item!==id):[...items,id];
export function Art({crop,label='',className='',style}) {
  if(!crop)return <span className={'studio-art art-empty '+className} aria-hidden="true">◫</span>;
  const {page,x,y,w,h}=crop;
  return <span className={'studio-art '+className} role={label?'img':undefined} aria-label={label||undefined}
    style={{...style,backgroundImage:'url("reference/UI-0'+page+'.png")',backgroundSize:(100000/w)+'% '+(56300/h)+'%',
      backgroundPosition:(100*x/(1000-w))+'% '+(100*y/(563-h))+'%'}}/>;
}
export function Tags({items}){return <span className="studio-tags">{items.map(item=><span key={item}>{item}</span>)}</span>;}
export function Filter({label,value,options,change}){
  return <NativeSelect className="studio-control" aria-label={label} value={value} onChange={event=>change(event.target.value)}>
    {options.map(option=><option key={option}>{option}</option>)}
  </NativeSelect>;
}
export function Search({label,value,change}){
  return <label className="studio-search"><span aria-hidden="true"><Icon name="search" size={14}/></span><input value={value}
    aria-label={label} placeholder={label} onChange={event=>change(event.target.value)}/></label>;
}
export function Pane({title,children,className='',right}){
  return <section className={'studio-pane '+className} aria-label={title}>
    <header className="studio-pane-head"><h2>{title}</h2>{right}</header>{children}
  </section>;
}
export function Group({title,children,open=true}){
  return <details className="studio-group" open={open}><summary>{title}</summary>{children}</details>;
}
export function ChoiceList({title,items,active,choose}){
  return <div className="choice-list" aria-label={title}>{items.map(item=>{
    const [label,count]=Array.isArray(item)?item:[item,undefined];
    return <Button key={label} type="button" onClick={()=>choose(label)} aria-pressed={label===active}
      className={label===active?'active':''}><span><i aria-hidden="true"><Icon name="folder" size={13}/></i>{label}</span>{count!==undefined&&<span>{count}</span>}</Button>;
  })}</div>;
}
