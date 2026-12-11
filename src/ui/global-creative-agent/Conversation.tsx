import type {ConversationEntry, PlanView} from './view';

const labels = {
  discussion: '讨论中',
  configuration: '方案待核对',
  'needs-authorization': '待任务授权',
};

function Proposal({plan}:{plan:PlanView}){
  const groups = new Map<string,PlanView['rows']>();
  for(const row of plan.rows){
    const rows=groups.get(row.owner);
    if(rows)rows.push(row);
    else groups.set(row.owner,[row]);
  }
  return <article className="creative-agent-plan" aria-label="整套方案">
    <h3>{plan.title}</h3>
    <p>合成预览，工作台参数未变更。</p>
    {plan.notes.length > 0 && <ul>{plan.notes.map((note,index)=><li key={index}>{note}</li>)}</ul>}
    {plan.rows.length > 0 && <details>
      <summary>查看整套差异（{plan.rows.length} 项 · {groups.size} 个模块）</summary>
      {[...groups].map(([owner,rows])=><section className="creative-agent-owner" key={owner} aria-label={owner}>
        <h4>{owner}</h4>
        {rows.map(row=><article className="creative-agent-difference" key={row.id}>
          <h5>{row.label}</h5>
          {(row.status || row.target) && <p>{[row.status,row.target].filter(Boolean).join(' · ')}</p>}
          <dl><div><dt>当前</dt><dd>{row.before}</dd></div><div><dt>建议</dt><dd>{row.after}</dd></div></dl>
          {row.source && <p>来源 {row.source}</p>}
        </article>)}
      </section>)}
    </details>}
  </article>;
}

export function Conversation({entries,workbench=false}:{entries:ConversationEntry[];workbench?:boolean}){
  if(!entries.length)return null;
  return <ol className="creative-agent-conversation" aria-label="创作对话">
    {entries.map(entry=><li key={entry.id} data-role={entry.role}>
      {entry.role==='user'?<><h3 className={workbench?'yz-x-visually-hidden':undefined}>你</h3><p>{entry.text}</p></>:<>
        <h3>{workbench?'导演':<>创作助手 · {labels[entry.reply.state]}</>}</h3>
        <p>{entry.reply.text}</p>
        {entry.reply.plan && <Proposal plan={entry.reply.plan}/>}
      </>}
    </li>)}
  </ol>;
}
