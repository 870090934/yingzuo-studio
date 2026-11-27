import {useId,useRef,useState} from 'react';
import {rpc} from '../api';
import {Modal} from '../common';

const consultationLimit=4000;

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
      if(typeof result?.text!=='string'||!result.text.trim())throw Error('Empty consultation response');
      setReply({question,text:result.text});
      setQuestion('');
    }catch{
      setIssue('未收到 Codex 回复。可核对连接后手动重新发送。');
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
