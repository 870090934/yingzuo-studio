import {useState} from 'react';
import {Button} from './studio-ui';
import {Check,KeyValues} from './studio-flow-ui';

const kinds={
  '确认输出':'仅处理所选反推、拆解或白模。',
  '一键生成':'按本轮加工依赖就绪后生成；适用单张创作。',
  '生成':'只使用当前选中、就绪的正文及参考。',
};
const outputs=['反推','拆解','白模'];

export function ExecutionDraft({title,mode,plan,source,close,preview,act}){
  const [items,setItems]=useState([]);
  const needsOutput=title==='确认输出'||title==='一键生成';
  const blocked=needsOutput&&mode==='局部修改'?'局部修改沿唯一底图生成。':title==='一键生成'&&mode==='系列'
    ?'系列请使用「生成」或「确认输出」。'
    :needsOutput&&!source?'请先勾选一个有效主样片。'
    :needsOutput&&!items.length?'请明确勾选要处理的输出。':'';
  function save(){
    act({type:'execution-create',title,mode,source,outputs:items,plan});
    close();
  }
  return <>
    <p className="mock-label">独立样机 · 本地任务演示</p>
    <p>{kinds[title]}</p>
    <KeyValues rows={[[ '当前创作',mode],['主样片',source||'未参与'],['实际费用','未知'],['真实通道','未使用']]}/>
    {needsOutput&&<fieldset className="flow-group"><legend>本轮加工输出</legend>
      {outputs.map(value=><Check key={value} label={value} checked={items.includes(value)}
        change={checked=>setItems(previous=>checked?[...previous,value]:previous.filter(item=>item!==value))}/>)}
    </fieldset>}
    {!needsOutput&&(plan.text?<details><summary>本次确切正文</summary><pre>{plan.text}</pre></details>:<p>当前正文未参与。</p>)}
    {blocked&&<p className="flow-notice">{blocked}</p>}
    <div className="flow-confirm">
      <Button className="studio-control" onClick={preview}>打开执行预检</Button>
      <Button className="studio-primary" disabled={!!blocked} onClick={save}>保存本地任务草稿</Button>
    </div>
  </>;
}

export function LocalTaskList({work,act}){
  if(!work.executionDrafts.length)return null;
  return <div className="flow-task-list">
    {work.executionDrafts.map(row=><details key={row.id} className="flow-group">
      <summary>{row.title} · {row.id} <span>{row.status}</span></summary>
      <p>隔离样机 · 未发往通道 · 不计费</p>
      <KeyValues rows={[[ '原操作号',row.id],['冻结范围',row.plan.target],
        ['加工输出',row.outputs.join('、')||'无'],['视觉输入',row.plan.photos.join('、')||'无'],
        ['核对次数',String(row.checks)]]}/>
      {row.plan.text&&<details><summary>当次正文</summary><pre>{row.plan.text}</pre></details>}
      <div className="studio-toolbar">
        {row.status==='本地待确认'&&<Button className="studio-control" onClick={()=>act({type:'execution-transition',id:row.id,command:'disconnect'})}>模拟断开</Button>}
        {row.status==='模拟待核对'&&<Button className="studio-control" onClick={()=>act({type:'execution-transition',id:row.id,command:'check'})}>核对原任务</Button>}
        {row.status==='本地待确认'&&<Button className="studio-control" onClick={()=>act({type:'execution-transition',id:row.id,command:'cancel'})}>取消本地草稿</Button>}
      </div>
    </details>)}
  </div>;
}
