import {useId,useRef,useState} from 'react';
import {rpc} from '../api';
import {Modal} from '../common';

const consultationLimit=4000;
const unknownReply='未收到可核实的 Codex 回复，本次结果待核对。未自动重发。';
const disconnected='Codex 连接已断开，本次结果待核对。未自动重发。';
const timedOut='Codex 文字咨询已超时，本次结果待核对。未自动重发。';
const oldBridge='本机连接器尚不支持 Codex 文字咨询，请使用支持此功能的版本。';
const inProgress='已有一次 Codex 咨询在途，请等待当前答复。';
const noReply='Codex 未返回完整的文字答复。未自动重发。';
const hostReasons=new Map([
  ['文字咨询需要 Codex 已登录 ChatGPT 帐户。','请运行安装包里的「登录映作文字咨询」，用现有 ChatGPT 帐号登录后再发送。'],
  ['Codex 会附带个人指令文件，问题尚未发送。请在映作专用 Codex 目录登录 ChatGPT 后再咨询。','问题尚未发送。请运行安装包里的「登录映作文字咨询」，让本次咨询使用映作专用目录。'],
  ['Codex 登录方式已变化，咨询已停止。','Codex 登录方式已变化，咨询已停止。'],
  ['不支持此本机操作。',oldBridge],
  ['请更新本机连接器',oldBridge],
  ['Specified native messaging host not found.','未找到本机 Codex 连接器，问题尚未提交。'],
  ['本机连接已断开',disconnected],
  ['Native host has exited.',disconnected],
  ['Codex 连接已经关闭。',disconnected],
  ['Codex 连接已结束。',disconnected],
  ['Codex 连接中断，未自动重发。',disconnected],
  ['已有一次 Codex 咨询正在等待回答。',inProgress],
  ['已有文字咨询在处理，请等答复后再发。',inProgress],
  ['隔离候选未接模型通道，任务未发送。','隔离候选未连接 Codex，问题尚未提交。'],
  ['当前 Codex 配置无法提供隔离的 ChatGPT 文字咨询。','当前 Codex 配置不支持隔离文字咨询，问题尚未提交。'],
  ['Codex 未确认临时只读咨询或 ChatGPT 通道，问题尚未提交。','Codex 未确认只读咨询或 ChatGPT 通道，问题尚未提交。'],
  ['连接器响应超时，任务状态需核对',timedOut],
  ['Codex 接口响应超时。',timedOut],
  ['Codex 提交响应超时，结果未知；请先核对。',timedOut],
  ['文字咨询已超时，未自动重发。',timedOut],
  ['Codex 未确认本次咨询编号，未自动重发。',unknownReply],
  ['Codex 未完成文字咨询，未自动重发。',unknownReply],
  ['Codex 未返回可展示的文字。',noReply],
  ['Codex 未返回完整的文字答复。',noReply],
  ['本次文字咨询出现工具或非文字操作，已停止。','咨询因出现非文字操作已停止。未自动重发。'],
  ['扩展已更新，请刷新当前网页后重新打开映作','扩展已更新，请刷新当前网页后重新打开映作。'],
]);

export function CodexConsultation(){
  const inputId=useId(),helpId=useId(),responseId=useId();
  const [open,setOpen]=useState(false);
  const [question,setQuestion]=useState('');
  const [reply,setReply]=useState<{question:string;text:string}>();
  const [pending,setPending]=useState(false);
  const [issue,setIssue]=useState('');
  const inFlight=useRef(false);
  const canSend=!!question.trim()&&question.length<=consultationLimit;

  async function send(){
    if(inFlight.current||!canSend)return;
    inFlight.current=true;
    setPending(true);
    setReply(undefined);
    setIssue('');
    try{
      const result=await rpc<{text:string}>('agent.codexConsult',{text:question});
      if(typeof result?.text!=='string'||!result.text.trim()){
        setIssue(noReply);
        return;
      }
      setReply({question,text:result.text});
      setQuestion('');
    }catch(error){
      setIssue((error instanceof Error?hostReasons.get(error.message):undefined)??unknownReply);
    }finally{
      inFlight.current=false;
      setPending(false);
    }
  }

  return <>
    <button type="button" className="button" onClick={()=>setOpen(true)}>Codex 文字咨询</button>
    {open&&<Modal title="Codex 文字咨询" onClose={()=>setOpen(false)}>
      <form className="creative-agent-composer creative-agent-consultation" onPaste={event=>event.stopPropagation()} onSubmit={event=>{
        event.preventDefault();
        void send();
      }}>
        <p id={helpId}>每次发送此框内的一个问题，最多 4,000 个 UTF-16 单元。Codex 仅接收本次文字。</p>
        <label htmlFor={inputId}>咨询问题</label>
        <textarea id={inputId} value={question} maxLength={consultationLimit} rows={4} readOnly={pending}
          aria-describedby={helpId} onChange={event=>setQuestion(event.target.value)}
          onKeyDown={event=>{
            if(event.key==='Enter'&&event.ctrlKey&&!event.nativeEvent.isComposing){
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}/>
        <div className="creative-agent-actions">
          <button type="submit" className="button" aria-disabled={pending||!canSend}>发送给 Codex</button>
        </div>
        {pending&&<p role="status">正在等待 Codex 回复…</p>}
        {issue&&<p role="alert">{issue}</p>}
      </form>
      {reply&&<section className="creative-agent-consultation-reply" aria-labelledby={responseId} role="status">
        <h3 id={responseId}>Codex 回复</h3>
        <p>本次问题</p>
        <p className="creative-agent-consultation-text">{reply.question}</p>
        <p className="creative-agent-consultation-text">{reply.text}</p>
      </section>}
    </Modal>}
  </>;
}
