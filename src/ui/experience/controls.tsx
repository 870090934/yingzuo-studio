import {useRef,type KeyboardEvent,type PointerEvent} from 'react';
import type {ExperienceCommand} from './contract';

export function CommandButton({command,label,primary=false,reasonId,id,keyShortcut}:{
  command:ExperienceCommand;label:string;primary?:boolean;reasonId?:string;id?:string;keyShortcut?:string;
}){
  return <button type="button" className={primary?'yz-x-primary':undefined} id={id} aria-keyshortcuts={keyShortcut}
    disabled={!command.available} aria-describedby={!command.available?reasonId:undefined}
    title={command.available?undefined:command.reason}
    onClick={command.available?command.run:undefined}>{label}</button>;
}

export function Divider({label,value,position,onMove,onCommit}:{
  label:string;value:number;position?:string;onMove(delta:number):void;onCommit():void;
}){
  const drag=useRef<number|undefined>(undefined);
  function begin(event:PointerEvent<HTMLDivElement>){
    if(!event.isPrimary||event.button!==0)return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current=event.clientX;
  }
  function move(event:PointerEvent<HTMLDivElement>){
    if(drag.current===undefined||!event.currentTarget.hasPointerCapture(event.pointerId))return;
    onMove(event.clientX-drag.current);
    drag.current=event.clientX;
  }
  function end(){
    if(drag.current===undefined)return;
    drag.current=undefined;
    onCommit();
  }
  function key(event:KeyboardEvent<HTMLDivElement>){
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();
    onMove(event.key==='ArrowRight'?18:-18);
    onCommit();
  }
  return <div className={'yz-x-divider'+(position===undefined?'':' yz-x-divider-positioned')} role="separator"
    aria-label={label} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}
    tabIndex={0} style={position===undefined?undefined:{insetInlineStart:position}}
    onPointerDown={begin} onPointerMove={move} onLostPointerCapture={end} onKeyDown={key}/>;
}
