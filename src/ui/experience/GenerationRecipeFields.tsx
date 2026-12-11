import {EVOLINK_MODELS,type EvolinkOptions} from '../../shared/evolink';
import {imageFunctions,preparationImageStages,type PreparationRoutes} from '../../shared/function-bindings';
import type {Template,TemplateVariable} from '../../shared/types';
import {TemplateVariableType} from '../TemplateVariableType';

function ModelBinding({label,value,onChange}:{
  label:string;value?:EvolinkOptions;onChange:(value:EvolinkOptions|undefined)=>void;
}){
  const current=EVOLINK_MODELS.find(model=>model.id===value?.model);
  return <fieldset>
    <legend>{label}</legend>
    <label>模型 <select aria-label={label+'模型'} value={value?.model??''} onChange={event=>{
      const chosen=EVOLINK_MODELS.find(model=>model.id===event.target.value);
      onChange(chosen?{model:chosen.id,resolution:chosen.resolutions[0],quality:'medium'}:undefined);
    }}>
      <option value="">继承上级设置</option>
      {EVOLINK_MODELS.map(model=><option key={model.id} value={model.id}>{model.label}</option>)}
    </select></label>
    {current&&value&&<>
      <label>分辨率 <select aria-label={label+'分辨率'} value={value.resolution} onChange={e=>onChange({...value,resolution:e.target.value as EvolinkOptions['resolution']})}>
        {current.resolutions.map(resolution=><option key={resolution}>{resolution}</option>)}
      </select></label>
      {value.model==='gpt-image-2'&&<label>质量 <select aria-label={label+'质量'} value={value.quality}
        onChange={e=>onChange({...value,quality:e.target.value as EvolinkOptions['quality']})}>
        <option value="low">低</option><option value="medium">中</option><option value="high">高</option>
      </select></label>}
    </>}
  </fieldset>;
}

export function GenerationRecipeFields({value,disabled,onChange}:{
  value:Template;disabled:boolean;onChange:(value:Partial<Template>)=>void;
}){
  const routes=value.preparationRoutes;
  function changeBinding(stage:'default'|typeof preparationImageStages[number],options:EvolinkOptions|undefined){
    const next:PreparationRoutes={...routes,stages:{...routes?.stages}};
    if(stage==='default')next.default=options;
    else if(options)next.stages![stage]=options;
    else delete next.stages![stage];
    if(!Object.keys(next.stages!).length)delete next.stages;
    onChange({preparationRoutes:next.default||next.stages?next:undefined});
  }
  function changeVariable(index:number,variable:TemplateVariable){
    onChange({variables:value.variables.map((entry,i)=>i===index?variable:entry)});
  }
  return <fieldset disabled={disabled} className="recipe-registered-fields">
    <legend>变量与阶段</legend>
    <details open>
      <summary>输入变量</summary>
      <p className="muted">在正文用双花括号引用变量。变量仅作文字替换。</p>
      {value.variables.map((variable,index)=><fieldset key={index}>
        <legend>变量 {index+1}</legend>
        <label>名称 <input aria-label={'变量名称 '+(index+1)} maxLength={128} value={variable.key}
          onChange={event=>changeVariable(index,{...variable,key:event.target.value})}/></label>
        <TemplateVariableType variable={variable} onChange={typed=>changeVariable(index,typed)}/>
        <label>默认值 <input aria-label={'变量默认值 '+(index+1)} value={variable.defaultValue}
          onChange={event=>changeVariable(index,{...variable,defaultValue:event.target.value})}/></label>
        <label><input type="checkbox" checked={variable.required}
          onChange={event=>changeVariable(index,{...variable,required:event.target.checked})}/>必填</label>
        <button type="button" className="text-button" onClick={()=>onChange({variables:value.variables.filter((_,i)=>i!==index)})}>移除变量 {index+1}</button>
      </fieldset>)}
      <button type="button" className="button small" disabled={value.variables.length>=30}
        onClick={()=>onChange({variables:[...value.variables,{key:'',type:'text',required:false,defaultValue:''}]})}>添加变量</button>
    </details>
    <details>
      <summary>已登记的加工阶段与输出</summary>
      <dl className="metadata">
        <dt>反推</dt><dd>提示词，或提示词与分析栏目。由所选的反推方案决定。</dd>
        <dt>拆解、白模、线稿</dt><dd>各输出加工图片。使用本轮确认的原样片。</dd>
        <dt>成片</dt><dd>输出图片。一键生成以本轮实际选中的加工阶段为依赖。</dd>
      </dl>
      <p className="muted">具体依赖与输出在工作台的加工预检核对。</p>
    </details>
    <details>
      <summary>EvoLink 阶段模型绑定</summary>
      <p className="muted">阶段配置优先于配方默认。本轮实际采用的路由在加工预检显示。</p>
      <ModelBinding label="配方默认" value={routes?.default} onChange={options=>changeBinding('default',options)}/>
      {preparationImageStages.map(stage=><ModelBinding key={stage} label={imageFunctions[stage]} value={routes?.stages?.[stage]}
        onChange={options=>changeBinding(stage,options)}/>)}
    </details>
  </fieldset>;
}
