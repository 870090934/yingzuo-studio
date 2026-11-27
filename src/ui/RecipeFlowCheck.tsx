import {useState} from 'react';
import {inspectRecipeTopology} from '../shared/recipe-topology';

export function RecipeFlowCheck(){
  const [input,setInput]=useState('');
  const [result,setResult]=useState('');
  function check(){
    try{
      const layers=inspectRecipeTopology(JSON.parse(input));
      setResult(layers.map((layer,i)=>'第 '+(i+1)+' 步 · '+layer.join('、')).join('\n'));
    }catch(error){
      setResult(error instanceof SyntaxError?'请输入有效的配方 JSON':error instanceof Error?error.message:'无法核对流程');
    }
  }
  return <details><summary>检查配方流程</summary>
    <label>配方 JSON<textarea value={input} rows={4} onChange={e=>{setInput(e.target.value);setResult('');}}/></label>
    <button className="button small" disabled={!input.trim()||input.length>256000} onClick={check}>检查步骤与端口</button>
    {input.length>256000&&<p role="alert">本地预检最多读取 256000 个字符。</p>}
    {result&&<pre aria-live="polite" className="prompt-record">{result}</pre>}
  </details>;
}
