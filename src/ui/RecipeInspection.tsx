import {useState} from 'react';
import {checkedPrompt,renderTemplate} from '../shared/domain';
import type {Template} from '../shared/types';
import {ProfessionalGroupReview} from './ProfessionalGroupReview';
import {ProfessionalRatioReview} from './ProfessionalRatioReview';
import {VariableFields,variableDefaults} from './Controls';

export type RecipeIdentity=Pick<Template,'id'|'kind'|'version'>;

export function RecipeInspection({identity,templates,onBack,standalone}:{
  standalone?:boolean;identity:RecipeIdentity;templates:readonly Template[];onBack():void;
}){
  const recipe=templates.find(item=>!item.deletedAt&&item.id===identity.id&&
    item.kind===identity.kind&&item.version===identity.version);
  const [values,setValues]=useState<Record<string,string>>(()=>variableDefaults(recipe));
  const [preview,setPreview]=useState<{text:string;error?:boolean}>();
  function inspect(current:Template){
    try{
      const rendered=current.kind==='reverse'||current.kind==='continue'
        ?renderTemplate(current,Object.assign(Object.create(null),values)):current.instruction;
      setPreview({text:checkedPrompt(rendered)});
    }catch(error){
      setPreview({text:error instanceof Error?error.message:'无法预检此版本',error:true});
    }
  }
  return <section aria-label="配方只读预检">
    <button type="button" className="text-button" onClick={onBack}>返回方案库</button>
    {recipe?<><h3>{recipe.name}</h3><p>方案库原件 · {recipe.id} · v{recipe.version}</p>
      {standalone&&recipe.kind==='generation'&&recipe.photography?.modules.some(module=>module.id==='camera_variation'&&module.choice.selections.aspect_ratio?.length)&&
        <ProfessionalRatioReview key={JSON.stringify([identity.id,identity.version])} identity={identity}/>}
      {standalone&&recipe.kind==='generation'&&recipe.photography?.modules.some(m=>m.id==='camera_variation'||m.id==='lighting')&&
        <ProfessionalGroupReview key={JSON.stringify([identity.id,identity.version])} recipe={recipe} templates={templates}/>}
      <details><summary>查看原始指令</summary><pre className="prompt-record">{recipe.instruction}</pre></details>
      {(recipe.kind==='reverse'||recipe.kind==='continue')&&<VariableFields template={recipe} values={values}
        onChange={next=>{setValues(next);setPreview(undefined);}}/>}
      <button type="button" className="button" onClick={()=>inspect(recipe)}>本地预检正文</button>
      {preview&&(preview.error?<p role="alert">{preview.text}</p>:<section aria-label="预检正文"><h4>预检正文</h4><pre className="prompt-record">{preview.text}</pre></section>)}
    </>:<p role="status">所选配方版本已变化或已移除。请返回方案库重新选择。</p>}
  </section>;
}
