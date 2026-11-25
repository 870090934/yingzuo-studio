import {useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PortraitLook} from './PortraitLook';
import {createMockAdapter, type DemoReply} from './mockAdapter';
import {catalog, creations} from './scenarios';
import type {PortraitLookAdapter} from './view';

const replies:Record<DemoReply,string>={
  success:'正常回复',expired:'预览过期',blocked:'拒绝操作',
  'lost-applied':'结果未知 · 核对为已完成','lost-rejected':'结果未知 · 核对为拒绝'
};

function Demo(){
  const [creation,setCreation]=useState<string>(creations[0].key);
  const [reply,setReply]=useState<DemoReply>('success');
  const demo=useMemo(()=>createMockAdapter(),[]);
  const adapter=useMemo<PortraitLookAdapter>(()=>({...demo.adapter,dispatch(operation){
    setReply('success');
    return demo.adapter.dispatch(operation);
  }}),[demo]);
  return <>
    <header className="pl-demo-header">
      <div className="pl-brand"><i aria-hidden="true"/><strong>映作</strong><span>YINGZUO STUDIO</span></div>
      <span className="pl-sandbox">FE03 · 合成演示</span>
      <div className="pl-lab-controls">
        <label>创作<select aria-label="创作" value={creation} onChange={event=>setCreation(event.target.value)}>
          {creations.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
        </select></label>
        <label>下次模拟回执<select aria-label="下次模拟回执" value={reply} onChange={event=>{
          const next=event.target.value as DemoReply;
          demo.next(next);
          setReply(next);
        }}>
          {(Object.keys(replies) as DemoReply[]).map(key=><option key={key} value={key}>{replies[key]}</option>)}
        </select></label>
      </div>
    </header>
    <main className="pl-demo">
      <PortraitLook creationKey={creation} catalog={catalog} adapter={adapter} previewLabel="模拟预览"/>
    </main>
  </>;
}

const root=document.querySelector('#root');
if(!root)throw new Error('找不到 FE03 演示入口。');
createRoot(root).render(<Demo/>);
