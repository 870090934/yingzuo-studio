import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import type {AppState} from '../../shared/types';
import {isClassifiedAsset} from '../../shared/category-reverse-actions';
import {Assets} from '../Assets';
import {getState} from '../api';
import {AssetImage,Modal} from '../common';

export type Source={id:string;name:string;createdAt:number;collection:string;tags:string[];character?:string};

function AssetLibraryPicker({active,onPick,onClose}:{active?:string;onPick:(id:string,source?:Source)=>boolean;onClose:()=>void}){
 const [state,setState]=useState<AppState>(),[error,setError]=useState('');
 useEffect(()=>{
  let live=true;
  getState().then(current=>{
   if(live)setState({...current,assets:current.assets.filter(asset=>!isClassifiedAsset(asset))});
  }).catch(e=>{if(live)setError(e.message);});
  return ()=>{live=false;};
 },[]);
 return createPortal(<Modal title="从资产库选择样片" wide onClose={onClose}>
  {state?<Assets state={state} activeId={active} pick={id=>{if(onPick(id,state.assets.find(asset=>asset.id===id)))onClose();}}/>:<p role="status">{error||'正在读取资产库…'}</p>}
 </Modal>,document.body);
}

export function SourcePicker({sources,active,onPick}:{sources:Source[];active?:string;onPick:(id:string,source?:Source)=>boolean}){
 const [open,setOpen]=useState(false);
 const source=sources.find(a=>a.id===active);
 return <div className="cs-assets">
  <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>
   {source&&<AssetImage id={source.id} alt="当前图源"/>}{source?'更换样片 · '+source.name:'从映作资产库选图'}
  </button>
  {open&&<AssetLibraryPicker active={active} onPick={onPick} onClose={()=>setOpen(false)}/>}
 </div>;
}
