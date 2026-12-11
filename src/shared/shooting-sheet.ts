import {identitySnapshot} from './domain';
import {normalizeGenerationInputs,selectedOtherReferences} from './preparation';
import {generationExtraPromptText,selectedExtraPrompt} from './requirements';
import type {AppState,CreateRequest,GenerationInputs,PreserveSelection} from './types';
import type {StoryboardPlan} from './storyboard';

export type ShootingMask='identity'|'source'|'decompose'|'white'|'sketch'|'depth'|'recipe'|'includePanelPrompt'|'useExtraPrompt';
export interface ShootingRow {
  id:ShootingMask|'base'|'modificationReferences'|'modifications'|'otherReferences';
  title:string;
  description:string;
  status:string;
  included?:boolean;
  change?:ShootingMask;
  disabled?:boolean;
}
export interface SeriesWorkbenchSelection {planId:string;shotIds:readonly string[];focusedShotId?:string}
export function readSeriesWorkbenchSelection(plan:StoryboardPlan,selection?:SeriesWorkbenchSelection):SeriesWorkbenchSelection {
  if(selection?.planId!==plan.id)return {planId:plan.id,shotIds:[]};
  return {planId:plan.id,shotIds:plan.shots.filter(shot=>selection.shotIds.includes(shot.id)).map(shot=>shot.id),
    ...(plan.shots.some(shot=>shot.id===selection.focusedShotId)?{focusedShotId:selection.focusedShotId}:{})};
}
const visibleAsset=(state:Pick<AppState,'assets'>,id:string|undefined)=>state.assets.find(asset=>asset.id===id&&asset.deletedAt===undefined);

export function orderedSheetShots(request:Pick<CreateRequest,'storyboard'|'storyboardShotIds'>) {
  const selected=request.storyboardShotIds&&new Set(request.storyboardShotIds);
  return request.storyboard?.shots.filter(shot=>!selected||selected.has(shot.id))??[];
}

export function shootingPreserve(value:PreserveSelection,inputs:Pick<GenerationInputs,'identity'|'source'>):PreserveSelection {
  return {identity:inputs.identity?value.identity:[],reference:inputs.source?value.reference:[]};
}

export function projectShootingSheet(request:CreateRequest,state:Pick<AppState,'assets'|'cards'|'templates'|'creations'|'prefs'>) {
  const rows:ShootingRow[]=[];
  function names(ids:readonly (string|undefined)[]){
    return ids.flatMap(id=>id?[visibleAsset(state,id)?.name??'已选图片当前不可用']:[]);
  }
  function row(key:ShootingMask,title:string,description:string,included:boolean,ready:string,disabled=false){
    rows.push({id:key,title,description,included,status:included?ready:disabled?ready:'已排除',change:key,disabled});
  }
  const shots=orderedSheetShots(request);
  if(request.operation==='edit'){
    const parent=state.creations.find(item=>item.id===request.parentCreationId);
    const bottom=visibleAsset(state,parent?.assetId);
    rows.push({id:'base',title:'唯一底图',description:bottom?.name??'原作品图片当前不可用',status:bottom?'必需':'待核对'});
    const references=names(request.modificationReferences?.map(item=>item.assetId)??[]);
    rows.push({id:'modificationReferences',title:'修改参考',description:references.join('、')||'未选',status:references.length+' 张'});
    rows.push({id:'modifications',title:'修改要求',description:request.modifications??'',status:[...request.modifications??''].length+' 字'});
    return {rows,shots,preserve:{identity:[],reference:[]},configured:[],scope:'局部修改',count:1};
  }
  const input=normalizeGenerationInputs(request.inputs,request.mode);
  const cardIds=[request.characterId,...input.additionalCardIds??[]].filter((id):id is string=>!!id);
  const cards=cardIds.map(id=>state.cards.find(card=>card.id===id&&card.deletedAt===undefined));
  const portraits=cards.flatMap(card=>{
    try{return card?identitySnapshot(card).referenceIds:[];}catch{return [];}
  });
  row('identity','人物卡',cards.map(card=>card?.name??'人物卡当前不可用').join('、')||'未选',
    input.identity,portraits.length?portraits.length+' 张候选参考':'待选择人物参考');
  const referenceGroups=[
    ['source','样片参考',[request.sourceId,...input.extraSourceIds??[]]],
    ['decompose','拆解参考',[input.decomposeId,...input.extraDecomposeIds??[]]],
    ['white','白模参考',[input.whiteId,...input.extraWhiteIds??[]]],
    ['sketch','姿态线稿',[input.sketchId]],
    ['depth','深度图参考',[input.depthId]],
  ] as const;
  for(const [key,title,ids] of referenceGroups){
    if(key==='depth'&&!input.depth&&!input.depthId)continue;
    const assets=names(ids);
    const requiresSelection=key!=='source'&&!input[key]&&!visibleAsset(state,ids[0]);
    row(key,title,assets.join('、')||'未选',!!input[key],assets.length?assets.length+' 张待核':'待选择',requiresSelection);
  }
  const other=selectedOtherReferences(input);
  if(input.otherReferences?.length)rows.push({id:'otherReferences',title:'其他参考',included:other.length>0,
    description:other.map(group=>group.name+' · '+group.assetIds.length+' 张').join('、'),status:other.length?'按分组用途参与':'未选'});
  const recipe=state.templates.find(template=>template.id===input.generationRecipeId&&template.kind==='generation'&&template.deletedAt===undefined);
  row('recipe','提示词',recipe?recipe.name+' · v'+recipe.version:shots.length?'系列 '+shots.length+' 镜正文':'当前画面正文',
    input.recipe,input.generationRecipeId&&!recipe?'配方当前不可用':[...request.prompt??''].length+' 字当前正文');
  if(input.generationRecipeId)row('includePanelPrompt','附带面板正文','当前手写正文',input.recipe&&input.includePanelPrompt===true,
    input.recipe?(request.prompt?.trim()?'参与':'正文未填写'):'生图配方已排除',!input.recipe);
  const extra=generationExtraPromptText(state.prefs.generationExtraPrompt);
  if(state.prefs.generationExtraPromptAutomatic){
    const included=!!selectedExtraPrompt(state.prefs,input.useExtraPrompt);
    rows.push({id:'useExtraPrompt',title:'固定附加提示词',description:'工作台保存的附加正文',
      included,status:included?'自动附加':'正文未保存'});
  }else row('useExtraPrompt','固定附加提示词','工作台保存的附加正文',input.useExtraPrompt===true,extra?'参与':'正文未保存',!extra&&!input.useExtraPrompt);
  return {rows,shots,preserve:shootingPreserve(request.preserveFrom??{identity:[],reference:[]},input),
    configured:input.parameters??[],scope:request.storyboard?'系列':'单张',count:request.storyboard?shots.length:request.count};
}
