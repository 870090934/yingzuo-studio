import {Fragment,useState} from 'react';
import {checkedPrompt,renderTemplate} from '../shared/domain';
import type {Template} from '../shared/types';
import {EVOLINK_MODELS} from '../shared/evolink';
import {imageFunctions,preparationImageStages} from '../shared/function-bindings';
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
  const variables=recipe?.kind==='generation'?recipe.variables.filter(variable=>variable.type!==undefined):recipe?.variables;
  const usesVariables=!!variables?.length&&recipe?.kind!=='body';
  function inspect(current:Template){
    try{
      const rendered=current.kind==='reverse'||current.kind==='continue'||current.kind==='generation'&&usesVariables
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
      <section aria-label="原始指令"><h4>原始指令</h4><pre className="prompt-record">{recipe.instruction}</pre></section>
      {recipe.preparationRoutes&&<details><summary>此版本的加工模型绑定</summary>
        <dl className="metadata">{(['default',...preparationImageStages] as const).map(stage=>{
          const entry=stage==='default'?recipe.preparationRoutes?.default:recipe.preparationRoutes?.stages?.[stage];
          if(!entry)return null;
          const label=EVOLINK_MODELS.find(model=>model.id===entry.model)?.label??entry.model;
          return <Fragment key={stage}><dt>{stage==='default'?'配方默认':imageFunctions[stage]}</dt>
            <dd>{label} · {entry.resolution}{entry.model==='gpt-image-2'?' · '+entry.quality:''}</dd></Fragment>;
        })}</dl>
      </details>}
      {usesVariables&&<VariableFields template={{...recipe,variables:variables!}} values={values}
        onChange={next=>{setValues(next);setPreview(undefined);}}/>}
      <button type="button" className="button" onClick={()=>inspect(recipe)}>本地预检正文</button>
      {preview&&(preview.error?<p role="alert">{preview.text}</p>:<section aria-label="预检正文"><h4>预检正文</h4><pre className="prompt-record">{preview.text}</pre></section>)}
    </>:<p role="status">所选配方版本已变化或已移除。请返回方案库重新选择。</p>}
  </section>;
}
