/** Checks dependency and port references only. It never resolves adapters, assets or schemas. */
export function inspectRecipeTopology(definition:unknown):string[][] {
  function record(value:unknown):Record<string,unknown>{
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('流程需要 JSON 对象');
    return value as Record<string,unknown>;
  }
  function identifier(value:unknown):string{
    if(typeof value!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value))throw Error('流程标识无效');
    return value;
  }
  function list(value:unknown):unknown[]{
    if(!Array.isArray(value))throw Error('步骤、端口和依赖需要数组');
    return value;
  }
  function unique(ids:string[],label:string){
    if(new Set(ids).size!==ids.length)throw Error(label+'存在重复标识');
    return ids;
  }
  const recipe=record(definition);
  if(recipe.schemaVersion!==1)throw Error('仅支持配方结构 v1');
  const flow=record(recipe.flow);
  const steps=list(flow.steps).map(record);
  if(!steps.length||!['single','sequence','dag'].includes(String(flow.kind))||
     (flow.kind==='single'&&steps.length!==1))throw Error('流程类型与步骤数量不符');
  const ids=unique(steps.map(step=>identifier(step.stepId)),'步骤');
  const variables=new Set(unique(list(recipe.variables).map(v=>identifier(record(v).key)),'变量'));
  const outputs=new Map(steps.map((s,i)=>[ids[i],new Set(unique(list(s.outputs).map(p=>identifier(record(p).port)),'输出端口'))]));
  const remaining=new Map<string,Set<string>>();
  for(const [i,step] of steps.entries()){
    const deps=new Set(unique(list(step.dependsOn).map(identifier),'依赖'));
    for(const dep of deps)if(!outputs.has(dep)||dep===ids[i])throw Error(ids[i]+' 的依赖缺失或指向自身');
    const inputs=list(step.inputs).map(record);
    unique(inputs.map(input=>identifier(input.port)),'输入端口');
    for(const input of inputs){
      if(input.from==='variable'&&variables.has(identifier(input.variableKey)))continue;
      if(input.from==='entry'){identifier(input.entryPort);continue;}
      if(input.from==='step'&&deps.has(identifier(input.stepId))&&outputs.get(String(input.stepId))?.has(identifier(input.outputPort)))continue;
      throw Error(ids[i]+' 的输入没有对应的变量、依赖或输出端口');
    }
    remaining.set(ids[i],deps);
  }
  const layers:string[][]=[];
  while(remaining.size){
    const ready=[...remaining].filter(([,deps])=>!deps.size).map(([id])=>id);
    if(!ready.length)throw Error('流程依赖成环');
    if(flow.kind==='sequence'&&ready.length!==1)throw Error('串行流程存在未确定顺序的步骤');
    layers.push(ready);
    for(const id of ready)remaining.delete(id);
    for(const deps of remaining.values())for(const id of ready)deps.delete(id);
  }
  return layers;
}
