export const routeLevels=['explicit-stage','recipe-stage','recipe','function-default','capability-default'] as const;
export const contentLevels=['protection','explicit','complete','professional-or-manual','supplement','default'] as const;
export type RouteBinding={level:typeof routeLevels[number];stage?:string;model:string;compatible:boolean};
export type ContentBinding={level:typeof contentLevels[number];value:string;adopted?:boolean;semanticOnly?:boolean;forbidden?:boolean};

/** Bindings and compatibility must come from the host. This function makes no requests. */
export function resolveRecipeRoute(stage:string,bindings:readonly RouteBinding[]){
  for(const level of routeLevels){
    const candidates=bindings.filter(row=>row.level===level&&
      (row.stage===stage||(row.stage===undefined&&level!=='explicit-stage'&&level!=='recipe-stage')));
    if(!candidates.length)continue;
    if(candidates.some(row=>!row.compatible||!row.model.trim()))return {state:'blocked',from:level} as const;
    if(new Set(candidates.map(row=>row.model)).size>1)return {state:'choose',from:level} as const;
    return {state:'selected',model:candidates[0].model,from:level} as const;
  }
  return {state:'unmapped'} as const;
}

/** The caller groups entries by identical scope and target before requesting a decision. */
export function resolveRecipeContent(entries:readonly ContentBinding[]){
  const adopted=entries.filter(row=>row.adopted!==false);
  if(adopted.some(row=>row.forbidden))return {state:'blocked'} as const;
  for(const level of contentLevels){
    const candidates=adopted.filter(row=>row.level===level&&!row.semanticOnly);
    if(!candidates.length)continue;
    if(new Set(candidates.map(row=>row.value)).size>1)return {state:'choose',from:level} as const;
    return {state:'selected',value:candidates[0].value,from:level} as const;
  }
  return adopted.some(row=>row.semanticOnly)?{state:'warn'} as const:{state:'unmapped'} as const;
}
