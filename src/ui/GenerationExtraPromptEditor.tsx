import {useState} from 'react';
import {MAX_PROMPT_LENGTH} from '../shared/types';
import {Field} from './common';

interface Props {
 initialText:string;
 enableOnSave:boolean;
 saving:boolean;
 onSave:(text:string)=>void;
 onCancel:()=>void;
}

export function GenerationExtraPromptEditor({initialText,enableOnSave,saving,onSave,onCancel}:Props){
 const [text,setText]=useState(initialText);
 const body=text.trim();
 return <form className="generation-extra-editor" onSubmit={event=>{event.preventDefault();if(!saving&&(body||!enableOnSave))onSave(body);}}>
  <Field label="固定附加提示词" hint="保存后可反复使用。勾选时，这段文字会加到最终生图指令里。">
   <textarea aria-label="生图附加提示词正文" rows={7} value={text} maxLength={MAX_PROMPT_LENGTH} disabled={saving} onChange={event=>setText(event.target.value)}/>
  </Field>
  <div className="actions">
   <button className="primary small" type="submit" disabled={saving||(!body&&(enableOnSave||!initialText))}>{enableOnSave?'保存并勾选':'保存'}</button>
   <button className="button small" type="button" disabled={saving} onClick={onCancel}>取消</button>
  </div>
 </form>;
}
