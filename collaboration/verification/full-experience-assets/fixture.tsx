import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Assets} from '../../../src/ui/Assets';
import {Characters} from '../../../src/ui/Characters';
import {CategoryReversePanel} from '../../../src/ui/category-reverse/CategoryReversePanel';
import {Modal} from '../../../src/ui/common';
import {getState} from '../../../src/ui/api';
import type {AppState} from '../../../src/shared/types';

function Fixture(){
 const [state,setState]=useState<AppState>();
 const [surface,setSurface]=useState('');
 const [assetId,setAssetId]=useState<string>();
 const [picked,setPicked]=useState('');
 const [note,setNote]=useState('');
 const refresh=async()=>setState(await getState());
 useEffect(()=>{
  void refresh();
  chrome.runtime.onMessage.addListener(listener);
  function listener(message:{event?:string}){if(message.event==='changed')void refresh();}
  return ()=>chrome.runtime.onMessage.removeListener(listener);
 },[]);
 if(!state)return <p role="status">读取隔离资料</p>;
 const close=()=>{setSurface('');setAssetId(undefined);};
 const assets=(inline:boolean)=><Assets state={state} notify={setNote} view={assetId} onView={setAssetId}
  onContinue={()=>{}} onUseSource={id=>setPicked(id)} onUseReference={async id=>setPicked(id)}
  surface={inline?{getScrollHost:()=>document.querySelector<HTMLElement>('[data-test-scroll]')}:undefined}/>;
 const characters=(inline:boolean)=><Characters state={state} notify={setNote} onClose={close}
  onPickForWorkbench={inline?id=>{setPicked(id);close();}:undefined}/>;
 return <main>
  <div className="toolbar">
   <button onClick={()=>setSurface('assets')}>独立素材页</button>
   <button onClick={()=>setSurface('asset-modal')}>旧素材弹窗</button>
   <button onClick={()=>setSurface('cards')}>独立人物页</button>
   <button onClick={()=>setSurface('card-modal')}>旧人物弹窗</button>
   <button onClick={()=>setSurface('reverse')}>分类反推面板</button>
   <button onClick={()=>void refresh()}>重读隔离资料</button>
   {surface&&<button onClick={close}>退出独立页</button>}
  </div>
  <output data-picked>{picked}</output><output data-note>{note}</output>
  {surface==='assets'&&<div data-test-scroll style={{height:365,overflowY:'auto'}}>{assets(true)}</div>}
  {surface==='asset-modal'&&<Modal title="旧资产宿主" onClose={close} wide>{assets(false)}</Modal>}
  {surface==='cards'&&<div data-test-scroll style={{maxHeight:760,overflowY:'auto'}}>{characters(true)}</div>}
  {surface==='card-modal'&&<Modal title="旧人物宿主" onClose={close} wide>{characters(false)}</Modal>}
  {surface==='reverse'&&<Modal title="分类反推" onClose={close} wide><CategoryReversePanel state={state}
   onDraftChanged={()=>void refresh()} onAssetsChanged={()=>void refresh()}/></Modal>}
 </main>;
}
createRoot(document.getElementById('surface')!).render(<Fixture/>);
