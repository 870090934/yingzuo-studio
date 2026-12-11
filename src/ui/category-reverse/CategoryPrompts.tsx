import {useEffect,useState} from 'react';
import {categoryItems} from '../../shared/category-reverse-config';
import {categoryRecipes,isStructuralCategory,type CategoryRecipe,type CategoryRecipeOverride} from '../../shared/category-reverse-recipes';
import {DEFAULT_PREPARATION_PROMPTS} from '../../shared/preparation';
import {categoryDefaultPrompt} from '../../shared/category-reverse-professional';
import type {Preferences} from '../../shared/types';
import {Field} from '../common';
import {rpc} from '../api';

export function CategoryPrompts({prefs,notify}:{prefs:Preferences;notify:(message:string,error?:boolean)=>void}){
 const [category,setCategory]=useState('wardrobe');
 const [branchId,setBranchId]=useState('');
 const branches=categoryRecipes.filter(recipe=>recipe.category===category);
 const branch=branches.find(recipe=>recipe.id===branchId)??branches[0];
 return <section className="template-editor">
  <Field label="反推分类"><select aria-label="反推分类" value={category} onChange={event=>setCategory(event.target.value)}>
   {categoryItems.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select></Field>
  {branch&&<>
   <Field label="分支配方"><select value={branch.id} onChange={event=>setBranchId(event.target.value)}>
    {branches.map(recipe=><option key={recipe.id} value={recipe.id}>
     {recipe.output==='text'?'文字':'图片'} · {recipe.name}{recipe.default?' · 默认':''}
    </option>)}
   </select></Field>
   <BranchEditor key={branch.id} recipe={branch} prefs={prefs} notify={notify}/>
  </>}
  {(category==='white'||category==='sketch')&&<p>工作台原加工提示词仍可在「{category==='white'?'白模':'线稿'}」页修改。</p>}
  {!isStructuralCategory(category)&&
   <><details className="detail-section"><summary>原分类提示词设置</summary>
    <PromptFields key={category} category={category} prefs={prefs} notify={notify}/>
   </details><CategoryTextLibrary key={'results:'+category} category={category}/></>}
 </section>;
}
function BranchEditor({recipe,prefs,notify}:{recipe:CategoryRecipe;prefs:Preferences;notify:(message:string,error?:boolean)=>void}){
 const configured=prefs.categoryRecipeOverrides?.[recipe.id];
 const processing=recipe.category==='white'||recipe.category==='sketch'?recipe.category:undefined;
 const legacy=recipe.default&&(processing?
  (prefs.preparationPrompts?.[processing]!==DEFAULT_PREPARATION_PROMPTS[processing]?prefs.preparationPrompts?.[processing]:undefined):
  prefs.categoryReversePrompts?.[recipe.category]?.[recipe.output]);
 const effective=configured?.text||legacy||recipe.instruction;
 const [text,setText]=useState(effective);
 const [revision,setRevision]=useState(configured?.revision??0);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  setText(effective);
  setRevision(configured?.revision??0);
 },[effective,configured?.revision]);
 async function save(reset=false){
  setBusy(true);
  try{
   const result=await rpc<CategoryRecipeOverride>('categoryRecipe.save',{id:recipe.id,expectedRevision:revision,text,reset});
   setText(result.text);setRevision(result.revision);
   notify(reset?'已恢复包内正文':'分支配方已保存');
  }catch(error){notify((error as Error).message,true);}
  finally{setBusy(false);}
 }
 return <>
  <small className="muted">{recipe.group} · {recipe.id} · {revision?'自定义 v'+revision:legacy?'沿用原有自定义正文':'R1.0'}
   {recipe.aspect?' · '+(recipe.aspect==='source'?'原图比例':recipe.aspect):''}{recipe.usage==='analysis_only'?' · 仅供分析':''}</small>
  <Field label="分支提示词"><textarea rows={14} maxLength={24000} value={text} onChange={event=>setText(event.target.value)}/></Field>
  <div className="actions">
   <button type="button" className="primary" disabled={busy||!text.trim()||text===effective} onClick={()=>void save()}>保存分支配方</button>
   <button type="button" className="button" disabled={busy||(!legacy&&effective===recipe.instruction)} onClick={()=>void save(true)}>恢复包内正文</button>
  </div>
 </>;
}

function PromptFields({category,prefs,notify}:{category:string;prefs:Preferences;notify:(message:string,error?:boolean)=>void}){
 const [text,setText]=useState(prefs.categoryReversePrompts?.[category]?.text??categoryDefaultPrompt(category,'text'));
 const [image,setImage]=useState(prefs.categoryReversePrompts?.[category]?.image??categoryDefaultPrompt(category,'image'));
 const [busy,setBusy]=useState(false);
 async function save(){
  setBusy(true);
  try{
   await rpc('prefs.save',{prefs:{categoryReversePrompts:{[category]:{text,image}}}});
   notify('分类反推提示词已保存');
  }catch(error){notify((error as Error).message,true);}
  finally{setBusy(false);}
 }
 return <>
  <Field label="文字反推提示词"><textarea rows={8} maxLength={24000} value={text} onChange={event=>setText(event.target.value)}/></Field>
  <Field label="图片输出提示词"><textarea rows={8} maxLength={24000} value={image} onChange={event=>setImage(event.target.value)}/></Field>
  <div className="actions"><button className="primary" disabled={busy||!text.trim()||!image.trim()} onClick={()=>void save()}>保存提示词</button>
   <button className="button" disabled={busy} onClick={()=>{setText(categoryDefaultPrompt(category,'text'));setImage(categoryDefaultPrompt(category,'image'));}}>恢复默认内容</button></div>
 </>;
}

function CategoryTextLibrary({category}:{category:string}){
 const [open,setOpen]=useState(false);
 const [rows,setRows]=useState<{id:string;sourceName:string;text:string}[]>();
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!open)return;
  let live=true;
  const refresh=()=>void rpc<NonNullable<typeof rows>>('categoryReverse.request',{request:{op:'text-library',categoryId:category}})
   .then(result=>{if(live){setRows(result);setError('');}}).catch(reason=>{if(live)setError((reason as Error).message);});
  refresh();
  const changed=(message:{portraitStudio?:number;event?:string;scope?:string})=>{if(message?.portraitStudio===1&&message.event==='changed'&&message.scope!=='draft')refresh();};
  chrome.runtime.onMessage.addListener(changed);
  return ()=>{live=false;chrome.runtime.onMessage.removeListener(changed);};
 },[open,category]);
 return <details className="detail-section" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>已归库文字结果</summary>
  {error?<p role="alert">{error}</p>:open&&(!rows?<p role="status">正在读取文字结果…</p>:!rows.length?<p>此分类暂无已归库的文字结果。</p>:
   rows.map(row=><details key={row.id}><summary>{row.sourceName}</summary><pre className="prompt-record">{row.text}</pre></details>))}
 </details>;
}
