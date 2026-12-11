import {useEffect,useId,useState,type ReactNode} from 'react';
import type {AppState,Template} from '../../shared/types';
import type {LookSummary} from '../../shared/portrait-look';
import {ART_STYLE_ID,ART_STYLE_VERSION} from '../../shared/art-style/catalog';
import {listArtSchemeDefinitions,listProfessionalDirectory} from '../../shared/professional-directory';
import {professionalDirectoryChanged,professionalNavigationOperation,type ProfessionalLibraryDefinition,type ProfessionalLibraryDirectoryEntry,type ProfessionalLibraryIdentity} from '../../shared/professional-navigation';
import {quickCombinationOwners,type QuickCombinationPick} from '../../shared/professional-combo';
import {DEFAULT_PREPARATION_PROMPTS} from '../../shared/preparation';
import {imageFunctions,type ImageFunction} from '../../shared/function-bindings';
import {EVOLINK_MODELS} from '../../shared/evolink';
import {rpc} from '../api';
import {catalogAvailability,catalogCategory,catalogIllustrationSource} from '../portrait-look/catalog-display';
import {portraitLookReads,subscribeToPortraitLookChanges,validateDirectory} from '../portrait-look/read-only';
import {LibraryKnowledge,type ProfessionalDirectoryLocation} from './ExperienceLibraries';
import {ParameterExplanationToggle,useParameterExplanations} from '../ParameterHelp';
import {recipeCategories,recipeCategoryLabel,type RecipeCategory} from '../recipe-categories';

import {Icon} from '../common';
import {useImagePreview} from '../ImagePreview';
import {referenceCategoryLabel,referenceForPreset,professionalReferencePacks,professionalReferenceUrl,type ProfessionalReference} from '../professional-reference-images';
import {useImageMasonry} from '../useImageMasonry';

const tabs=['专业配置','人像与艺术风格','配方库','我的方案','视觉参考'] as const;
type Tab=typeof tabs[number];
type Recipe=Pick<Template,'id'|'kind'|'version'>;
const owners=listProfessionalDirectory();
const sections=[...new Set(owners.filter(row=>row.library).map(row=>row.category))];
const art=listArtSchemeDefinitions();
const processing=['decompose','white','sketch'] as const;
const combinationOwners=new Set<string>(quickCombinationOwners);
type CombinationSelection=QuickCombinationPick&{name:string;ownerName:string};
const coverTarget=(row:Template)=>({id:row.id,kind:row.kind,version:row.version});
const galleryCategoryKey=(owner:string,category:string)=>owner+':'+category;

interface Entry {
  key:string;title:string;category:string;summary?:string;cover?:Template;image?:{src:string;alt:string};
  details?:ReactNode;open?:()=>void|Promise<void>;action?:string;illustration?:ProfessionalReference;
  apply?:()=>void;parameters?:{row:ProfessionalLibraryDirectoryEntry;focus?:string};
}

function Cover({row,large=false,revision}:{row:Template;large?:boolean;revision:number}){
  const [result,setResult]=useState<{key:string;url?:string}>();
  const {id,kind,version}=row;
  const key=JSON.stringify([id,kind,version,revision]);
  useEffect(()=>{
    if(kind!=='generation'&&kind!=='body')return;
    let live=true;
    void rpc<{url?:string}>('assetWorkbench.request',{request:{op:'cover.read',target:{id,kind,version}}})
      .then(({url})=>{if(live)setResult({key,url});}).catch(()=>{});
    return ()=>{live=false;};
  },[id,kind,version,key]);
  const url=result?.key===key?result.url:undefined;
  return url&&/^(data:image\/|blob:)/.test(url)?<img src={url} alt={large?row.name+'封面':''} loading="lazy"/>:null;
}

export function ProfessionalLibraryPage({state,active,onLocate,onCreate,onRecipe,onManageRecipes,onSeries,onQuickCombination}:{
  state:AppState;active:boolean;
  onLocate:(target:ProfessionalDirectoryLocation)=>Promise<void>;
  onCreate:(library:ProfessionalLibraryIdentity,group?:string)=>Promise<void>;
  onRecipe:(recipe?:Recipe,apply?:boolean)=>void;
  onManageRecipes:(category:RecipeCategory,functionId?:ImageFunction)=>void;
  onSeries:()=>void;
  onQuickCombination:(picks:QuickCombinationPick[])=>Promise<void>;
}){
  const [tab,setTab]=useState<Tab>('专业配置');
  const [category,setCategory]=useState('');
  const [query,setQuery]=useState('');
  const [owner,setOwner]=useState('');
  const [mode,setMode]=useState<'presets'|'fields'|'knowledge'>('presets');
  const [selection,setSelection]=useState('');
  const [closedSections,setClosedSections]=useState<Set<string>>(()=>new Set());
  const [explain,setExplain]=useParameterExplanations();
  const [customOwner,setCustomOwner]=useState('');
  const [presetFilter,setPresetFilter]=useState<'all'|'system'|'custom'>('all');
  const [presetGroup,setPresetGroup]=useState('');
  const [creatingGroup,setCreatingGroup]=useState(false);
  const [groupName,setGroupName]=useState('');
  const treeId=useId();
  const [revision,setRevision]=useState(0);
  const [directoryRevision,setDirectoryRevision]=useState(0);
  const [directory,setDirectory]=useState<ProfessionalLibraryDirectoryEntry[]>();
  const [looks,setLooks]=useState<readonly LookSummary[]>();
  const [definition,setDefinition]=useState<ProfessionalLibraryDefinition>();
  const [issue,setIssue]=useState('');
  const [actionError,setActionError]=useState('');
  const [limit,setLimit]=useState(36);
  const [acting,setActing]=useState(false);
  const [combination,setCombination]=useState<CombinationSelection[]>([]);
  const [applyingCombination,setApplyingCombination]=useState(false);
  const [combinationStatus,setCombinationStatus]=useState('');
  function toggleCombination(row:ProfessionalLibraryDirectoryEntry,presetId:string,name:string){
    setCombinationStatus('');
    setCombination(picks=>{
      const existing=picks.find(pick=>pick.library.owner===row.library.owner);
      const remaining=picks.filter(pick=>pick!==existing);
      return existing?.presetId===presetId&&existing.library.ownerRevision===row.library.ownerRevision
        ?remaining:[...remaining,{library:row.library,presetId,name,ownerName:row.name}];
    });
  }
  async function applyCombination(picks:CombinationSelection[]){
    if(!picks.length||applyingCombination)return;
    setApplyingCombination(true);
    setCombinationStatus('');
    try{
      await onQuickCombination(picks.map(({library,presetId})=>({library,presetId})));
      setCombinationStatus('已应用 '+picks.length+' 项，下次生图生效。');
      setCombination([]);
    }catch(error){
      setCombinationStatus(error instanceof Error?error.message:'快捷组合应用失败，请重试。');
    }finally{setApplyingCombination(false);}
  }
  const [galleryList,setGalleryList]=useState(false);
  const [gallerySort,setGallerySort]=useState('preset');
  const showImage=useImagePreview();
  const referenceOnly=tab==='视觉参考';
  useEffect(()=>subscribeToPortraitLookChanges(()=>setRevision(value=>value+1),{
    event:professionalDirectoryChanged,invalidate:()=>setDirectoryRevision(value=>value+1),
  }),[]);
  useEffect(()=>{
    if(!active)return;
    let live=true;
    void rpc<ProfessionalLibraryDirectoryEntry[]>(professionalNavigationOperation,{request:{op:'list'}})
      .then(rows=>{if(live){setDirectory(rows);setIssue('');}})
      .catch(()=>{if(live)setIssue('专业目录暂时无法读取，请刷新重试。');});
    return ()=>{live=false;};
  },[revision,directoryRevision,active]);
  useEffect(()=>{
    if(!active||tab!=='人像与艺术风格')return;
    let live=true;
    void portraitLookReads.open().then(validateDirectory).then(value=>{if(live)setLooks(value.looks);})
      .catch(()=>{if(live)setLooks(undefined);});
    return ()=>{live=false;};
  },[tab,revision,active]);

  const metadata=(row:ProfessionalLibraryDirectoryEntry)=>owners.find(item=>item.id===row.library.owner);
  const belongs=(row:ProfessionalLibraryDirectoryEntry)=>!category||metadata(row)?.category===category;
  const matches=(...values:(string|undefined)[])=>query.trim().toLowerCase().split(/\s+/)
    .every(term=>values.some(value=>value?.toLowerCase().includes(term)));
  const searchableOwners=(directory??[]).filter(row=>matches(row.name,row.library.owner,metadata(row)?.category,
    ...row.fields.flatMap(field=>[field.id,field.name]),...row.presets.flatMap(preset=>[preset.id,preset.name])));
  const ownerVisible=searchableOwners.filter(belongs);
  const chosenOwner=directory?.find(row=>row.library.owner===owner);
  const groups=chosenOwner?.presetGroups??[];
  const activeGroup=groups.includes(presetGroup)?presetGroup:'';
  const libraryBase=(row:ProfessionalLibraryDirectoryEntry):Entry=>({
    key:row.library.owner,title:row.name,category:metadata(row)?.category??'专业配置',
    summary:`${row.fields.length} 个变量 · ${row.presets.length} 个预设 · 版本 ${row.library.libraryVersion}`,
    parameters:{row},open:()=>onLocate({kind:'library',library:row.library}),action:'打开专业配置器',
  });
  function presetEntry(row:ProfessionalLibraryDirectoryEntry,preset:ProfessionalLibraryDirectoryEntry['presets'][number]):Entry{
    return {...libraryBase(row),key:row.library.owner+':preset:'+preset.id,title:preset.name,category:row.name,
      summary:preset.id,parameters:{row,focus:'preset:'+preset.id},illustration:referenceForPreset(row.library,preset),
      open:()=>onLocate({kind:'library',library:row.library,presetId:preset.id})};
  }
  function recipeEntry(row:Template,categoryOverride?:string):Entry{
    const identity=coverTarget(row);
    return {key:'recipe:'+row.id+':'+row.version,title:row.name,category:categoryOverride??recipeCategoryLabel(row.kind),
      cover:row,summary:[row.category,'v'+row.version,row.description].filter(Boolean).join(' · '),
      details:<><p>{row.description}</p><dl><dt>版本</dt><dd>v{row.version}</dd>
        <dt>变量</dt><dd>{row.variables.map(item=>item.key).join('、')||'无'}</dd>
        {row.photography&&<><dt>专业模块</dt><dd>{row.photography.modules.map(item=>owners.find(owner=>owner.id===item.id)?.name??item.id).join('、')}</dd></>}
        </dl><section aria-label="原始指令"><h4>原始指令</h4><pre>{row.instruction}</pre></section></>,
      open:()=>onRecipe(identity),action:'查看详情与配置',
      ...((row.kind==='generation'||row.kind==='body')?{apply:()=>onRecipe(identity,true)}:{})};
  }
  const templates=state.templates.filter(row=>!row.deletedAt);
  const galleryEntries=referenceOnly?professionalReferencePacks.flatMap(pack=>{
    const galleryOwner=directory?.find(row=>row.library.owner===pack.owner);
    return galleryOwner?.presets.flatMap(preset=>{
      const entry=presetEntry(galleryOwner,preset),illustration=entry.illustration;
      return illustration?[{...entry,illustration,category:illustration.category,action:'打开关联预设',favorite:!!preset.favorite}]:[];
    }).sort((left,right)=>left.illustration.presetId.localeCompare(right.illustration.presetId))??[];
  }):[];
  let entries:Entry[]=[];
  let categories:string[]=[];
  if(referenceOnly){
    const filtered=galleryEntries.filter(({illustration,favorite,title,summary})=>
      (!category||(category==='已收藏'?favorite:
        category===illustration.owner||category===galleryCategoryKey(illustration.owner,illustration.category)))&&
      matches(title,summary,illustration.category,referenceCategoryLabel(illustration.owner,illustration.category),illustration.libraryName,illustration.caption));
    entries=gallerySort==='favorites'?filtered.sort((left,right)=>Number(right.favorite)-Number(left.favorite)):filtered;
  }else if(tab==='专业配置'){
    categories=sections;
    if(category==='自定义配置'||category==='收藏配置'){
      entries=searchableOwners.flatMap(row=>[
        ...(category==='收藏配置'&&row.favorite&&matches(row.name,row.library.owner)?[libraryBase(row)]:[]),
        ...row.presets.filter(preset=>(category==='自定义配置'?preset.custom:preset.favorite)&&matches(row.name,preset.id,preset.name))
          .map(preset=>presetEntry(row,preset)),
      ]);
    }else entries=chosenOwner?mode==='presets'?chosenOwner.presets.filter(row=>
      (presetFilter==='all'||(presetFilter==='system'?!row.custom:!!row.custom&&(!activeGroup||row.group===activeGroup)))&&
      matches(chosenOwner.name,row.id,row.name,row.group)).map(row=>presetEntry(chosenOwner,row)):
      mode==='fields'?chosenOwner.fields.filter(row=>matches(chosenOwner.name,row.id,row.name)).map(field=>({
        ...libraryBase(chosenOwner),key:chosenOwner.library.owner+':field:'+field.id,title:field.name,summary:field.id+(field.layer?' · 按实例':''),
        parameters:{row:chosenOwner,focus:'field:'+field.id},
        open:()=>onLocate({kind:'library',library:chosenOwner.library,...(!field.layer?{fieldId:field.id}:{})}),
      })):[libraryBase(chosenOwner)]:ownerVisible.map(libraryBase);
  }else if(tab==='人像与艺术风格'){
    categories=['人像风格','艺术表现'];
    entries=[...(looks??[]).map(look=>{
      const image=look.illustrations?.find(item=>catalogIllustrationSource(item.src));
      return {key:'look:'+look.id+':'+look.revision,title:look.title,category:'人像风格',
        summary:[catalogCategory(look),catalogAvailability(look)].filter(Boolean).join(' · '),
        image:image&&{src:chrome.runtime.getURL(image.src),alt:image.alt},
        details:<><p>{look.description}</p>{look.limitation&&<p>{look.limitation}</p>}{look.brief&&<details><summary>拍摄简报</summary><p>{look.brief.full}</p></details>}</>,
        open:()=>onLocate({kind:'portrait-look',look:{id:look.id,revision:look.revision}}),action:'打开人像风格预览'};
    }),...art.map(row=>({key:'art:'+row.presetId,title:row.name,category:'艺术表现',summary:row.presetId,
      details:<><p>{row.observation}</p><dl>{row.fields.map(field=><div key={field.fieldId}><dt>{field.name}</dt><dd>{field.options.map(option=>option.name).join('、')}</dd></div>)}</dl></>,
      open:()=>onLocate({kind:'art-style',libraryVersion:ART_STYLE_VERSION,presetId:row.presetId}),action:'打开艺术配置器'}))];
  }else if(tab==='配方库'){
    categories=recipeCategories.filter(([id])=>id!=='all').map(([,label])=>label);
    entries=[...templates.map(row=>recipeEntry(row)),
      ...processing.map(id=>{
        const label=recipeCategoryLabel(id);
        return {key:'processing:'+id,title:label+'指令',category:label,
          summary:state.prefs.preparationPrompts?.[id]===undefined?'内置加工指令':'当前加工指令',
          details:<section aria-label="原始指令"><h4>原始指令</h4><pre>{state.prefs.preparationPrompts?.[id]??DEFAULT_PREPARATION_PROMPTS[id]}</pre></section>,
          open:()=>onManageRecipes(id),action:'打开参考加工配置'};
      }),
      ...Object.entries(imageFunctions).map(([id,label])=>{
        const binding=state.prefs.functionDefaults?.images[id as keyof typeof imageFunctions];
        return {key:'function:'+id,title:label+'模型绑定',category:'能力配方',
          summary:binding?[EVOLINK_MODELS.find(row=>row.id===binding.model)?.label??binding.model,binding.resolution].join(' · '):'继承通道设置',
          open:()=>onManageRecipes('functions',id as ImageFunction),action:'打开功能模型配置'};
      }),
      {key:'quick',title:'一键创作默认设置',category:'快速配方',summary:'悬浮工作台当前默认配方',
        details:<p>{templates.find(row=>row.id===state.prefs.quick.reverseTemplateId&&row.kind==='reverse')?.name??'未选择默认反推配方'} · {state.prefs.quick.ratio} · {state.prefs.quick.count} 张</p>,
        open:()=>onManageRecipes('defaults'),action:'打开快捷默认设置'}];
  }else{
    categories=['专业组合','混合方案','系列方案','收藏'];
    const plan=state.draft.storyboard;
    const saved=templates.filter(row=>row.createdAt>0&&(row.photography||row.batch==='series'));
    entries=[...saved.map(row=>recipeEntry(row,row.category==='专业混合'?'混合方案':row.photography?'专业组合':'系列方案')),
      ...(directory??[]).flatMap(row=>row.presets.filter(preset=>preset.custom).map(preset=>({...presetEntry(row,preset),category:'专业组合'}))),
      ...(plan?[{key:'series:'+plan.id,title:plan.brief.name||'当前系列',category:'系列方案',summary:`r${plan.revision} · ${plan.shots.length} 镜`,
        details:<><p>{plan.brief.theme}</p><ol>{plan.shots.map(shot=><li key={shot.id}>{shot.purpose||shot.camera||'未填写镜头描述'}</li>)}</ol></>,
        open:onSeries,action:'打开当前系列分镜'}]:[]),
      ...(directory??[]).flatMap(row=>[
        ...(row.favorite?[{...libraryBase(row),key:'favorite:'+row.library.owner,category:'收藏'}]:[]),
        ...row.presets.filter(preset=>preset.favorite).map(preset=>({
          ...presetEntry(row,preset),key:'favorite:'+row.library.owner+':'+preset.id,category:'收藏'})),
      ])];
  }
  if(tab!=='专业配置'&&!referenceOnly)entries=entries.filter(row=>(!category||category===row.category)&&matches(row.title,row.category,row.summary,row.key));
  const showGallery=referenceOnly||!!chosenOwner&&mode==='presets'&&entries.some(row=>row.illustration);
  const displayLimit=referenceOnly?limit+36:limit;
  const showMasonry=showGallery&&!galleryList;
  const masonry=useImageMasonry(active&&showMasonry);
  const showingKnowledge=!!chosenOwner&&mode==='knowledge';
  const selected=showingKnowledge?entries[0]:entries.find(row=>row.key===selection);
  const browseOwner=tab==='专业配置'&&!chosenOwner&&selected?.parameters&&!selected.parameters.focus
    ?selected.parameters.row:undefined;
  const coordinate=selected?.parameters?.row.library;
  const focus=selected?.parameters?.focus;
  const selectedPreset=selected?.parameters&&focus?.startsWith('preset:')&&coordinate&&combinationOwners.has(coordinate.owner)
    ?{library:coordinate,presetId:focus.slice('preset:'.length),name:selected.title,ownerName:selected.parameters.row.name}
    :undefined;
  const quickPicks=selectedPreset
    ?[...combination.filter(pick=>pick.library.owner!==selectedPreset.library.owner),selectedPreset]
    :combination;
  const selectedIllustration=selected?.illustration;
  const related=selectedIllustration&&referenceOnly?galleryEntries.filter(({key,illustration})=>
    key!==selected?.key&&illustration.owner===selectedIllustration.owner&&illustration.category===selectedIllustration.category).slice(0,3):[];
  const favoriteTarget=selected?.parameters&&(!focus||focus.startsWith('preset:'))?selected.parameters:undefined;
  const favoritePreset=favoriteTarget?.focus?.slice('preset:'.length);
  const favoriteActive=favoriteTarget&&(favoritePreset
    ? favoriteTarget.row.presets.some(preset=>preset.id===favoritePreset&&preset.favorite) : !!favoriteTarget.row.favorite);
  const newOwner=(directory??[]).find(row=>row.library.owner===customOwner)??directory?.[0];
  const customPreset=chosenOwner&&favoritePreset?chosenOwner.presets.find(row=>row.id===favoritePreset&&row.custom):undefined;
  const definitionKey=coordinate?JSON.stringify(coordinate):'';
  const loaded=definition&&JSON.stringify(definition.identity)===definitionKey?definition.definition:undefined;
  useEffect(()=>{
    if(!active||!definitionKey)return;
    let live=true;
    const library=JSON.parse(definitionKey) as ProfessionalLibraryDefinition['identity'];
    void rpc<ProfessionalLibraryDefinition>(professionalNavigationOperation,{request:{op:'definition',library}})
      .then(value=>{if(live)setDefinition(value);}).catch(()=>{if(live)setDefinition(undefined);});
    return ()=>{live=false;};
  },[definitionKey,active,revision]);
  function choosePresetFilter(value:typeof presetFilter,group=''){
    setPresetFilter(value);setPresetGroup(group);setSelection('');setLimit(36);setActionError('');
    setCombinationStatus('');
    setCreatingGroup(false);setGroupName('');
  }
  function chooseCategory(value:string){setCategory(value);setOwner('');choosePresetFilter('all');}
  function showSection(section:string,show:boolean){
    setClosedSections(current=>{
      const next=new Set(current);
      if(show)next.delete(section);
      else next.add(section);
      return next;
    });
  }
  function chooseOwner(id:string){
    setOwner(id);setMode('presets');choosePresetFilter('all');
  }
  function chooseTab(value:Tab){setTab(value);setQuery('');chooseCategory('');}
  async function openEntry(entry:Entry|undefined){
    if(acting||!entry?.open)return;
    setActing(true);setActionError('');
    try{await entry.open();}
    catch(error){setActionError(error instanceof Error?error.message:'当前对象无法打开，请刷新后重试。');}
    finally{setActing(false);}
  }
  function openIllustration(illustration:ProfessionalReference,opener:HTMLElement){
    showImage?.({kind:'professional-reference',owner:illustration.owner,id:illustration.presetId,alt:illustration.alt,opener});
  }
  function selectOrOpenEntry(entry:Entry,opener:HTMLElement){
    if(acting)return;
    if(selection===entry.key){
      if(referenceOnly&&entry.illustration)openIllustration(entry.illustration,opener);
      else void openEntry(entry);
    }else{
      setSelection(entry.key);
      setActionError('');
      setCombinationStatus('');
    }
  }
  async function saveFavorite(row:ProfessionalLibraryDirectoryEntry,presetId?:string){
    if(acting)return;
    const alreadyFavorite=presetId?row.presets.some(preset=>preset.id===presetId&&preset.favorite):!!row.favorite;
    setActing(true);setActionError('');
    try{
      await rpc(professionalNavigationOperation,{request:{op:'favorite',library:row.library,
        ...(presetId?{presetId}:{}),favorite:!alreadyFavorite}});
      if((category==='收藏配置'||category==='收藏'||category==='已收藏')&&alreadyFavorite&&
        selected?.parameters?.row.library.owner===row.library.owner&&
        selected.parameters.focus===(presetId?'preset:'+presetId:undefined))setSelection('');
    }catch(error){
      setActionError(error instanceof Error?error.message:'收藏未更改，请刷新重试。');
      setDirectoryRevision(value=>value+1);
    }
    finally{setActing(false);}
  }
  async function savePresetGroup(group:string,presetId?:string){
    if(!chosenOwner||acting)return;
    setActing(true);setActionError('');
    try{
      await rpc(professionalNavigationOperation,{request:presetId?
        {op:'preset-group.assign',library:chosenOwner.library,presetId,group}:
        {op:'preset-group.create',library:chosenOwner.library,group}});
      if(!presetId)choosePresetFilter('custom',group);
      else if(activeGroup&&activeGroup!==group)setSelection('');
    }catch(error){
      setActionError(error instanceof Error?error.message:'预设子栏目未保存');
      setDirectoryRevision(value=>value+1);
    }finally{setActing(false);}
  }
  const heading=(name:string)=><header className="studio-pane-head"><h2>{name}</h2></header>;
  const filters=(values:readonly string[])=> <div className="choice-list">{['',...values].map(value=>
    <button type="button" key={value} className={value===category?'active':''} aria-pressed={value===category}
      onClick={()=>chooseCategory(value)}>{value||'全部'}</button>)}</div>;
  return <>
    <header className="local-page-title"><div><h1>专业库</h1></div>
      {tab==='配方库'&&<button className="studio-control" type="button"
        onClick={()=>onManageRecipes(recipeCategories.find(([,label])=>label===category)?.[0]??'all')}>管理配方</button>}
    </header>
    <nav className="local-page-tabs" aria-label="专业库视图">{tabs.map(value=>
      <button key={value} type="button" className="studio-control" aria-pressed={tab===value} onClick={()=>chooseTab(value)}>{value}</button>)}</nav>
    <div className="surface-grid library-layout">
      <aside className="studio-pane sidebar-pane" aria-label="分类">{heading('分类')}<div className="studio-scroll">
        {referenceOnly?<nav className="choice-list yz-library-tree" aria-label="参考分类">
          {['','已收藏'].map(value=><button key={value} type="button" className={category===value?'active':''}
            aria-pressed={category===value} onClick={()=>chooseCategory(value)}>{value||'全部参考'}
            <span className="yz-reference-count">{value?galleryEntries.filter(row=>row.favorite).length:galleryEntries.length}</span></button>)}
          {professionalReferencePacks.map(pack=>{
            const packEntries=galleryEntries.filter(row=>row.illustration.owner===pack.owner);
            const groupId=treeId+'-reference-'+pack.owner;
            const section='视觉参考:'+pack.owner,open=!closedSections.has(section);
            return <div className="yz-library-branch" role="group" aria-label={pack.name} key={pack.owner}>
              <div className="yz-library-branch-head">
                <button type="button" className="yz-library-disclosure" aria-controls={groupId} aria-expanded={open}
                  aria-label={(open?'折叠':'展开')+pack.name} onClick={()=>showSection(section,!open)}>
                  <span aria-hidden="true">{open?'▾':'▸'}</span>
                </button>
                <button type="button" aria-label={pack.name} aria-pressed={category===pack.owner}
                  className={category===pack.owner?'active':''} onClick={()=>{chooseCategory(pack.owner);showSection(section,true);}}>
                  {pack.name}<span className="yz-reference-count">{packEntries.length}</span>
                </button>
              </div>
              <ul className="yz-library-children" id={groupId} hidden={!open}>
                {pack.categories.map(value=>{
                  const key=galleryCategoryKey(pack.owner,value);
                  return <li key={key}><button type="button" className={category===key?'active':''}
                    aria-pressed={category===key} onClick={()=>chooseCategory(key)}>{referenceCategoryLabel(pack.owner,value)}
                    <span className="yz-reference-count">{packEntries.filter(entry=>entry.category===value).length}</span>
                  </button></li>;
                })}
              </ul>
            </div>;
          })}
        </nav>:tab==='专业配置'?<nav className="choice-list yz-library-tree" aria-label="专业配置分类">
          <button type="button" className={!category&&!owner?'active':''}
            aria-pressed={!category&&!owner} onClick={()=>chooseCategory('')}>全部</button>
          {['自定义配置','收藏配置'].map(label=><button type="button" key={label}
            className={category===label?'active':''} aria-pressed={category===label} onClick={()=>chooseCategory(label)}>{label}</button>)}
          {sections.map((section,index)=>{
            const items=searchableOwners.filter(row=>metadata(row)?.category===section);
            const open=!closedSections.has(section);
            const groupId=treeId+'-'+index;
            return <div className="yz-library-branch" role="group" aria-label={section} key={section}>
              <div className="yz-library-branch-head">
                <button type="button" className="yz-library-disclosure" aria-controls={groupId} aria-expanded={open}
                  aria-label={(open?'折叠':'展开')+section} onClick={()=>showSection(section,!open)}>
                  <span aria-hidden="true">{open?'▾':'▸'}</span>
                </button>
                <button type="button" className={category===section&&!owner?'active':''}
                  aria-pressed={category===section&&!owner}
                  onClick={()=>{chooseCategory(section);showSection(section,true);}}>{section}</button>
              </div>
              <ul className="yz-library-children" id={groupId} hidden={!open}>
                {items.map(row=><li key={row.library.owner}><button type="button"
                  className={owner===row.library.owner?'active':''} aria-pressed={owner===row.library.owner}
                  onClick={()=>{setCategory(section);chooseOwner(row.library.owner);}}>{row.name}</button></li>)}
              </ul>
            </div>;
          })}
        </nav>:filters(categories)}
      </div></aside>
      <section className="studio-pane" aria-label="专业目录">{heading(referenceOnly?'参考图墙':chosenOwner?.name??tab)}
        <div className="studio-toolbar">
          <input className="studio-control yz-library-search" type="search" aria-label="搜索专业目录" placeholder={referenceOnly?'搜索名称、用途或编号':'搜索名称、参数或编号'}
            value={query} onChange={event=>{setQuery(event.target.value);setSelection('');setLimit(36);setActionError('');}}/>
          {chosenOwner&&([['presets','预设方案'],['fields','参数目录'],['knowledge','专业知识']] as const).map(([id,label])=>
            <button key={id} className="studio-control" type="button" aria-pressed={mode===id}
              onClick={()=>{setMode(id);setSelection('');setLimit(36);}}>{label}</button>)}
          {tab==='专业配置'&&<ParameterExplanationToggle value={explain} onChange={setExplain}/>}
          {referenceOnly&&<select className="studio-control" aria-label="参考图排序" value={gallerySort} onChange={event=>setGallerySort(event.target.value)}>
            <option value="preset">按预设编号</option><option value="favorites">收藏优先</option>
          </select>}
          {showGallery&&([['图墙',false],['列表',true]] as const).map(([label,list])=>
            <button key={label} className="studio-control" type="button" aria-pressed={galleryList===list}
              onClick={()=>setGalleryList(list)}>{label}</button>)}
          {tab==='专业配置'&&category==='自定义配置'&&<div className="yz-library-create">
            <select className="studio-control" aria-label="新配置所属专业库" value={newOwner?.library.owner??''}
              onChange={event=>setCustomOwner(event.target.value)}>
              {!newOwner&&<option value="">正在读取专业库</option>}
              {directory?.map(row=><option key={row.library.owner} value={row.library.owner}>{row.name}</option>)}
            </select>
            <button className="studio-control" type="button" disabled={!newOwner||acting}
              onClick={()=>void openEntry(newOwner&&{...libraryBase(newOwner),open:()=>onCreate(newOwner.library)})}>新建自定义配置</button>
          </div>}
        </div>
        {chosenOwner&&mode==='presets'&&<div className="yz-preset-filters">
          <nav className="studio-toolbar" aria-label="预设来源">
            {([['all','全部'],['system','系统默认'],['custom','自定义']] as const).map(([id,label])=>
              <button key={id} className="studio-control" type="button" aria-pressed={presetFilter===id}
                onClick={()=>choosePresetFilter(id)}>{label}</button>)}
            {presetFilter==='custom'&&<button className="studio-control" type="button" disabled={acting} aria-expanded={creatingGroup}
              onClick={()=>{setCreatingGroup(value=>!value);setActionError('');}}>＋ 新建子栏目</button>}
            {presetFilter==='custom'&&<button className="studio-control" type="button" disabled={acting}
              onClick={()=>void openEntry({...libraryBase(chosenOwner),open:()=>onCreate(chosenOwner.library,activeGroup||undefined)})}>新建自定义配置</button>}
          </nav>
          {presetFilter==='custom'&&groups.length>0&&<nav className="studio-toolbar yz-preset-subgroups" aria-label="自定义预设子栏目">
            <button className="studio-control" type="button" aria-pressed={!activeGroup}
              onClick={()=>choosePresetFilter('custom')}>全部自定义</button>
            {groups.map(group=><button key={group} className="studio-control" type="button" aria-pressed={activeGroup===group}
              onClick={()=>choosePresetFilter('custom',group)}>{group}</button>)}
          </nav>}
          {presetFilter==='custom'&&creatingGroup&&<div className="studio-toolbar yz-preset-subgroups" role="group" aria-label="新建预设子栏目">
            <input className="studio-control" aria-label="子栏目名称" value={groupName} maxLength={60}
              placeholder="子栏目名称" onChange={event=>setGroupName(event.target.value)}
              onKeyDown={event=>{
                if(event.key==='Enter'&&!event.nativeEvent.isComposing&&groupName.trim()){
                  event.preventDefault();void savePresetGroup(groupName.trim());
                }
              }}/>
            <button className="studio-control" type="button" disabled={acting||!groupName.trim()}
              onClick={()=>void savePresetGroup(groupName.trim())}>保存子栏目</button>
          </div>}
        </div>}
        <div className="studio-scroll yz-library-results">
          {issue&&<p role="status">{issue} <button className="studio-control" onClick={()=>setRevision(value=>value+1)}>刷新</button></p>}
          {showingKnowledge?(loaded?<LibraryKnowledge library={loaded} focusId="" expanded={explain}/>:
            <p className="studio-empty">正在读取专业知识…</p>):
            <div ref={masonry} className={showGallery?'yz-reference-cards':undefined} data-image-masonry={showMasonry||undefined}>
              {entries.slice(0,displayLimit).map(row=>{
                const illustration=row.illustration;
                const ownerRow=row.parameters?.row;
                const focus=row.parameters?.focus;
                const presetId=focus?.startsWith('preset:')?focus.slice('preset:'.length):undefined;
                const favorite=presetId&&ownerRow?.presets.find(preset=>preset.id===presetId)?.favorite;
                const canCombine=!!ownerRow&&!!presetId&&combinationOwners.has(ownerRow.library.owner);
                const picked=canCombine&&combination.some(pick=>pick.library.owner===ownerRow.library.owner&&
                  pick.presetId===presetId&&pick.library.ownerRevision===ownerRow.library.ownerRevision);
                const imageTile=!!illustration&&showGallery;
                const button=<button className="yz-library-card" type="button" aria-pressed={row.key===selection}
                  onClick={event=>selectOrOpenEntry(row,event.currentTarget)}>
                  {illustration?<img className="yz-reference-image" src={professionalReferenceUrl(illustration.owner,illustration.presetId,'thumb')}
                    width={illustration.width} height={illustration.height} alt="" loading="lazy"/>:
                    row.image&&<img src={row.image.src} alt="" loading="lazy"/>}
                  {row.cover&&<Cover row={row.cover} revision={revision}/>}
                  <span><strong>{row.title}</strong>{illustration?<small className="yz-reference-tags">
                    <span>{illustration.libraryName}</span><span>{referenceCategoryLabel(illustration.owner,illustration.category)}</span><span>{illustration.presetId}</span>
                  </small>:<small>{row.summary||row.category}</small>}</span>
                </button>;
                if(!imageTile&&!canCombine)return <div key={row.key}>{button}</div>;
                return <article key={row.key} className={imageTile?'yz-reference-tile':'yz-combo-tile'}>
                  {button}<button type="button" className="yz-reference-heart" aria-pressed={!!favorite}
                    aria-label={(favorite?'取消收藏 ':'收藏 ')+row.title} disabled={acting||applyingCombination}
                    onClick={()=>ownerRow&&presetId&&void saveFavorite(ownerRow,presetId)}>
                    <Icon name="heart" size={15}/>
                  </button>
                  {canCombine&&<button type="button" className="yz-reference-plus" aria-pressed={picked}
                    aria-label={(picked?'从快捷组合移除 ':'加入快捷组合 ')+row.title} disabled={applyingCombination}
                    onClick={()=>toggleCombination(ownerRow,presetId,row.title)}>
                    <Icon name={picked?'check':'plus'} size={15}/>
                  </button>}
                </article>;
              })}
            </div>}
          {!entries.length&&<p className="studio-empty">{!directory&&(tab==='专业配置'||referenceOnly)?'正在读取专业配置…':'当前分类没有匹配项目。'}</p>}
          {displayLimit<entries.length&&<button className="studio-control" onClick={()=>setLimit(limit+36)}>显示更多</button>}
        </div>
        <footer className="studio-list-foot yz-combo-dock"><span>{tab==='专业配置'&&!category&&!chosenOwner&&directory?
          `${directory.length} 库 · ${directory.reduce((sum,row)=>sum+row.fields.length,0)} 个变量`:`共 ${entries.length} 项`}</span>
          <div className="yz-combo-picks" aria-label="快捷组合">
            {combination.map(pick=><button className="studio-control" type="button" key={pick.library.owner}
              disabled={applyingCombination} aria-label={'从快捷组合移除 '+pick.name}
              onClick={()=>setCombination(items=>items.filter(item=>item!==pick))}>{pick.ownerName} · {pick.name} ×</button>)}
          </div>
          {combinationStatus&&<span role="status">{combinationStatus}</span>}
          <button className="studio-primary" type="button" disabled={!quickPicks.length||applyingCombination}
            onClick={()=>void applyCombination(quickPicks)}>{applyingCombination?'正在应用…':'快速应用'}</button>
        </footer>
      </section>
      <section className="studio-pane inspector-pane" aria-label="详情">{heading(referenceOnly?'参考详情':'详情')}
        <div className="studio-scroll inspector-content yz-library-details">
          {!selected&&<p role="status">{selection?'所选项目的版本已变化或已移除，请重新选择。':referenceOnly?'选择一张图查看详情，再点一次放大。':'选择条目查看详情，再点一次打开。'}</p>}
          {selected&&<>
            {selectedIllustration&&<button className="yz-reference-hero" type="button" aria-label="放大所选参考图"
              onClick={event=>openIllustration(selectedIllustration,event.currentTarget)}>
              <img src={professionalReferenceUrl(selectedIllustration.owner,selectedIllustration.presetId)} alt={selectedIllustration.alt}
                width={selectedIllustration.width} height={selectedIllustration.height}/>
            </button>}
            <h3>{selected.title}</h3>
            {selectedIllustration?<section className="yz-reference-info" aria-label="参考用途">
              <div className="yz-reference-tags"><span>{selectedIllustration.libraryName}</span><span>{selectedIllustration.category}</span><span>{selectedIllustration.presetId}</span></div>
              <h4>{selectedIllustration.owner==='image_quality'?'成像效果示意':'参考用途'}</h4><p>{selectedIllustration.caption}</p>
            </section>:<p>{selected.summary||selected.category}</p>}
            {!!related.length&&<section className="yz-reference-info" aria-label="同组参考">
              <h4>同组参考</h4><div className="yz-reference-related">{related.map(entry=><button key={entry.key} type="button"
                className="studio-control" title={entry.title} aria-label={entry.title} onClick={()=>{
                  if(!entries.some(row=>row.key===entry.key)){setQuery('');chooseCategory(galleryCategoryKey(entry.illustration.owner,entry.category));}
                  setSelection(entry.key);
                }}>
                <img src={professionalReferenceUrl(entry.illustration.owner,entry.illustration.presetId,'thumb')} alt="" loading="lazy"/>
              </button>)}</div>
            </section>}
            {selected.image&&<img src={selected.image.src} alt={selected.image.alt}/>}
            {selected.cover&&<Cover row={selected.cover} large revision={revision}/>}
            {selected.details}
            {selected.parameters&&<p>库版本 {selected.parameters.row.library.libraryVersion} · 修订 {selected.parameters.row.library.ownerRevision}</p>}
            {customPreset&&<label className="yz-preset-assignment">所属子栏目
              <select className="studio-control" value={customPreset.group??''} disabled={acting}
                onChange={event=>void savePresetGroup(event.target.value,customPreset.id)}>
                <option value="">未分组</option>
                {groups.map(group=><option key={group} value={group}>{group}</option>)}
              </select>
            </label>}
            {loaded&&selected.parameters&&(referenceOnly?
              <details><summary>关联预设参数</summary><LibraryKnowledge key={selected.key} library={loaded} focusId={selected.parameters.focus??''} expanded={explain}/></details>:
              <LibraryKnowledge key={selected.key} library={loaded} focusId={selected.parameters.focus??''} expanded={explain}/>)}
          </>}
          {actionError&&<p role="alert">{actionError}</p>}
        </div>
        {selected?.open&&<footer className="studio-actions">
          {referenceOnly&&selectedIllustration&&<button className="studio-control" type="button"
            onClick={event=>openIllustration(selectedIllustration,event.currentTarget)}>放大预览</button>}
          <button className="studio-primary grow" type="button" disabled={acting} onClick={()=>void openEntry(selected)}>{selected.action}</button>
          {browseOwner&&<button className="studio-control" type="button" disabled={acting}
            onClick={()=>{setCategory(metadata(browseOwner)?.category??'');chooseOwner(browseOwner.library.owner);}}>查看库内预设</button>}
          {favoriteTarget&&<button className="studio-control" type="button" aria-pressed={!!favoriteActive}
            disabled={acting} onClick={()=>void saveFavorite(favoriteTarget.row,favoritePreset)}>
            {(favoriteActive?'取消收藏':'收藏')+(favoritePreset?'预设':'专业库')}
          </button>}
          {chosenOwner&&focus&&<button className="studio-control" type="button" aria-pressed={!!chosenOwner.favorite}
            disabled={acting} onClick={()=>void saveFavorite(chosenOwner)}>{chosenOwner.favorite?'取消收藏专业库':'收藏专业库'}</button>}
          {selected.apply&&<button className="studio-control" type="button" onClick={selected.apply}>应用到当前创作</button>}
        </footer>}
      </section>
    </div>
  </>;
}
