import {useState} from 'react';
import {MAX_PROMPT_LENGTH} from '../shared/types';
import {Field} from './common';

interface Props {
 initialText:string;
 enableOnSave:boolean;
 automatic?:boolean;
 saving:boolean;
 onSave:(text:string)=>void;
 onCancel:()=>void;
}

export function GenerationExtraPromptEditor({initialText,enableOnSave,automatic,saving,onSave,onCancel}:Props){
 const [text,setText]=useState(initialText);
 const body=text.trim();
 return <form className="generation-extra-editor" onSubmit={event=>{event.preventDefault();if(!saving&&(body||!enableOnSave))onSave(body);}}>
  <Field label="固定附加提示词" hint={automatic?'保存后自动附加到之后的生图。清空并保存可停止附加。':'勾选时，这段文字会加到最终生图指令里。'}>
   <textarea aria-label="生图附加提示词正文" rows={7} value={text} maxLength={MAX_PROMPT_LENGTH} disabled={saving} onChange={event=>setText(event.target.value)}/>
  </Field>
  <div className="actions">
   <button className="primary small" type="submit" disabled={saving||(!body&&(enableOnSave||!initialText))}>{automatic?(body?'保存并自动附加':'清空并停止附加'):enableOnSave?'保存并勾选':'保存'}</button>
   <button className="button small" type="button" disabled={saving} onClick={onCancel}>取消</button>
  </div>
 </form>;
}
