import {draftSignature} from '../../shared/draft-comparison';
import {draftConfigurationPrompt} from '../../shared/generation-configuration-prompt';
import {effectivePreserveSelection,generationExtraPromptSection,normalizePreserveSelection,selectedExtraPrompt} from '../../shared/requirements';
import {normalizeGenerationInputs} from '../../shared/preparation';
import type {AppState,CreateRequest,WorkbenchDraft} from '../../shared/types';

export const promptEditorRoutes=new Set(['workbench','editor','series']);
type PromptBase=Pick<AppState,'draft'|'prefs'|'referenceDraftVersion'>;

function panelInputs({draft,prefs:{quick}}:PromptBase){
 const inputs=normalizeGenerationInputs(draft.inputs??quick.inputs,quick.mode);
 if(!draft.inputs&&!quick.characterId)inputs.identity=false;
 return inputs;
}

export function promptEditorScoped(state:PromptBase,route:string){
 return route==='series'||(state.draft.batch??state.prefs.quick.batch)==='series';
}

export function promptEditorBudgetRequest(state:PromptBase):CreateRequest{
 const {draft,prefs:{quick}}=state;
 const inputs=panelInputs(state);
 return {kind:'generate',sourceId:draft.sourceId,prompt:inputs.generationRecipeId&&!inputs.includePanelPrompt?'':draft.prompt,
  provider:quick.provider,mode:quick.mode,ratio:quick.ratio,count:1,batch:'variants',inputs,
  characterId:quick.characterId,variables:quick.variables,preserveFrom:quick.preserveFrom,
  modifications:quick.modifications,modificationReferences:quick.modificationReferences};
}

export function projectPromptEditor(state:AppState,route:string){
 if(promptEditorScoped(state,route))return {scoped:true as const};
 const {draft}=state,inputs=panelInputs(state);
 const body=state.templates.find(item=>item.kind==='body'&&item.id===inputs.bodyTemplateId&&!item.deletedAt);
 const hasIdentity=inputs.identity&&state.cards.some(card=>card.id===state.prefs.quick.characterId&&!card.deletedAt);
 const preserve=effectivePreserveSelection(normalizePreserveSelection(state.prefs.quick.preserveFrom),hasIdentity);
 const source=state.assets.find(asset=>asset.id===draft.sourceId&&!asset.deletedAt);
 const matches=source?state.jobs.filter(job=>!job.draftTarget&&(job.kind==='reverse'||job.kind==='quick')&&
  job.status==='done'&&job.snapshot.sourceId===source.id&&job.reversePrompt?.trim()):[];
 const reverse=matches.reduce<(typeof matches)[number]|undefined>((best,job)=>!best||job.updatedAt>best.updatedAt?job:best,undefined);
 const text=draft.prompt??'';
 const origin=!text?'空草稿':draft.promptEdited?'手写／编辑正文':
  draft.sourceId&&draft.promptSourceId===draft.sourceId?'来自当前样片的反推':'原有正文 · 来源未记录';
 return {scoped:false as const,text,origin,source:source?.name,
  configurationCharacters:draftConfigurationPrompt(inputs.parameters??[],body,preserve,hasIdentity).length,
  fixedPromptCharacters:generationExtraPromptSection(selectedExtraPrompt(state.prefs,inputs.useExtraPrompt)).length,
  participation:{checked:inputs.recipe&&(!inputs.generationRecipeId||inputs.includePanelPrompt===true),
   available:!inputs.generationRecipeId||inputs.recipe},
  reverse:reverse?{id:reverse.id,updatedAt:reverse.updatedAt,text:reverse.reversePrompt!,
   applied:reverse.reversePrompt===text}:undefined};
}

export function preparePromptEditorSave(base:PromptBase,current:PromptBase,route:string,value:unknown):WorkbenchDraft|null{
 if(promptEditorScoped(base,route)||promptEditorScoped(current,route))throw Error('请从系列草稿编辑对应镜头');
 if(!base.referenceDraftVersion||base.referenceDraftVersion!==current.referenceDraftVersion||
  draftSignature(base.draft)!==draftSignature(current.draft))throw Error('草稿已在其他窗口更新');
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('无效的草稿操作');
 const action=value as Record<string,unknown>;
 const draft=current.draft;
 if(action.op==='replace'&&Object.keys(action).length===2&&typeof action.text==='string'&&action.text.length<=48000){
  if((draft.prompt??'')===action.text)return null;
  return {...draft,prompt:action.text,promptEdited:true,promptSourceId:undefined};
 }
 if(action.op==='participate'&&Object.keys(action).length===2&&typeof action.checked==='boolean'){
  const inputs=panelInputs(current);
  if(draftSignature(inputs)!==draftSignature(panelInputs(base)))throw Error('草稿的参与设置已变化');
  if(inputs.generationRecipeId&&!inputs.recipe)throw Error('所选生图配方当前未参与');
  const before=inputs.generationRecipeId?inputs.includePanelPrompt===true:inputs.recipe;
  if(before===action.checked)return null;
  return {...draft,inputs:{...inputs,...(inputs.generationRecipeId?{includePanelPrompt:action.checked}:{recipe:action.checked})}};
 }
 throw Error('无效的草稿操作');
}
