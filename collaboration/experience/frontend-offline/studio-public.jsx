import {useLayoutEffect,useRef} from 'react';
import {Button,toggleId} from './studio-ui';

export function MediaMenu({entry,close,studio,patch,go,show}){
  const panel=useRef(null);
  useLayoutEffect(()=>{
    const element=panel.current;
    const origin=document.activeElement;
    element.querySelector('button')?.focus();
    const outside=event=>{if(!element.contains(event.target))close();};
    const keyboard=event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close();return;}
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
      event.preventDefault();
      const items=[...element.querySelectorAll('button')],i=items.indexOf(document.activeElement);
      const next=event.key==='Home'?0:event.key==='End'?items.length-1:(i+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
      items[next]?.focus();
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',keyboard,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',keyboard,true);
      if(origin instanceof HTMLElement&&origin.isConnected&&origin.getClientRects().length)origin.focus({preventScroll:true});
    };
  },[]);
  const field=(entry.id[0]==='a'||entry.id.startsWith('file-'))?'asset':entry.id[0]==='r'?'reference':'preset';
  const route=field==='asset'?'assets':field==='reference'?'references':'library';
  const favorite=studio.favorites.includes(entry.id);
  const actions=[
    ['查看详情',()=>{patch({[field]:entry.id});go(route);}],
    [favorite?'取消收藏':'收藏',()=>patch({favorites:toggleId(studio.favorites,entry.id)})],
    ['复制名称',()=>show('素材名称',<input className="studio-control" readOnly value={entry.title} data-initial-focus onFocus={event=>event.currentTarget.select()}/>)],
  ];
  return <div ref={panel} className="flow-context-menu" role="menu" aria-label="媒体快捷操作"
    style={{left:Math.max(4,Math.min(entry.x,innerWidth-200)),top:Math.max(4,Math.min(entry.y,innerHeight-150))}}>
    {actions.map(([title,run])=><Button key={title} role="menuitem" onClick={()=>{close();run();}}>{title}</Button>)}
  </div>;
}
