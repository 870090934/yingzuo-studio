import {mediaFor} from './studio-workflows';
import {openPicker} from './studio-flow-ui';
import {useState} from 'react';
import {Art,Button,ChoiceList,Filter,Group,Icon,Meter,NativeSelect,Pane,Search,Switch,Tags,Tabs,toggleId} from './studio-ui';
import {lightFields,initialValues,referenceGroups,referenceItems,referenceTools,supplementaryReferences,presets,professionalRows,presetModules,assetItems,find,semanticLighting} from './studio-data';

function ViewButtons({list,change}){
  return <div className="studio-view-buttons">
    <Button className="studio-control" type="button" aria-label="网格视图" aria-pressed={!list} onClick={()=>change(false)}><Icon name="grid"/></Button>
    <Button className="studio-control" type="button" aria-label="列表视图" aria-pressed={list} onClick={()=>change(true)}><Icon name="list"/></Button>
  </div>;
}
function Favorite({item,studio,patch}){
  const on=studio.favorites.includes(item.id);
  return <Button type="button" className="favorite" aria-pressed={on} aria-label={(on?'取消收藏 ':'收藏 ')+item.name}
    onClick={()=>patch({favorites:toggleId(studio.favorites,item.id)})}>{on?'★':'☆'}</Button>;
}
function MediaCard({item,active,select,studio,patch,batch,checked,toggle}){
  return <article className={'studio-card '+(active?'chosen':'')} data-menu-media={item.id} data-menu-title={item.name}>
    <Button className="card-select" type="button" aria-label={item.name} aria-pressed={active} onClick={()=>select(item.id)}>
      <AssetArt item={item}/>
      <span className="card-info"><strong>{item.name}</strong><Tags items={item.tags.slice(0,3)}/></span>
    </Button>
    {studio&&<Favorite item={item} studio={studio} patch={patch}/>}
    {batch&&<input type="checkbox" className="batch-check" aria-label={'选择 '+item.name} checked={checked} onChange={toggle}/>}
  </article>;
}
function AssetArt({item,className=''}){
  return item.url?<img className={'studio-art local-asset-image '+className} alt={item.name} src={item.url}/>
    :<Art crop={item.crop} label={item.name} className={className}/>;
}
function CollectionFooter({items,page,step,setPage,label,children}){
  const total=Math.max(1,Math.ceil(items/step));
  return <footer className="studio-list-foot">
    <span>{label||('共 '+items+' 项')}</span>{children}
    <div aria-label="翻页" className="studio-pager">
      <Button type="button" aria-label="上一页" disabled={page===1} onClick={()=>setPage(page-1)}>‹</Button>
      {Array.from({length:total},(_,i)=>i+1).map(i=><Button type="button" aria-current={i===page?'page':undefined} key={i} onClick={()=>setPage(i)}>{i}</Button>)}
      <Button type="button" aria-label="下一页" disabled={page===total} onClick={()=>setPage(page+1)}>›</Button>
    </div>
  </footer>;
}
function LocalPage({title,description,tabLabel,items,value,change,actions,children}){
  return <div className="global-studio-page">
    <header className="local-page-title"><div><h1 tabIndex={-1}>{title}</h1><span className="mock-tag">模拟样机</span><p>{description}</p></div>{!items&&actions}</header>
    {items&&<div className="local-page-tabs"><Tabs className="row-tabs" label={tabLabel} options={items} active={value} change={change}/>{actions}</div>}
    {children}
  </div>;
}

const referenceCategories=[
  ['全部素材','9'],['人物参考','5'],['面部与妆容','0'],['发型与发色','0'],['身材体态','0'],['姿态动作','0'],
  ['服装造型','0'],['场景环境','3'],['室内场景','2'],['室外场景','1'],['光影氛围','1'],['摄影构图','0'],['风格美学','0'],
];
const refGroup={'室内场景':['卧室窗边_01.jpg','雨夜玻璃_01.jpg'],'室外场景':['雨滴路面.jpg']};
export function ReferencePage({studio,patch,show,notify,go}){
  const [category,setCategory]=useState('全部素材'),[query,setQuery]=useState(''),[order,setOrder]=useState('按相关度');
  const [group,setGroup]=useState('全部');
  const [list,setList]=useState(false),[density,setDensity]=useState(3),[page,setPage]=useState(1);
  const [tags,setTags]=useState([]),[aspect,setAspect]=useState('3:4'),[usage,setUsage]=useState('不限用途');
  const [kind,setKind]=useState(['图片']),[more,setMore]=useState(false);
  const defaultCatalogue=group==='全部'?referenceItems:[...referenceItems,...supplementaryReferences];
  const results=defaultCatalogue.filter(item=>
    (group==='全部'||item.group===group)
    &&(category==='全部素材'||item.category===category||refGroup[category]?.includes(item.name))
    &&kind.includes(item.kind)&&[item.name,item.category,...item.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase())
    &&tags.every(tag=>item.tags.includes(tag))
    &&(usage!=='场景参考'||item.category==='场景环境'));
  const selected=results.find(item=>item.id===studio.reference)||results[0];
  const toolsOnly=group==='专业工具';
  const personSelected=selected?.group==='人物卡';
  function changeGroup(value){
    setGroup(value);setCategory('全部素材');setTags([]);setQuery('');setUsage('不限用途');setKind(['图片']);setPage(1);
  }
  if(order==='按名称')results.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
  if(order==='最近收录')results.reverse();
  const pageSize=9,actualPage=Math.min(page,Math.max(1,Math.ceil(results.length/pageSize)));
  function useReference(){
    if(!selected)return;
    if(personSelected){patch({appliedPerson:'c0'});notify('已使用模拟人物卡 · 林夏_主卡');return;}
    if(!studio.usedReferences.includes(selected.id))patch({usedReferences:[...studio.usedReferences,selected.id]});
    notify('已加入本次模拟创作 · '+selected.name);
  }
  return <div className="surface-grid reference-layout">
    <Pane title="参考分类" className="sidebar-pane" right={<span className="subtle">筛选</span>}>
      <div className="studio-scroll">
        <Group title="工作台固定分组"><ChoiceList title="参考素材固定分组" items={['全部',...referenceGroups]} active={group} choose={changeGroup}/></Group>
        <ChoiceList title="参考分类清单" items={referenceCategories} active={category} choose={value=>{setCategory(value);setPage(1);}}/>
        <Group title="筛选条件">
          <div className="check-list">{['图片','影视','插画'].map(value=><label key={value}><input type="checkbox" checked={kind.includes(value)}
            onChange={()=>setKind(toggleId(kind,value))}/>{value}</label>)}</div>
          <label className="field-row"><span>用途</span><Filter label="参考用途" value={usage} options={['不限用途','场景参考']} change={setUsage}/></label>
          <div className="ratios"><Tabs className="row-tabs" label="参考查看比例" options={['3:4','4:3','16:9','1:1']} active={aspect} change={setAspect}/></div>
          <Button className="text-action" type="button" aria-expanded={more} onClick={()=>setMore(!more)}>⌄ 更多筛选</Button>
          {more&&<Button className="studio-control" type="button" onClick={()=>{setKind(['图片']);setUsage('不限用途');setTags([]);setQuery('');setCategory('全部素材');}}>清除筛选</Button>}
        </Group>
      </div>
    </Pane>
    <Pane title="素材浏览" className="results-pane">
      <div className="studio-toolbar"><ViewButtons list={list} change={setList}/><Search label="搜索素材关键词" value={query} change={setQuery}/>
        <Filter label="素材排序" value={order} options={['按相关度','按名称','最近收录']} change={setOrder}/>
        <input className="density-control" aria-label="缩略图密度" type="range" min="2" max="5" value={density} onChange={e=>setDensity(Number(e.target.value))}/>
      </div>
      <div className="chip-filters">{['雨夜','室内','窗边','冷色','侧光'].map(value=><Button key={value} type="button"
        aria-pressed={tags.includes(value)} onClick={()=>setTags(toggleId(tags,value))}>{value}{tags.includes(value)?' ×':''}</Button>)}</div>
      <div className="studio-scroll">
        <div className={'media-grid reference-grid '+(list?'as-list':'')} style={{'--columns':density}}>
          {results.slice((actualPage-1)*pageSize,actualPage*pageSize).map(item=><MediaCard key={item.id} item={item} active={studio.reference===item.id}
            select={reference=>patch({reference})} studio={studio} patch={patch}/>)}
        </div>
        {toolsOnly?<div className="tool-directory">{referenceTools.map(({id,icon,name,caption})=><Button key={id} className="studio-control"
          onClick={()=>go({classification:'category-reverse',color:'color-studio',composition:'structure'}[id])}><Icon name={icon}/><span>{name}</span></Button>)}</div>:
          !results.length&&<p className="studio-empty">没有符合当前筛选的素材。</p>}
      </div>
      <CollectionFooter items={results.length} page={actualPage} step={pageSize} setPage={setPage}/>
    </Pane>
    <Pane title="详情与选用" className="inspector-pane">
      <div className="studio-scroll inspector-content">{selected?<><Button className="preview-button" type="button" aria-label="放大参考图" onClick={()=>show(selected.name,<Art className="dialog-figure" crop={selected.crop} label={selected.name}/>)}>
          <Art crop={selected.crop} label={selected.name} className="reference-large" style={{aspectRatio:aspect==='3:4'?1.43:aspect.replace(':','/')}}/>
        </Button>
        <div className="asset-headline"><strong>{selected.name}</strong><span>{selected.kind} · {selected.size}</span><span>1536 × 2048（示例）</span></div>
        <Group title="标签"><Tags items={selected.tags}/></Group>
        <Group title="来源"><p>本机参考图册／雨夜窗边</p><p>收录日期　2026-11-26</p><p>用途　样机展示</p></Group>
        <Group title="关联建议"><div className="related-strip">{referenceItems.filter(item=>item.id!==selected.id).slice(0,4).map(item=>
          <Button type="button" key={item.id} aria-label={'查看 '+item.name} onClick={()=>{changeGroup('全部');patch({reference:item.id});}}><Art crop={item.crop}/></Button>)}</div></Group>
      </>:<p className="studio-empty">{toolsOnly?'工具入口使用同一工作台操作。':'请选择一项参考素材。'}</p>}</div>
      <footer className="studio-actions"><Button className="studio-primary grow" type="button" disabled={!selected} onClick={useReference}>
              {personSelected?(studio.appliedPerson==='c0'?'✓ 已使用人物卡':'✓ 使用人物卡'):
          selected&&studio.usedReferences.includes(selected.id)?'✓ 已选用素材':'✓ 选用素材'}</Button>{selected&&<Favorite item={selected} studio={studio} patch={patch}/>}</footer>
    </Pane>
  </div>;
}

function PresetControls({item,studio,patch,advanced=false}){
  const values=studio.libraryValues[item.id]||item.values;
  const semantic=studio.semanticChoices[item.id]||{};
  const locks=studio.configLocks[item.id]||{};
  function saveValues(next){
    patch({libraryValues:{...studio.libraryValues,[item.id]:next}});
  }
  return <>
    <Group title={advanced?'光影示例（待映射）':'核心参数（示例）'}>
      <p className="subtle">滑块供界面演示。采用方案时只更新本地样机，连续值不进入模型请求。</p>
      {lightFields.map(({name,min,max,step,unit},i)=><div className="parameter-control" key={name}>
        <Meter label={name} value={values[i]} min={min} max={max} step={step} unit={unit} numeric={advanced} disabled={!!locks[name]}
          change={value=>saveValues(values.map((old,index)=>index===i&&!locks[name]?value:old))}/>
        {advanced&&<Switch ariaLabel={'锁定'+name} checked={!!locks[name]}
          onChange={()=>patch({configLocks:{...studio.configLocks,[item.id]:{...locks,[name]:!locks[name]}}})}/>}
      </div>)}
      <Button className="text-action" onClick={()=>saveValues(item.values.map((initial,index)=>locks[lightFields[index].name]?values[index]:initial))}>
        恢复默认</Button>
    </Group>
    {advanced&&<>
      <Group title="专业语义（灯光库选项）">{semanticLighting.map(field=><label className="field-row" key={field.id}>
        <span>{field.label}</span><Filter label={field.label} value={semantic[field.id]||'未设置'}
          options={['未设置',...field.options]} change={value=>patch({semanticChoices:{...studio.semanticChoices,[item.id]:{...semantic,[field.id]:value}}})}/></label>)}
        <p>现有库字段有离散选项，图中百分比不自动换算为这些选项。</p>
      </Group>
      <Group title="图像处理（待接）" open={false}><p>清晰度、颗粒与局部处理需由实际处理器提供能力和结果。</p></Group>
    </>}
  </>;
}

function SchemeInspector({item,studio,patch,notify,advanced,go}){
  const [tab,setTab]=useState(advanced?'参数设置':'方案说明');
  const [mode,setMode]=useState('基础参数');
  function apply(){patch({appliedPreset:item.id,adoptedValues:[...(studio.libraryValues[item.id]||item.values)]});notify('已应用到模拟创作 · '+item.name);}
  return <Pane title={advanced?'参数与方案':'方案详情'} className="inspector-pane preset-inspector">
    {advanced&&<Tabs className="row-tabs" label="方案详情视图" options={['参数设置','方案混合','关联推荐']} active={tab} change={setTab}/>}
    <div className="studio-scroll inspector-content">
      {advanced?<><h3>{item.module} · {item.name}</h3>
        <Tabs className="row-tabs" label="参数范围" options={['基础参数','高级参数','组合预设']} active={mode} change={setMode}/></>
        :<div className="scheme-head"><Art crop={item.crop} label={item.name}/><div><strong>{item.name}</strong><Tags items={item.tags}/>
          <p>更新　2026-11-26</p><p>适用范围　摄影语义</p><p>方案类型　{item.module}</p></div><Favorite item={item} studio={studio} patch={patch}/></div>}
      {!advanced&&<Group title="方案说明"><p>适用 {item.scene}。可在下方调整示例灯光，采用后同步到当前模拟创作。</p></Group>}
      {tab==='方案混合'?<Group title="方案组预览"><p>{studio.scheme.length?studio.scheme.map(id=>find(presets,id).name).join('、'):'当前方案组为空。'}</p><Button className="studio-control" onClick={()=>go('schemes')}>打开方案混合</Button></Group>
        :tab==='关联推荐'?null:<PresetControls item={item} studio={studio} patch={patch} advanced={advanced&&mode!=='组合预设'}/>}
      {(!advanced||tab==='关联推荐')&&<Group title="关联推荐（示例）"><div className="related-strip">{presets.filter(row=>row.id!==item.id).slice(0,5).map(row=>
        <Button key={row.id} type="button" aria-label={'查看 '+row.name} onClick={()=>patch({preset:row.id})}><Art crop={row.crop}/></Button>)}</div></Group>}
      {!advanced&&<Group title="应用范围与建议" open={false}><p>采用只更新本次模拟创作。</p></Group>}
    </div>
    <footer className="studio-actions">
      <Button type="button" className={advanced?'studio-primary grow':'studio-control grow'} onClick={advanced?apply:()=>{
        if(!studio.scheme.includes(item.id))patch({scheme:[...studio.scheme,item.id]});notify('已加入本地演示方案组');}}>
        {advanced?(studio.appliedPreset===item.id?'✓ 已应用到当前创作':'✓ 应用到当前创作'):'加入方案组 ＋'}</Button>
      <Button type="button" className={advanced?'studio-control':'studio-primary grow'} onClick={advanced?()=>go('schemes'):apply}>
        {advanced?'保存为方案':(studio.appliedPreset===item.id?'✓ 已应用到创作':'应用到创作')}</Button>
    </footer>
  </Pane>;
}

function PresetBrowser({advanced=false,catalogueView='方案库',studio,patch,show,notify,go}){
  const [tab,setTab]=useState(advanced?'方案库':'全部方案'),[module,setModule]=useState('全部模块'),[query,setQuery]=useState('');
  const [list,setList]=useState(advanced),[sort,setSort]=useState(advanced?'排序：推荐':'排序：最近使用'),[page,setPage]=useState(1);
  const [scene,setScene]=useState('全部场景');
  const items=(advanced?professionalRows:presets).filter(item=>
    (module==='全部模块'||item.module===module)&&[item.name,item.scene,...item.tags].join(' ').includes(query.trim())
    &&(scene==='全部场景'||item.scene.includes(scene))
    &&(!['收藏','我的收藏'].includes(tab)||studio.favorites.includes(item.id))
    &&(tab!=='项目方案'||studio.scheme.includes(item.id))
    &&(catalogueView!=='元素库'||item.module==='场景与环境')
    &&(catalogueView!=='模板库'||['光影与色彩','基础控制'].includes(item.module))
    &&(catalogueView!=='自定义'||studio.libraryValues[item.id]||studio.scheme.includes(item.id)));
  if(sort==='排序：名称')items.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
  const selected=find(presets,studio.preset);
  const pageSize=advanced?8:12,actualPage=Math.min(page,Math.max(1,Math.ceil(items.length/pageSize)));
  return <div className={'surface-grid '+(advanced?'professional-layout':'library-layout')}>
    <Pane title={advanced?'模块导航':'方案分类'} className="sidebar-pane">
      <div className="studio-scroll">
        <ChoiceList title="全部方案" items={[[advanced?'全部模块':'全部方案',advanced?'8':'12']]} active={module==='全部模块'?(advanced?'全部模块':'全部方案'):module}
          choose={()=>{setModule('全部模块');setTab(advanced?'方案库':'全部方案');}}/>
        {presetModules.map(([name,children],index)=><Group title={name} open={index<(advanced?4:6)} key={name}>
          <ChoiceList title={name+'分类'} items={[[name,presets.filter(row=>row.module===name).length],...children]}
            active={module} choose={()=>setModule(name)}/>
        </Group>)}
        {!advanced&&<ChoiceList title="方案快捷筛选" items={['我的收藏','最近使用','项目方案']} active={tab} choose={setTab}/>}
      </div>
    </Pane>
    <Pane title={advanced?'专业方案库':catalogueView==='方案库'?'全部方案库':catalogueView} className="results-pane">
      {advanced&&<Tabs className="row-tabs" label="方案库范围" options={['方案库','我的方案','团队方案','收藏']} active={tab} change={setTab}/>}
      <div className="studio-toolbar">
        <Search label="搜索方案（名称、标签、风格）" value={query} change={setQuery}/>
        <Filter label="模块筛选" value={module} options={['全部模块',...presetModules.map(([name])=>name)]} change={setModule}/>
        <Filter label="使用场景" value={scene} options={['全部场景','人像','室内','雨夜','城市']} change={setScene}/>
        <Filter label="方案排序" value={sort} options={[advanced?'排序：推荐':'排序：最近使用','排序：名称']} change={setSort}/>
        <ViewButtons list={list} change={setList}/>
      </div>
      <div className="studio-scroll">
        {!advanced&&<h3 className="grid-count">{catalogueView==='方案库'?'全部方案':catalogueView}（{items.length}）</h3>}
        {list?<div className="preset-list">
          <div className="preset-columns" aria-hidden="true"><span>方案名称</span><span>适用场景／风格</span><span>关键参数</span><span>更新时间</span></div>
          {items.slice((actualPage-1)*pageSize,actualPage*pageSize).map((item,index)=><article key={item.id} className={studio.preset===item.id?'chosen':''}>
            <Button type="button" className="preset-line" aria-label={item.name} aria-pressed={studio.preset===item.id} onClick={()=>patch({preset:item.id})}>
              <span><i className="table-mark" aria-hidden="true">{studio.preset===item.id?'✓':'□'}</i><Art crop={item.crop}/>
                <span><strong>{item.name}</strong><Tags items={item.tags}/></span></span>
              <span>{item.scene}</span><span>光比 {item.values[0].toFixed(2)} · 主光 {item.values[1]}%</span><time>11-{26-index} 10:24</time>
            </Button><Favorite item={item} studio={studio} patch={patch}/></article>)}
          </div>:<div className="media-grid scheme-grid">{items.slice((actualPage-1)*pageSize,actualPage*pageSize).map(item=>
            <MediaCard key={item.id} item={item} active={studio.preset===item.id} select={preset=>patch({preset})} studio={studio} patch={patch}/>)}</div>}
        {!items.length&&<p className="studio-empty">没有符合当前筛选的方案。</p>}
      </div>
      <CollectionFooter items={items.length} page={actualPage} step={pageSize} setPage={setPage} label={'共 '+items.length+' 条示例方案'}/>
    </Pane>
    <SchemeInspector item={selected} studio={studio} patch={patch} notify={notify} advanced={advanced} go={go}/>
  </div>;
}

export function ProfessionalPage(props){return <PresetBrowser {...props} advanced/>;}
export function LibraryPage(props){
  const [tab,setTab]=useState('方案库');
  const actions=<div className="local-actions">
    <Button className="studio-control" onClick={()=>props.go('recipes')}>配方管理</Button>
    <Button className="studio-control" type="button" disabled title="正式模板导入与版本校验待适配">导入方案</Button>
    <Button className="studio-primary" type="button" onClick={()=>props.go('schemes')}>新建方案 ＋</Button></div>;
  return <LocalPage title="专业库" description="专业方案与创作资源 · 可浏览、调用、组合并应用到模拟创作"
    tabLabel="专业库分类" items={['方案库','元素库','模板库','自定义']} value={tab} change={setTab} actions={actions}>
    <PresetBrowser {...props} catalogueView={tab}/>
  </LocalPage>;
}

const assetCategories=['全部资产','图片素材','视频素材','模型文件','预设方案','提示词库','Lora／权重','参考资料','其他文件'];
export function AssetsPage({studio,patch,show,notify,act}){
  const [tab,setTab]=useState('全部资产'),[category,setCategory]=useState('全部资产'),[query,setQuery]=useState('');
  const [list,setList]=useState(false),[batch,setBatch]=useState(false),[checked,setChecked]=useState([]),[page,setPage]=useState(1);
  const [order,setOrder]=useState('排序：更新时间'),[use,setUse]=useState('使用状态：全部'),[tag,setTag]=useState('风格标签：全部');
  const [folder,setFolder]=useState(null),[folderName,setFolderName]=useState('');
  const archived=studio.workflow.reverse.actions.filter(row=>row.action==='保存为资产').map(row=>{
    const found=studio.workflow.localSources.find(item=>item.id===row.media);
    const media=mediaFor(row.media);
    return {id:'a-archive-'+row.output,name:row.category+(row.media?' · 分类图':' · 分类正文'),url:found?.url||(media?'reference/r05/media/'+media.file:undefined),
      archive:true,media:row.media,text:row.text,kind:row.media?'分类图片示例':'分类文字示例',
      category:row.media?'图片素材':'提示词库',tags:['分类反推','本地示例'],size:'样机记录',source:row.source};
  });
  const allAssets=[...archived,...studio.workflow.localSources.map(({id,label,url,size})=>({id,name:label,url,size:Math.ceil(size/1024)+' KB',
    kind:'本地图片',category:'图片素材',tags:['本地导入']})),...assetItems];
  const included=new Set([...studio.usedAssets,...studio.workflow.linkedReferences.map(row=>row.originId||row.media)]);
  const items=allAssets.filter(item=>
    (tab==='回收站'?studio.trash.includes(item.id):!studio.trash.includes(item.id))
    &&(tab!=='我的收藏'||studio.favorites.includes(item.id))
    &&(tab!=='最近使用'||included.has(item.id))
    &&(category==='全部资产'||category===item.category)
    &&(use==='使用状态：全部'||included.has(item.id)===(use==='已使用'))
    &&(tag==='风格标签：全部'||item.tags.includes(tag))
    &&[item.name,...item.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  if(order==='排序：名称')items.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
  const selected=items.find(item=>item.id===studio.asset)||items[0];
  const pageSize=14,actualPage=Math.min(page,Math.max(1,Math.ceil(items.length/pageSize)));
  const visibleIds=new Set(items.map(item=>item.id));
  const activeIds=batch?checked.filter(id=>visibleIds.has(id)):selected?[selected.id]:[];
  function useAsset(ids){
    if(!ids.length)return;
    const visuals=ids.map(id=>allAssets.find(row=>row.id===id)).filter(row=>row?.category==='图片素材');
    for(const row of visuals.filter(item=>item.url)){
      act({type:'reference-link',id:row.media||row.id,originId:row.id,group:'其他参考'});
    }
    const fixtureIds=visuals.filter(row=>!row.url).map(row=>row.id);
    if(fixtureIds.length)patch({usedAssets:[...new Set([...studio.usedAssets,...fixtureIds])]});
    notify(visuals.length?'已在模拟创作中添加 '+visuals.length+' 项图片':'当前选择没有可用的图片参考');
  }
  function deleteItems(ids){
    if(!ids.length)return;
    for(const id of ids)if(id.startsWith('file-')||id.startsWith('a-archive-'))act({type:'reference-unlink',id});
    patch({trash:[...new Set([...studio.trash,...ids])],usedAssets:studio.usedAssets.filter(id=>!ids.includes(id))});
    setChecked([]);notify('已移入本地模拟回收站');
  }
  const actions=<div className="local-actions">
    <Button className="studio-control" type="button" onClick={()=>openPicker({show,studio,act,title:'上传本地图片',multiple:true,uploadOnly:true,
      pick:ids=>{patch({asset:ids[0]});setTab('全部资产');setCategory('全部资产');setQuery('');setPage(1);}})}>上传资源 ⌄</Button>
    <Button className="studio-control" type="button" onClick={()=>{setFolderName('');setFolder('editing');}}>新建文件夹</Button>
    <Button className="studio-control" type="button" aria-pressed={batch} onClick={()=>{setBatch(!batch);setChecked([]);}}>批量管理</Button>
  </div>;
  return <LocalPage title="我的资产" description="个人资源中心 · 素材管理、分类归档和复用" tabLabel="资产范围"
    items={['全部资产','我的收藏','最近使用','回收站']} value={tab} change={value=>{setTab(value);setCategory('全部资产');setChecked([]);}} actions={actions}>
    <div className="surface-grid archive-layout">
      <Pane title="资产分类" className="sidebar-pane">
        <div className="studio-scroll">
          <ChoiceList title="资产分类清单" items={assetCategories.map(name=>[name,name==='全部资产'?allAssets.length:allAssets.filter(item=>item.category===name).length])}
            active={category} choose={setCategory}/>
          <Group title="我的文件夹">
            <ChoiceList title="文件夹" items={['项目素材','摄影参考','服装妆造','场景环境','动作姿态','角色资产','风格研究',...(folder&&folder!=='editing'?[folder]:[])]}
              active={category} choose={value=>{setCategory(value==='项目素材'?'全部资产':value);}}/>
            {folder==='editing'&&<form className="folder-form" onSubmit={event=>{event.preventDefault();if(folderName.trim())setFolder(folderName.trim());}}>
              <input className="studio-control" aria-label="文件夹名称" value={folderName} onChange={event=>setFolderName(event.target.value)}/>
              <Button type="submit" className="studio-control">创建</Button></form>}
          </Group>
        </div>
        <footer className="studio-list-foot"><span>存储空间 · 示例</span><span>420.6 GB / 2.0 TB</span></footer>
      </Pane>
      <Pane title="资产浏览" className="results-pane">
        <div className="studio-toolbar">
          <Search label="搜索资产名称、描述或标签" value={query} change={setQuery}/>
          <Filter label="资产类型" value={category} options={[...new Set([...assetCategories,category])]} change={setCategory}/>
          <Filter label="资产风格" value={tag} options={['风格标签：全部','雨夜','人像','梦核','场景']} change={setTag}/>
          <Filter label="使用状态" value={use} options={['使用状态：全部','已使用','未使用']} change={setUse}/>
          <Filter label="资产排序" value={order} options={['排序：更新时间','排序：名称']} change={setOrder}/>
          <ViewButtons list={list} change={setList}/>
        </div>
        <div className="studio-scroll"><div className={'media-grid archive-grid '+(list?'as-list':'')}>
          {items.slice((actualPage-1)*pageSize,actualPage*pageSize).map(item=><MediaCard item={item} key={item.id} active={selected?.id===item.id}
            studio={studio} patch={patch} select={asset=>patch({asset})} batch={batch} checked={checked.includes(item.id)} toggle={()=>setChecked(toggleId(checked,item.id))}/>)}</div>
          {!items.length&&<p className="studio-empty">当前范围没有可显示的资产。</p>}
        </div>
        <div className="batch-bar"><span>已选择 {activeIds.length} 项</span>
          {tab==='回收站'?<Button type="button" className="studio-control" disabled={!activeIds.length} onClick={()=>{
            patch({trash:studio.trash.filter(id=>!activeIds.includes(id))});setChecked([]);notify('已恢复选中资产。');
          }}>恢复选中项</Button>:<>
            <Button className="studio-control" type="button" disabled={!activeIds.some(id=>allAssets.some(row=>row.id===id&&row.category==='图片素材'))} onClick={()=>useAsset(activeIds)}>设为参考</Button>
            <Button className="studio-control" type="button" disabled={!activeIds.length} onClick={()=>deleteItems(activeIds)}>移入回收站</Button></>}
        </div>
        <CollectionFooter items={items.length} page={actualPage} step={pageSize} setPage={setPage}/>
      </Pane>
      <Pane title="资产详情" className="inspector-pane">
        <div className="studio-scroll inspector-content">{selected?<><Button type="button" className="preview-button" aria-label="放大资产"
            onClick={()=>show(selected.name,<AssetArt item={selected} className="dialog-figure"/>)}><AssetArt item={selected} className="archive-large"/></Button>
          <div className="asset-headline"><strong>{selected.name}</strong><span>{selected.kind} · {selected.size}</span><Favorite item={selected} studio={studio} patch={patch}/></div>
          <Group title="基本信息">{selected.archive?<p>来源　分类反推 · {selected.source}</p>:selected.url?<p>来源　当前会话本地导入</p>:<><p>上传日期　2026-11-26 22:14（示例）</p><p>位置　项目素材／摄影参考</p></>}</Group>
          <Group title="描述"><p>{selected.text||selected.tags.join(' · ')+' · 本地模拟展示'}</p></Group>
          <Group title="标签"><Tags items={selected.tags}/></Group>
          <Group title="关联与使用"><p>关联方案和引用记录在正式数据接入后回读。</p></Group></>:<p className="studio-empty">请先选择资产。</p>}</div>
        <footer className="studio-actions"><Button type="button" className="studio-primary grow" disabled={!selected||selected.category!=='图片素材'||tab==='回收站'}
          onClick={()=>useAsset([selected.id])}>{selected&&included.has(selected.id)?'✓ 已应用到创作':'▷ 应用到创作'}</Button></footer>
      </Pane>
    </div>
  </LocalPage>;
}
