import {resolveRecipeContent,resolveRecipeRoute,type RouteBinding} from '../shared/recipe-precedence';
import {draftSignature} from '../shared/draft-comparison';
import {evolinkOptions} from '../shared/evolink';
import {defaultPreparationImageOptions} from '../shared/category-reverse-config';
import {preparationImageStages,readPreparationRouting,readPreparationRoutes,strictImageOptions,type FrozenImageBinding,type PreparationImageStage} from '../shared/function-bindings';
import {preparationRecipe} from '../shared/preparation-recipe';
import type {PreparationPlan} from '../shared/preparation-snapshot';
import {sha256} from '../shared/sha256';
import type {CreateRequest,Preferences,Snapshot,Template} from '../shared/types';
import {ANALYSIS_FORMAT} from '../shared/visual-analysis';

interface PreparationChoice {
 id:string;name:string;version:number;output:'image'|'prompt'|'prompt+sections';
 variables:Template['variables'];options:ReturnType<typeof evolinkOptions>|null;
 available:boolean;reason?:string;
}
export function preparationChoices(templates:Template[],stage:unknown):PreparationChoice[]{
 if(stage!=='reverse'&&!preparationImageStages.some(id=>id===stage))throw Error('未登记的加工阶段');
 const rows=templates.filter(t=>!t.deletedAt&&(stage==='reverse'?t.kind==='reverse':t.kind==='generation'&&t.preparationRoutes));
 rows.sort((a,b)=>a.sortOrder-b.sortOrder||a.id.localeCompare(b.id));
 return rows.flatMap<PreparationChoice>(t=>{
  const identity={id:t.id,name:t.name,version:t.version};
  if(stage==='reverse')return [{...identity,output:t.instruction.includes(ANALYSIS_FORMAT)?'prompt+sections':'prompt',
    variables:t.variables.map(v=>({...v})),options:null,available:true}];
  try{
   const routes=readPreparationRoutes(t.preparationRoutes);
   const options=routes.stages?.[stage as PreparationImageStage]??routes.default;
   return options?[{...identity,output:'image',variables:[],options,available:true}]:[];
  }catch{return [{...identity,output:'image',variables:[],options:null,available:false,reason:'该版本的模型绑定无效'}];}
 });
}

// The caller owns this fresh plan. The digest binds the same snapshots that enter JobManager.
export async function bindPreparation(plan:PreparationPlan,request:CreateRequest,raw:unknown,templates:Template[],prefs:Preferences){
 const routing=readPreparationRouting(raw);
 const saved=routing.recipe&&templates.find(t=>t.id===routing.recipe!.id);
 if(routing.recipe&&(!saved||saved.deletedAt||saved.kind!=='generation'||saved.version!==routing.recipe.version||!saved.preparationRoutes))
   throw Error('所选加工模型配方已变化或缺少阶段绑定');
 const policy=saved&&readPreparationRoutes(saved.preparationRoutes);
 const stages:{id:PreparationImageStage|'reverse';snapshot:Snapshot}[]=plan.preparations.map(p=>({id:p.kind,snapshot:p.snapshot}));
 if(plan.generation)stages.push({id:'generate',snapshot:plan.generation});
 if(request.evolink!==undefined&&!stages.some(s=>s.id!=='reverse'))throw Error('仅执行反推时不能指定图片模型');
 if(Object.keys(routing.stages??{}).some(id=>!stages.some(s=>s.id===id)))throw Error('本次覆盖包含未选阶段');
 if(policy&&!stages.some(s=>s.id!=='reverse'&&(policy.default||policy.stages?.[s.id])))throw Error('该配方没有适用于所选阶段的绑定');
 if(request.variables!==undefined){
   const vars=request.variables;
   const keys=new Set(stages.flatMap(({snapshot})=>[snapshot.reverseTemplate,snapshot.template]
     .flatMap(template=>template?.variables.map(v=>v.key)??[])));
   for(const stage of stages)for(const v of stage.snapshot.typedVariables??[])keys.add(v.definition.key);
   if(!vars||typeof vars!=='object'||Array.isArray(vars)||Object.entries(vars).some(([k,v])=>!keys.has(k)||(typeof v==='string'?v.length>16000:!stages.some(s=>s.snapshot.typedVariables?.some(x=>x.definition.key===k)))))
     throw Error('本次模板变量名称、类型或长度无效');
 }
 const declaration=await preparationRecipe(plan.outputs,!!plan.generation,request.reverseTemplateId,templates,prefs);
 const rows=stages.map(({id,snapshot})=>{
   const connectionId=snapshot.provider??'codex';
   if(id==='reverse'){
     const template=snapshot.reverseTemplate;
     const variables=(template?.variables??[]).map(def=>{
       const typed=snapshot.typedVariables?.find(v=>v.templateId===template?.id&&v.templateVersion===template.version&&v.definition.key===def.key);
       if(typed){
        const from=Object.hasOwn(request.variables??{},def.key)?'explicit':
          request.variables===undefined&&Object.hasOwn(prefs.quick.variables??{},def.key)?'professional-or-manual':'default';
        return {key:def.key,type:def.type,required:def.required,value:typed.value,from};
       }
       const supplied=snapshot.variables[def.key];
       const source:'professional-or-manual'|'explicit'=request.variables===undefined?'professional-or-manual':'explicit';
       const selected=resolveRecipeContent([...(supplied===undefined?[]:[{level:source,value:supplied}]),
         {level:'default',value:def.defaultValue}]);
       if(selected.state!=='selected')throw Error('模板变量需要重新核对');
       return {key:def.key,required:def.required,value:selected.value,from:selected.from};
     });
     return {stage:id,connectionId,model:snapshot.reverseModel??null,variables,
       output:template?.instruction.includes(ANALYSIS_FORMAT)?'prompt+sections':'prompt'};
   }
   const temporary=routing.stages?.[id],specific=policy?.stages?.[id];
   if(connectionId!=='evolink'){
     if(temporary||specific||policy?.default||request.evolink!==undefined)throw Error('所选通道没有此阶段模型适配');
     return {stage:id,connectionId,model:null,output:'image'};
   }
   const explicit=request.evolink===undefined?undefined:strictImageOptions(request.evolink);
   const candidates:{level:RouteBinding['level'];options:ReturnType<typeof evolinkOptions>|undefined}[]=[
     {level:'explicit-stage',options:temporary},{level:'explicit-stage',options:explicit},
     {level:'recipe-stage',options:specific},{level:'recipe',options:policy?.default},
     {level:'function-default',options:prefs.functionDefaults?.images[id]},
     {level:'capability-default',options:id==='generate'?evolinkOptions(prefs.evolink):defaultPreparationImageOptions(prefs.evolink)}
   ];
   const available=candidates.flatMap(({level,options})=>options?[{level,stage:id,model:draftSignature(options)!,compatible:true}]:[]);
   const selected=resolveRecipeRoute(id,available);
   if(selected.state!=='selected')throw Error('同一阶段存在不兼容的指定，请明确选择');
   const {from:level}=selected;
   const options=candidates.find(c=>c.level===level&&c.options)!.options!;
   const binding:FrozenImageBinding={functionId:id,revision:prefs.functionDefaults?.revision??0,connectionId,level,
     ...(routing.recipe?{recipe:routing.recipe}:{})};
   snapshot.functionBinding=binding;
   snapshot.evolink=strictImageOptions(options);
   return {stage:id,connectionId,model:options.model,options:snapshot.evolink,binding,output:'image'};
 });
 const signature=draftSignature({plan,declaration,routing})!;
 return {declaration,rows,previewDigest:await sha256(new TextEncoder().encode(signature))};
}
