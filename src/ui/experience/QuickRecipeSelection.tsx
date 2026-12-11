import type {Template} from '../../shared/types';

type GenerationRecipe = Pick<Template,'id'|'kind'|'name'|'version'|'deletedAt'>;

export function QuickRecipeSelection({recipes,selectedId,enabled,canToggle,disabled,onSelect,onToggle,onManage}:{
  recipes:readonly GenerationRecipe[];
  selectedId?:string;
  enabled:boolean;
  canToggle:boolean;
  disabled:boolean;
  onSelect:(id:string)=>void;
  onToggle:(enabled:boolean)=>void;
  onManage:()=>void;
}){
  const available=recipes.filter(recipe=>recipe.kind==='generation'&&recipe.deletedAt===undefined);
  const selected=available.find(recipe=>recipe.id===selectedId);
  const missing=!!selectedId&&!selected;
  return <div className="generation-recipe-choice">
    <label>生图配方<select aria-label="本次生图配方" value={selectedId??''} disabled={disabled}
      onChange={event=>{
        const id=event.target.value;
        if(!id||available.some(recipe=>recipe.id===id))onSelect(id);
      }}>
      <option value="">当前反推／手写配方</option>
      {missing&&<option value={selectedId} disabled>配方已移除，请重新选择</option>}
      {available.map(recipe=><option value={recipe.id} key={recipe.id}>{recipe.name} · v{recipe.version}</option>)}
    </select></label>
    {canToggle&&selectedId&&<label><input type="checkbox" checked={enabled} disabled={disabled||missing&&!enabled}
      onChange={event=>onToggle(event.target.checked)}/>使用所选生图配方</label>}
    <button className="text-button" type="button" disabled={disabled} onClick={onManage}>配方库</button>
  </div>;
}
