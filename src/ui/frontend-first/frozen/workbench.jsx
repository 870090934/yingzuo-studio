import {ExecutionDraft,LocalTaskList} from './studio-task-preview';
import {ShootingSheet,ShootingSummary} from './studio-shooting-sheet';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AssetsPage,LibraryPage,ProfessionalPage,ReferencePage} from './studio-pages';
import {Art,Button,Dialog,Filter,Icon,Meter,NativeSelect,Selectable,Switch,Tabs} from './studio-ui';
import {EditorPage,PeoplePage,PreserveControls,WorksPage} from './studio-editor';
import {SeriesSpace,RecipesSpace,SettingsSpace,RolesSpace} from './studio-flow-management';
import {CategorySpace,ColorSpace,StructureSpace,PersonBuilderSpace,RetouchSpace} from './studio-flow-media';
import {SchemesSpace,PreflightSpace,ConflictsSpace,makePreflightSnapshot,positivePrompt} from './studio-flow-operations';
import {ImageView,WorkImage,openPicker} from './studio-flow-ui';
import {MediaMenu} from './studio-public';
import {createWorkflow,extraById,extraRoutes,mediaFor,selectedSeriesShots,workflowUpdate} from './studio-workflows';
import {defaultColumns,densityOptions,draftTarget,generationModels,initialStudio,mainRoutes,people,presets,referenceTools,routes,shotNames,shotThumbs,singlePromptParagraphs,titles,works as detailedWorks,workspaceRoutes} from './studio-data';

const imageFile='reference/image(20261127-210012).png';
const art={
  hero:[1356,161,258,347], character:[349,196,79,70],
  rainy:[415,314,55,67], lace:[479,313,57,66], photo:[349,314,56,67],
  white:[349,430,56,68], sketch:[419,430,54,66],
  collar:[460,559,31,33], dress:[501,559,29,33],
  eye:[460,600,34,30], lip:[498,600,33,30],
  pose1:[461,641,28,33], pose2:[499,641,27,33], pose3:[532,641,28,33],
  room1:[461,684,30,31], room2:[499,684,29,31], room3:[534,684,29,31],
  work3:[1326,575,56,54], work1:[1394,574,56,55], work2:[1460,574,55,56], work4:[1526,574,55,56],
};
const zones=['导演','参考素材','专业配置','创作编辑','作品与任务'];
const tabs=['光影','色彩','构图','氛围','质感'];
const initialSliders=[1.4,68,24,36,12];
const sliders=[
  {name:'光比',min:0.5,max:2.5,step:0.05},
  {name:'主光强度',min:0,max:100,step:1,unit:'%'},
  {name:'辅光强度',min:0,max:100,step:1,unit:'%'},
  {name:'轮廓光',min:0,max:100,step:1,unit:'%'},
  {name:'环境光',min:0,max:100,step:1,unit:'%'},
];
const suggestions=[
  {id:1,title:'加强光比',owner:'专业配置：光影（中）',body:'±2→1.4，加强冷色轮廓光',detail:'将光比调整至 1.40，保留冷色轮廓光。'},
  {id:2,title:'右侧多留空',owner:'空间构图：第 1 段',body:'人物移到画面左三分之一，让窗外灯光占右侧',detail:'为人物视线方向和窗外灯光保留右侧空间。'},
];
const works=[{id:3,crop:'work3',large:'hero',caption:'1536 × 2048'},{id:1,crop:'work1',caption:'尺寸未记录'},
  {id:2,crop:'work2',caption:'尺寸未记录'},{id:4,crop:'work4',caption:'尺寸未记录'}];
const miscGroups=[
  {title:'服装参考',count:4,icon:'camera',images:['collar','dress']},
  {title:'妆造参考',count:2,icon:'lock',images:['eye','lip']},
  {title:'姿态参考',count:5,icon:'layers',images:['pose1','pose2','pose3']},
  {title:'场景参考',count:3,icon:'scene',images:['room1','room2','room3']},
];
const assetLabels={hero:'雨夜窗边作品',character:'人物卡示意',rainy:'雨夜窗景',lace:'服饰细节',photo:'主样片',
  white:'白模',sketch:'线稿',collar:'衣领细节',dress:'服装轮廓',eye:'眼妆',lip:'唇妆',pose1:'姿态一',pose2:'姿态二',
  pose3:'姿态三',room1:'场景一',room2:'场景二',room3:'场景三'};

function Crop({name,className='',label}){
  const [x,y,w,h]=art[name];
  return <svg className={'crop '+className} viewBox={x+' '+y+' '+w+' '+h}
    preserveAspectRatio="xMidYMid meet" role="img" aria-label={label||assetLabels[name]||'作品缩略图'}>
    <image href={imageFile} width="1672" height="941"/>
  </svg>;
}

function Section({name,id,active,expand,children,className=''}){
  return <section className={'column zone-'+id+' '+className} aria-labelledby={'zone-'+id} data-zone={id}>
    <header className="column-head"><h1 id={'zone-'+id}>{name}</h1>
      <Button className="open-column" aria-label={active?(id==='director'?'收起导演':'返回五栏工作台'):'展开'+name} aria-expanded={id==='director'?!!active:undefined} onClick={()=>expand(id)} type="button">
        {active?'返回五栏':'展开'} <span aria-hidden="true">›</span></Button></header>
    {children}
  </section>;
}

function Director({show,setNotice,go}){
  const [items,setItems]=useState(suggestions);
  const [hide,setHide]=useState(false);
  const [message,setMessage]=useState('');
  const [messages,setMessages]=useState([]);
  const [extra,setExtra]=useState(false);
  function diff(item){
    show('预设差异 · '+item.title,<><p className="mock-label">模拟建议 · {item.owner}</p><p>{item.detail}</p>
      <p className="muted">此处仅用于比较建议卡与差异阅读的交互。</p><Button className="studio-control" onClick={()=>{show(null);go('conflicts');}}>进入差异审核</Button></>);
  }
  function send(event){
    event.preventDefault();
    const value=message.trim();
    if(!value)return;
    setMessages(current=>[...current,value]);
    setMessage('');
    setNotice('已添加本地演示消息。');
  }
  return <>
    <div className="scroll-pane director-scroll">
      <div className="suggestion-summary">
        <span><b>{items.length}</b> 条建议待处理</span>
        <div><Button type="button" onClick={()=>{setItems(previous=>previous.length===2?[...previous].reverse():suggestions);setHide(false);}}>换一批</Button>
          <Button type="button" onClick={()=>setHide(!hide)}>{hide?'展开':'收起'}</Button></div>
      </div>
      {!hide&&<div className="suggestions">
        {items.map(item=><article className="suggestion" key={item.id}>
          <p><strong>{item.title}</strong> <span>{item.owner}</span></p><p>{item.body}</p>
          <div><Button type="button" onClick={()=>diff(item)}>预设差异</Button>
            <Button type="button" onClick={()=>diff(item)}>详情</Button>
            <Button type="button" onClick={()=>setItems(list=>list.filter(row=>row.id!==item.id))}>忽略</Button></div>
        </article>)}
      </div>}
      <div className="conversation">
        <p className="message user">第 3 张不错，但雨夜的感觉还不够压抑，帮我看看光该怎么调。</p>
        <div className="message"><span className="speaker">导演</span>
          <p>主要在左脸部太亮。现在 <mark>光影：窗边侧光</mark> 的光比至 1.2，局部亮度压低了。建议调整到 1.4，再给发暗色层，想人物背景里拉出来。光影已确定，我只改，等你确认。</p></div>
        <p className="message user">好，构图也看一下。</p>
        <div className="message"><span className="speaker">导演</span>
          <p>已加入第 2 条建议。另外 <mark>第 3 张</mark> 的视线方向略右，右侧留空会更自然。</p></div>
        <Button type="button" className="activity" onClick={()=>show('采用记录',
          <><p className="mock-label">模拟历史</p><p>画幅 3:4 竖向 · 10:58</p></>)}>已采用「画幅 3:4 竖向」　10:58，可撤销</Button>
        {messages.map((value,index)=><div className="local-turn" key={index}>
          <p className="message user">{value}</p><p className="message"><span className="speaker">本地演示</span><br/>
            已收到此条演示消息。可打开上方的示例建议对照差异。</p></div>)}
      </div>
    </div>
    <form className="director-compose" onSubmit={send}>
      <div className="chips"><span>当前草稿</span><span>第 3 张</span>
        {extra&&<span>雨夜窗边</span>}<Button type="button" onClick={()=>setExtra(!extra)}>+ 引用</Button></div>
      <div className="compose-line"><input value={message} onChange={event=>setMessage(event.target.value)}
        aria-label="导演消息" placeholder="输入 @ 引用参数、参考或作品"/>
        <Button type="submit">发送</Button></div>
    </form>
  </>;
}

function ReferenceGroup({title,count,children,initial=true,participation=true,variant='',enabled,change}){
  const [open,setOpen]=useState(initial);
  const [checked,setChecked]=useState(true);
  return <section className={'reference-group '+variant}>
    <div className="group-head">
      <Button type="button" className="group-toggle" aria-expanded={open} onClick={()=>setOpen(!open)}>
        <span aria-hidden="true">{open?'⌄':'›'}</span>{title}{count!==undefined?'（'+count+'）':''}</Button>
      {participation&&<Switch label="参与生图" ariaLabel={title+"参与生图"} checked={enabled??checked} onChange={()=>change?change(!enabled):setChecked(!checked)}/>}
    </div>
    {open&&children}
  </section>;
}

function References({show,setNotice,studio,go,act,patch}){
  const [filter,setFilter]=useState('全部');
  const sampleIds={photo:'r0',rainy:'r1',lace:'r2'};
  const processingIds={white:'r-white',sketch:'r-line',breakdown:'r-breakdown'};
  const selected={character:studio.referenceSelection.identity,
    ...Object.fromEntries(Object.entries(sampleIds).map(([name,id])=>[name,studio.usedReferences.includes(id)])),
    ...Object.fromEntries(Object.entries(processingIds).map(([name,id])=>[name,
      name==='white'?studio.referenceSelection.white:studio.usedReferences.includes(id)]))};
  const [extras,setExtras]=useState([]);
  const [newGroup,setNewGroup]=useState(false);
  const visible=item=>filter==='全部'||filter===(item==='加工参考'?'加工':item==='其他参考'?'其他':item);
  function select(name){
    if(name==='character'||name==='white'){
      const field=name==='character'?'identity':'white';
      patch({referenceSelection:{...studio.referenceSelection,[field]:!selected[name]},
        usedReferences:studio.usedReferences.filter(id=>id!==(name==='white'?'r-white':null))});
      return;
    }
    const id=sampleIds[name]||processingIds[name];
    if(id)patch({usedReferences:selected[name]?studio.usedReferences.filter(value=>value!==id):[...studio.usedReferences,id]});
  }
  const inspect=(name,detail)=>show(detail,<><p className="mock-label">来自参考原图的展示裁片</p>
    <Crop name={name} className="dialog-media"/><p>用于样机对照。</p></>);
  const add=group=>openPicker({show,studio,act,title:'添加'+group,pick:id=>act({type:'reference-link',id,group})});
  const links=group=>studio.workflow.linkedReferences.filter(row=>(row.group||'其他参考')===group);
  function linkedRows(group){
    return links(group).map(row=>{
      const label=studio.workflow.localSources.find(item=>item.id===row.media)?.label||mediaFor(row.media)?.label||row.media;
      return <div className="imported-reference" key={row.id}>
        <Selectable small label={'查看 '+label} onClick={()=>show(label,<ImageView id={row.media} w={studio.workflow} className="flow-canvas"/>)}>
          <ImageView id={row.media} w={studio.workflow}/>
        </Selectable>
        <span>{label}</span><Switch ariaLabel={label+' 参与生图'} checked={row.include}
          onChange={()=>act({type:'reference-include',id:row.id,include:!row.include})}/>
      </div>;
    });
  }
  return <>
    <Tabs label="参考素材分类" className="panel-tabs" options={['全部','人物卡','样片','加工','其他']} active={filter} change={setFilter}/>
    <div className="scroll-pane references-scroll">
      {(studio.usedReferences.length>2||studio.usedAssets.length>0||studio.appliedPerson)&&<p className="linked-summary">
        当前采用 {studio.usedReferences.length} 组参考{studio.usedAssets.length>0?' · '+studio.usedAssets.length+' 项资产':''}
        {studio.appliedPerson?' · '+people.find(person=>person.id===studio.appliedPerson).name:''}</p>}
      {visible('人物卡')&&<ReferenceGroup title="人物卡" count={1} enabled={studio.referenceMask.identity} change={identity=>patch({referenceMask:{...studio.referenceMask,identity}})}>
        <div className="character-row">
          <input className="pick" type="checkbox" aria-label="选择林夏主卡" checked={!!selected.character} onChange={()=>select('character')}/>
          <Selectable selected={!!selected.character} label="查看林夏主卡" onClick={()=>inspect('character','林夏_主卡')}><Crop name="character"/></Selectable>
          <div><strong>林夏_主卡</strong><div className="chips character-chips">{['主原照','三视图','全身','扩展'].map(value=><span key={value}>{value}</span>)}</div></div>
          <Button type="button" className="character-more" aria-label="人物卡详情" onClick={()=>inspect('character','林夏_主卡')}>⋮</Button>
        </div>
      </ReferenceGroup>}
      {visible('样片')&&<ReferenceGroup title="样片参考" count={3+links("样片").length} variant="sample-group" enabled={studio.referenceMask.sample} change={sample=>patch({referenceMask:{...studio.referenceMask,sample}})}>
        <div className="asset-row">
          <input className="pick" aria-label="选中主样片" type="checkbox" checked={!!selected.photo} onChange={()=>select('photo')}/>
          <div className="asset-strip">{['photo','rainy','lace'].map(name=><Selectable key={name} selected={!!selected[name]}
            label={assetLabels[name]} onClick={()=>select(name)}><Crop name={name}/></Selectable>)}
            <Button type="button" className="add-photo" aria-label="添加样片" onClick={()=>add('样片')}>＋</Button></div>
        </div>{linkedRows('样片')}
      </ReferenceGroup>}
      {visible('加工参考')&&<ReferenceGroup title="加工参考" count={2+links("加工参考").length} enabled={studio.referenceMask.processed} change={processed=>patch({referenceMask:{...studio.referenceMask,processed}})}>
        <div className="asset-row processing">
          <input className="pick" aria-label="选中白模" type="checkbox" checked={!!selected.white} onChange={()=>select('white')}/>
          <div className="asset-strip">{[['white','白模','white'],['sketch','线稿','sketch'],['breakdown','拆解图','lace']].map(([name,label,cropName])=><div key={name}>
            <Selectable selected={!!selected[name]} label={label} onClick={()=>select(name)}><Crop name={cropName}/></Selectable><span>{label}</span></div>)}
            <Button type="button" className="add-photo" aria-label="添加加工参考" onClick={()=>add('加工参考')}>＋</Button></div>
        </div>{linkedRows('加工参考')}
      </ReferenceGroup>}
      {visible('其他参考')&&<ReferenceGroup title="其他参考" participation={false} variant="other-group">
        <div className="misc-groups">
          {miscGroups.map(group=><div className="misc-group" key={group.title}>
            <Button type="button" className="misc-row" aria-expanded={extras.includes(group.title)}
              onClick={()=>setExtras(values=>values.includes(group.title)?values.filter(value=>value!==group.title):[...values,group.title])}>
              <span><Icon name={group.icon}/> {group.title}（{group.count}）</span>
              <span className="mini-strip">{group.images.map(name=><Crop name={name} key={name}/>)}</span>
              <span aria-hidden="true">{extras.includes(group.title)?'⌄':'›'}</span>
            </Button>
            {extras.includes(group.title)&&<div className="misc-detail">{group.images.map(name=><Selectable key={name} label={'查看'+assetLabels[name]}
              small onClick={()=>inspect(name,assetLabels[name])}><Crop name={name}/></Selectable>)}</div>}
          </div>)}
          {linkedRows('其他参考')}
          {newGroup&&<p className="mock-added">新参考组 · 空</p>}
          <Button type="button" className="add-group" onClick={()=>{setNewGroup(true);setNotice('已添加本地演示分组。');}}>＋ 添加参考分组</Button>
        </div>
      </ReferenceGroup>}
      {visible('专业工具')&&<ReferenceGroup title="专业工具" participation={false} variant="tool-group">
        <div className="tools">
          {referenceTools.map(({id,icon,name,caption})=>
            <Button key={name} onClick={()=>go({classification:'category-reverse',color:'color-studio',composition:'structure'}[id])}>
              <Icon name={icon} size={17}/><strong>{name}</strong><span>{caption}</span></Button>)}
        </div>
      </ReferenceGroup>}
    </div>
  </>;
}

function Choice({label,checked=false}){
  return <label className="choice"><input type="checkbox" defaultChecked={checked}/><span>{label}</span></label>;
}

function Professional({show,studio,go}){
  const [tab,setTab]=useState('光影');
  const [values,setValues]=useState(initialSliders);
  const [preset,setPreset]=useState('窗边侧光 v1.4');
  const [enabled,setEnabled]=useState(true);
  const [lightTypes,setLightTypes]=useState(true);
  const [lights,setLights]=useState(true);
  const [openModules,setOpenModules]=useState(['光影']);
  const [star,setStar]=useState(false);
  const adopted=presets.find(item=>item.id===studio.appliedPreset);
  useEffect(()=>{
    if(adopted){
      setPreset(adopted.name);
      setValues(studio.adoptedValues??adopted.values);
    }
  },[adopted,studio.adoptedValues]);
  const modules=[['色彩','色彩配置','冷蓝阴影','窗光暖色'],['构图','构图设置','三分构图','视线留空'],
    ['氛围','氛围强化','雨夜','潮湿玻璃'],['质感','质感与细节','保留纹理','降低锐化']];
  function changeTab(value){
    setTab(value);
    if(value!=='光影')setOpenModules(all=>all.includes(value)?all:[...all,value]);
  }
  function changePreset(event){
    const value=event.target.value;
    setPreset(value);
    setValues(value===adopted?.name?studio.adoptedValues??adopted.values:value==='窗边侧光 v1.4'?initialSliders:[1.1,52,40,24,18]);
  }
  return <>
    <Tabs label="专业配置模块" className="panel-tabs" options={tabs} active={tab} change={changeTab}/>
    <div className="scroll-pane professional-scroll">
      {tab==='光影'&&<section className="light-module" aria-label="光影方案">
        <h2 className="module-caption"><span aria-hidden="true">⌄</span> 光影方案</h2><p className="subtle">连续滑块为样机参数，正式语义映射待接。</p>
        <div className="preset-row"><div>
          <Button type="button" aria-label="收藏光影示例" aria-pressed={star} onClick={()=>setStar(!star)}><Icon name="star"/></Button>
          <NativeSelect value={preset} onChange={changePreset} aria-label="光影预设"><option>窗边侧光 v1.4</option><option>环境柔光 · 示例</option>{adopted&&<option>{adopted.name}</option>}</NativeSelect></div>
          <Switch ariaLabel="启用示例光影控制" checked={enabled} onChange={()=>setEnabled(!enabled)}/>
        </div>
        <fieldset className="light-controls" aria-label="光影滑块 · 模拟" disabled={!enabled}>
          {sliders.map(({name,min,max,step,unit},index)=><Meter key={name} className="slider" label={name}
            value={values[index]} min={min} max={max} step={step} unit={unit}
            change={value=>setValues(all=>all.map((old,offset)=>offset===index?value:old))}/>)}
        </fieldset>
        <div className="filter-group"><Button type="button" className="group-toggle" aria-expanded={lightTypes} onClick={()=>setLightTypes(!lightTypes)}>
          <span aria-hidden="true">{lightTypes?'⌄':'›'}</span>光源类型</Button>
          {lightTypes&&<div><Choice label="自然光" checked/><Choice label="窗光" checked/><Choice label="霓虹" checked/><Choice label="灯光" checked/></div>}</div>
        <div className="filter-group"><Button type="button" className="group-toggle" aria-expanded={lights} onClick={()=>setLights(!lights)}>
          <span aria-hidden="true">{lights?'⌄':'›'}</span>光质</Button>
          {lights&&<div><Choice label="柔光" checked/><Choice label="硬光" checked/><Choice label="散射" checked/></div>}</div>
      </section>}
      <div className="modules">{modules.filter(([id])=>tab==='光影'||id===tab).map(([id,name,...choices])=>
        <div className="module" key={id}>
          <Button type="button" aria-expanded={openModules.includes(id)} onClick={()=>setOpenModules(all=>all.includes(id)?all.filter(item=>item!==id):[...all,id])}>
            <span><Icon name="layers"/>{name}</span><span aria-hidden="true">{openModules.includes(id)?'⌄':'›'}</span></Button>
          {openModules.includes(id)&&<div className="module-choices">{choices.map(item=><Choice label={item} key={item}/>)}</div>}
        </div>)}</div>
      <section className="combinations">
        <div className="group-head"><h2>方案组合（1）</h2><Button type="button" onClick={()=>go('schemes')}>展开</Button></div>
        <Button type="button" className="combo" onClick={()=>go('schemes')}>
          <Crop name="work3"/><span><strong>雨夜氛围套组</strong><span className="chips"><span>光影</span><span>色彩</span><span>氛围</span></span></span></Button>
        <Button type="button" className="new-combo" onClick={()=>go('schemes')}>＋ 新建方案</Button>
      </section>
    </div>
  </>;
}

function Editor({show,setNotice,studio,patch,go,act,preserveControls}){
  const [tab,setTab]=useState('提示词');
  const paragraphs=singlePromptParagraphs;
  const {promptAnnotations:annotated,promptIncluded:usePrompt,draftProtected:locked}=studio;
  const target=draftTarget(studio);
  const requirementKey=target+':修改要求';
  const requirements=studio.drafts[requirementKey]??'';
  function setRequirements(value){patch({drafts:{...studio.drafts,[requirementKey]:value}});}
  const draftKey=target+':正向提示词';
  const external=studio.drafts[draftKey];
  const changed=external!==undefined;
  const merged=positivePrompt(studio,target);
  function write(value){patch({drafts:{...studio.drafts,[draftKey]:value}});}
  async function copy(){
    try{
      await navigator.clipboard.writeText(merged);
      setNotice('已复制样机中的正文。');
    }catch{
      show('复制样机正文',<textarea className="copy-text" readOnly value={merged} onFocus={event=>event.target.select()}/>);
    }
  }
  return <>
    <Tabs label="创作编辑视图" className="panel-tabs" options={['提示词','修改要求','执行预览']} active={tab} change={setTab}/>
    <div className="editor-meta"><strong>雨夜窗边 <small>· 第 5 版</small></strong>
      <div><Switch label="标注来源" checked={annotated} onChange={()=>patch({promptAnnotations:!annotated})}/>
        <Switch label="参与生成" checked={usePrompt} onChange={()=>patch({promptIncluded:!usePrompt})}/></div></div>
    <div className="editor-box">
          {tab==='提示词'&&(target!=='single-photo'||changed?<textarea className="home-sync-draft" aria-label="已同步镜头正文" spellCheck="false"
        value={merged} onChange={event=>write(event.target.value)}/>:<div className={'editor-content scroll-pane '+(annotated?'annotated':'')} aria-label="分段正文">
        {paragraphs.map(({title,text},index)=><section className="paragraph" key={title}>
          <h2>【{title}】</h2><p contentEditable suppressContentEditableWarning spellCheck={false} role="textbox"
            aria-label={title+'正文'} aria-multiline="true" onBlur={event=>{
              const value=event.currentTarget.innerText;
              if(text!==value){
                const next=paragraphs.map((row,offset)=>offset===index?{...row,text:value}:row);
                write(next.map(row=>'【'+row.title+'】\n'+row.text).join('\n\n'));
              }
            }}>{text}</p></section>)}
      </div>)}
      {tab==='修改要求'&&<div className="requirements"><label htmlFor="requirements">本次修改要求</label>
        <textarea id="requirements" value={requirements} onChange={event=>setRequirements(event.target.value)}
          placeholder="输入本次创作希望调整的内容"/></div>}
      {tab==='执行预览'&&<div className="scroll-pane execution"><p className="mock-label">模拟执行预览</p>
        <p>{usePrompt?'已选本文参与生成。':'正文当前未选参与生成。'}</p><Button className="studio-control" onClick={()=>go('preflight')}>打开执行预检</Button>
        {usePrompt&&<pre>{merged}</pre>}{requirements&&<p>修改要求　{requirements}</p>}</div>}
      <footer className="editor-tools"><span>{[...merged].length} 字，{changed?'含手改':'2 段手改'}</span>
        <div><Button type="button" onClick={copy}>复制</Button>
          <Button type="button" onClick={()=>{act({type:'recipe-new',kind:'快捷配方',name:'工作台正文',instruction:merged});go('recipes');}}>存为快捷配方</Button></div></footer>
    </div>
    {preserveControls}
    <div className="editor-foot"><Button type="button" aria-pressed={locked} onClick={()=>patch({draftProtected:!locked})}>
      {locked?'换样片时手改段落保留':'换样片时手改保护已关闭（样机）'}</Button>
      <Button type="button" onClick={()=>show('原反推正文',<pre>{singlePromptParagraphs.map(row=>row.text).join('\n\n')}</pre>)}>原反推正文</Button></div>
  </>;
}

function WorkResults({show,studio,patch,go,act}){
  const [tab,setTab]=useState('作品');
  const active=studio.work;
  const setActive=work=>patch({work});
  const [filter,setFilter]=useState('全部');
  const [previewSize,setPreviewSize]=useState('fit');
  const work=works.find(item=>item.id===active)||{...detailedWorks.find(item=>item.id===active),caption:'示例作品'};
  const resultImage=(row,className='')=>typeof (row.large||row.crop)==='string'?<Crop name={row.large||row.crop} className={className}/>:<Art crop={row.large||row.crop} className={className}/>;
  function openWork(row){show('作品 · 第 '+row.id+' 张',<><p className="mock-label">原图裁片 · 模拟记录</p>
    <div className="work-dialog-preview"><WorkImage id={row.id}/></div>
    <Button className="studio-control" onClick={()=>{act({type:'retouch-open',workId:row.id});show(null);go('retouch');}}>修改这张</Button></>);}
  function tasks(){
    const rows=[{id:3,label:'优化光影与氛围',status:'已完成',summary:'1 张'},
      {id:4,label:'视线方向调整',status:'进行中',summary:'40%'}];
    return <section className="jobs">
      <div className="group-head"><h2>生成任务（{2+studio.workflow.executionDrafts.length}）</h2><NativeSelect value={filter} onChange={event=>setFilter(event.target.value)}
        aria-label="任务筛选"><option>全部</option><option>已完成</option><option>进行中</option></NativeSelect></div>
      <div className="job-list">{rows.filter(row=>filter==='全部'||row.status===filter).map(row=>
        <Button type="button" className={'job '+(row.id===4?'running':'')} key={row.id}
          onClick={()=>show('第 '+row.id+' 张 · '+row.label,<p>模拟任务 · {row.status} · {row.summary}</p>)}>
          <span className="job-line"><span className="job-marker">✓</span><span className="job-name">第 {row.id} 张 · {row.label}</span>
            <span className={'job-status state-'+row.id}>{row.status}</span><span>{row.summary} ›</span></span>
          {row.id===4&&<span className="progress" role="progressbar" aria-label="示例任务进度" aria-valuenow={40}
            aria-valuemin={0} aria-valuemax={100}><span/></span>}</Button>)}</div>
      {tab!=='任务'&&<Button type="button" className="all-jobs" onClick={()=>setTab('任务')}>查看全部任务</Button>}
    </section>;
  }
  return <>
    <Tabs label="作品与任务视图" className="panel-tabs" options={['作品','任务','批量','对比']} active={tab} change={setTab}/>
    <div className="scroll-pane works-scroll">
      {tab==='作品'&&<>
        <div className="preview-tools">
          <Button className="studio-control" aria-pressed={previewSize==='fit'} onClick={()=>setPreviewSize('fit')}>适应窗口</Button>
          <Button className="studio-control" aria-pressed={previewSize==='actual'} onClick={()=>setPreviewSize('actual')}>实际尺寸</Button>
          <Button className="studio-control" aria-label="放大作品" onClick={()=>openWork(work)}><Icon name="expand" size={16}/></Button>
        </div>
        <div className="work-preview-frame" data-size={previewSize}>
          <Button type="button" className="preview-open" aria-label={'查看第 '+work.id+' 张作品'} onClick={()=>openWork(work)}><WorkImage id={work.id}/></Button>
        </div>
        <div className="work-caption"><strong>第 {work.id} 张</strong><span>{work.caption}</span><span>Seedream 5.5</span></div>
        <div className="chips work-tags">{['雨夜','窗边','侧光','氛围','写真'].map(item=><span key={item}>{item}</span>)}</div>
        <div className="work-strip">{works.map(row=><Selectable key={row.id} selected={row.id===active} label={'选择第 '+row.id+' 张作品'}
          onClick={()=>setActive(row.id)}><Crop name={row.crop}/></Selectable>)}
          <Button type="button" className="add-photo" aria-label="作品集合" onClick={()=>show('作品集合',<p>可切换已展示的四张示例作品。</p>)}>＋</Button></div>
        {tasks()}
      </>}
      {tab==='任务'&&<>{tasks()}<LocalTaskList work={studio.workflow} act={act}/></>}
      {(tab==='批量'||tab==='对比')&&<div className="work-alternatives"><p className="mock-label">模拟{tab}视图</p>
        <div>{works.slice(0,tab==='对比'?2:4).map(row=><Selectable key={row.id} label={'查看第 '+row.id+' 张作品'}
          onClick={()=>openWork(row)}><Crop name={row.large||row.crop}/></Selectable>)}</div></div>}
    </div>
  </>;
}

function SearchResults({choose}){
  const [query,setQuery]=useState('');
  const entries=[['雨夜窗边','workbench'],['雨夜氛围套组','library'],['林夏_主卡','people'],['第 3 张 · 优化光影与氛围','works'],...extraRoutes.map(([id,title])=>[title,id])];
  const results=entries.filter(([label])=>label.toLowerCase().includes(query.trim().toLowerCase()));
  return <><input className="search-input" data-initial-focus aria-label="搜索样机内容" value={query} onChange={event=>setQuery(event.target.value)}
    placeholder="搜索方案、作品、人物、工具"/>
    {results.length?<ul className="search-results">{results.map(([label,id])=><li key={id}>
      <Button type="button" onClick={()=>choose(id)}>{label}</Button></li>)}</ul>:<p>没有匹配的本地示例。</p>}</>;
}

const pageComponents={references:ReferencePage,professional:ProfessionalPage,editor:EditorPage,works:WorksPage,
  library:LibraryPage,people:PeoplePage,assets:AssetsPage,series:SeriesSpace,recipes:RecipesSpace,settings:SettingsSpace,
  'category-reverse':CategorySpace,'color-studio':ColorSpace,structure:StructureSpace,'person-builder':PersonBuilderSpace,
  roles:RolesSpace,schemes:SchemesSpace,preflight:PreflightSpace,conflicts:ConflictsSpace,retouch:RetouchSpace};
const workbenchExtras=extraRoutes.filter(([, ,root])=>root==='workbench');
const independentExtras=extraRoutes.filter(([, ,root])=>root!=='workbench');
const allPageTitles={...titles,...Object.fromEntries(extraRoutes.map(([id,title])=>[id,title]))};
const visualKey='yingzuo-mockup-visual-v2';
function readVisual(){
  try{return JSON.parse(localStorage.getItem(visualKey))||{};}catch{return {};}
}
function writeVisual(value){
  try{localStorage.setItem(visualKey,JSON.stringify(value));}catch{/* file browsers may disable storage */}
}
function storedWidths(){
  const value=readVisual().columns;
  return Array.isArray(value)&&value.length===5&&value.every((item,i)=>Number.isFinite(item)&&item>=minimumColumns[i])
    &&Math.abs(value.reduce((sum,item)=>sum+item,0)-100)<2?value:defaultColumns;
}
function initialModel(){
  const w=createWorkflow(),saved=readVisual();
  if(['dark','light'].includes(saved.theme))w.preferences.theme=saved.theme;
  if(saved.rememberWidths===false)w.preferences.rememberWidths=false;
  if(Object.hasOwn(densityOptions,saved.density))w.preferences.density=saved.density;
  if(['系列','单张'].includes(saved.shotMode))w.preferences.shotMode=saved.shotMode;
  return {...initialStudio,workflow:w};
}
const zoneIds=['director','references','professional','editor','works'];
const validRoutes=new Set(Object.keys(allPageTitles));
const readRoute=()=>{
  const [id]=location.hash.slice(1).split('?');
  return validRoutes.has(id)?id:!id&&readVisual().shotMode==='系列'?'series':'workbench';
};
function readMode(){
  const [id,query]=location.hash.slice(1).split('?');
  return id==='series'||(!id&&readVisual().shotMode==='系列')||new URLSearchParams(query).get('mode')==='series'?'系列':'单张';
}
function readPreflightKind(){
  const [id,query]=location.hash.slice(1).split('?');
  const scope=new URLSearchParams(query).get('scope');
  return id==='preflight'&&['retouch','series'].includes(scope)?scope:'current';
}
const minimumColumns=[11,12,11,14,12];
function ColumnResizer({index,columns,change,container}){
  const drag=useRef(null);
  const boundary=columns.slice(0,index+1).reduce((sum,value)=>sum+value,0);
  function move(start,delta){
    const total=start[index]+start[index+1];
    const left=Math.max(minimumColumns[index],Math.min(total-minimumColumns[index+1],start[index]+delta));
    change(start.map((value,position)=>position===index?left:position===index+1?total-left:value));
  }
  return <div role="separator" tabIndex={0} aria-label={'调整'+zones[index]+'与'+zones[index+1]+'栏宽'}
    aria-orientation="vertical" aria-valuemin={Math.round(boundary-columns[index]+minimumColumns[index])}
    aria-valuemax={Math.round(boundary+columns[index+1]-minimumColumns[index+1])} aria-valuenow={Math.round(boundary)}
    className="column-resizer" style={{left:boundary+'%'}}
    onPointerDown={event=>{
      if(event.button!==0)return;
      drag.current={x:event.clientX,columns,width:container.current.clientWidth};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event=>{const start=drag.current;if(start)move(start.columns,(event.clientX-start.x)*100/start.width);}}
    onLostPointerCapture={()=>{drag.current=null;}}
    onKeyDown={event=>{
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
        event.preventDefault();move(columns,event.key==='ArrowLeft'?-1:1);
      }else if(event.key==='Home'){
        event.preventDefault();change(defaultColumns);
      }
    }}/>;
}
function TopBar({navRoute,go,search,show,count}){
  return <header className="top">
      <Button type="button" className="brand" aria-label="映作工作台" onClick={()=>go('workbench')}><Icon name="brand" size={16}/>映作</Button>
      <nav aria-label="主导航" className="top-nav">{mainRoutes.map(([id,item])=><Button type="button" key={id}
        aria-current={id===navRoute?'page':undefined} onClick={()=>go(id)}>{item}</Button>)}</nav>
      <div className="top-end">
        <Button type="button" className="top-search" aria-label="搜索方案、作品、人物" onClick={search}><Icon name="search" size={12}/><span>搜索方案、作品、人物</span><kbd>Ctrl K</kbd></Button>
        <Button type="button" className="task-link" aria-label={'任务 '+count} onClick={()=>go('works')}><span aria-hidden="true"/><b>任务 {count}</b></Button>
        <Button type="button" onClick={()=>show('通知',<p>当前没有新的示例通知。</p>)}>通知</Button>
        <Button type="button" onClick={()=>go('settings')} aria-current={navRoute==='settings'?'page':undefined}>设置</Button>
      </div>
    </header>;
}
function DockOptions({studio,patch,act,close}){
  const [state,change]=useState({model:studio.model,resolution:studio.resolution,ratio:studio.ratio,count:studio.count,recipe:studio.workflow.activeRecipe});
  const models=generationModels.map(row=>row.label);
  const recipe=studio.workflow.recipes.find(row=>row.id===state.recipe);
  const supported=generationModels.find(row=>row.label===state.model)||generationModels[0];
  const update=part=>change(current=>({...current,...part}));
  return <div className="dock-options">
    <label>快捷配方<NativeSelect className="studio-control" value={state.recipe} onChange={event=>update({recipe:event.target.value})}>
      {studio.workflow.recipes.map(row=><option key={row.id} value={row.id}>{row.name} · v{row.rev}</option>)}</NativeSelect></label>
    <label>本次模型<Filter label="本次模型" options={models} value={state.model} change={model=>{
      const entry=generationModels.find(row=>row.label===model);
      update({model,resolution:entry.resolutions.includes(state.resolution)?state.resolution:entry.resolutions[0]});
    }}/></label>
    <label>本次画幅<Filter label="本次画幅" options={['1:1','3:4','4:3','9:16','16:9','auto']} value={state.ratio} change={ratio=>update({ratio})}/></label>
    <label>本次分辨率<Filter label="本次分辨率" options={supported.resolutions} value={state.resolution} change={resolution=>update({resolution})}/></label>
    <label>{studio.creationMode==='系列'?'单张草稿数量（系列数量见系列配置）':'本次候选数'}<Filter label="本次候选数" options={['1','2','3','4']} value={String(state.count)}
      change={count=>update({count:Number(count)})}/></label>
    <p className="subtle">配置仅用于离线预检，接口能力与费用待核验。</p>
    <Button className="studio-primary" onClick={()=>{
      patch({model:state.model,resolution:state.resolution,ratio:state.ratio,count:state.count});
      if(recipe)act({type:'recipe-use',id:recipe.id});
      close();
    }}>应用本次设置</Button>
  </div>;
}
function ExecutionBar({studio,plan,detail,toggleDetail,dockTrigger,action,patch,act,show,openPreflight}){
  return <footer className="dock">
      <div className="dock-summary">
        <Button ref={dockTrigger} className="shooting-trigger" aria-expanded={detail} aria-controls="shooting-sheet"
          aria-label={'拍摄单 · '+(detail?'收起':'查看详情')} onClick={toggleDetail}>
          <strong>拍摄单</strong><span aria-hidden="true">{detail?'⌄':'⌃'}</span>
        </Button>
        <ShootingSummary plan={plan}/>
      </div>
      {detail&&<ShootingSheet {...{studio,plan,patch,act,openPreflight}}
        openSettings={()=>show('模型与快速配方',<DockOptions {...{studio,patch,act}} close={()=>show(null)}/>)}/>}
      <div className="run-actions">
        {[['确认输出','仅预览输出'],['一键生成','批量任务'],['生成','用已选配置']].map(([title,sub])=>
          <Button type="button" className={title==='生成'?'run-primary':''} key={title} onClick={()=>action(title)}>
            <strong>{title}</strong><span>{sub}</span></Button>)}
      </div>
    </footer>;
}
function WorkspaceNavigation({route,go}){
  const owner=extraById[route]?.back||route;
  return <nav className="surface-nav" aria-label="工作台展开视图">
    <Button className="back-workbench" onClick={()=>go('workbench',false)}>‹ 五栏工作台</Button>
    {workspaceRoutes.map(([id,title])=><Button key={id} aria-current={id===owner?'page':undefined} onClick={()=>go(id)}>{title}</Button>)}
  </nav>;
}
function useCompactWorkbench(){
  const [compact,setCompact]=useState(()=>matchMedia('(max-width:1170px)').matches);
  useEffect(()=>{
    const media=matchMedia('(max-width:1170px)');
    const change=()=>setCompact(media.matches);
    media.addEventListener('change',change);
    return ()=>media.removeEventListener('change',change);
  },[]);
  return compact;
}
function SeriesTrack({studio,patch}){
  const selected=selectedSeriesShots(studio.workflow,studio.shot,studio.shotSet);
  return <section className="series-track" id="series-track" aria-label="横向分镜轨道">
    <div className="track-label"><strong>分镜轨道</strong><span>{studio.workflow.photos.length} 镜 · 当前执行 {selected.length} 镜</span></div>
    <div className="track-items">
      <Button className="track-global" aria-pressed={studio.shotScope==='whole'} onClick={()=>patch({shotScope:'whole'})}>整套照片</Button>
      {studio.workflow.photos.map(({id,name,art},index)=><Button className="track-shot" aria-label={'分镜 '+String(index+1).padStart(2,'0')+' '+name}
        key={id} aria-pressed={studio.shotScope==='single'&&studio.shot===id} onClick={()=>patch({shotScope:'single',shot:id})}>
        <ImageView id={art} w={studio.workflow}/><i>{String(index+1).padStart(2,'0')}</i><span>{name}</span>
      </Button>)}
    </div>
  </section>;
}

function App(){
  const compact=useCompactWorkbench();
  const [modal,setModal]=useState(null);
  const [notice,setNotice]=useState('');
  const [menu,setMenu]=useState(null);
  const [route,setRoute]=useState(readRoute);
  const [expandedDirector,setExpandedDirector]=useState(false);
  const [narrow,setNarrow]=useState('references');
  const [track,setTrack]=useState(true);
  const [directorRevealed,setDirectorRevealed]=useState(false);
  const [detail,setDetail]=useState(false);
  const [columns,setColumns]=useState(storedWidths);
  const [studio,setStudio]=useState(()=>({...initialModel(),creationMode:readMode()}));
  const mode=studio.creationMode;
  const [preflightKind,setPreflightKind]=useState(readPreflightKind);
  const workbench=useRef(null);
  const dockTrigger=useRef(null);
  const routeOrigin=useRef(null);
  const extra=extraById[route];
  const inWorkbench=route==='workbench'||workspaceRoutes.some(([id])=>id===route)||extra?.root==='workbench';
  const seriesHome=route==='series';
  const isDetail=inWorkbench&&route!=='workbench'&&!seriesHome;
  const navRoute=inWorkbench?'workbench':extra?.root||route;
  const showTrack=inWorkbench&&mode==='系列'&&track&&!expandedDirector;
  const scope=route==='retouch'||(route==='preflight'&&preflightKind==='retouch')?'retouch':mode==='系列'?'series':'current';
  const plan=makePreflightSnapshot(studio,scope);
  function patch(update){setStudio(state=>({...state,...update}));}
  function syncMode(next){
    setStudio(state=>{
      if(state.creationMode===next)return state;
      const keys=['model','resolution','ratio','quality','count','promptIncluded','promptAnnotations','draftProtected'];
      const saved=Object.fromEntries(keys.map(key=>[key,state[key]]));
      return {...state,...(state.modeSettings?.[next]||saved),creationMode:next,modeSettings:{...state.modeSettings,[state.creationMode]:saved}};
    });
  }
  function show(title,content){setModal(title?{title,content}:null);}
  function act(action){
    setStudio(state=>{
      if(action.type!=='proposal-apply'){
        const workflow=workflowUpdate(state.workflow,action);
        if(action.type==='series-delete'&&workflow.last?.ok){
          const shot=state.shot===action.id?workflow.photos[0].id:state.shot;
          return {...state,workflow,shot,shotSet:state.shotSet.filter(id=>id!==action.id)};
        }
        return {...state,workflow};
      }
      const p=state.workflow.reverseProposal;
      const target=draftTarget(state);
      const key=target+':正向提示词';
      const actual=state.drafts[key]??action.initialText;
      if(state.workflow.shotSettings[target]?.locked||!p||p.receipt!==action.receipt||target!==p.target||actual!==action.expected){
        return {...state,workflow:{...state.workflow,last:{ok:false,message:'正文、来源或范围已变更或锁定，请重新核对。'}}};
      }
      return {...state,drafts:{...state.drafts,[key]:action.append?[actual,p.text].filter(Boolean).join('\n\n'):p.text},
        workflow:workflowUpdate(state.workflow,{type:'proposal-clear'})};
    });
  }
  function contextMedia(event){
    const target=event.target.closest('[data-menu-media]');
    if(!target)return;
    event.preventDefault();
    setMenu({id:target.dataset.menuMedia,title:target.dataset.menuTitle,x:event.clientX,y:event.clientY});
  }
  useEffect(()=>{
    const {theme,rememberWidths,density,shotMode}=studio.workflow.preferences;
    document.documentElement.dataset.theme=theme;
    document.documentElement.dataset.density=densityOptions[density]||'standard';
    writeVisual({theme,density,rememberWidths,shotMode,columns:rememberWidths?columns:null});
  },[columns,studio.workflow.preferences]);
  function go(id,focus=true,preflightScope=route,nextMode=mode){
    if(id==='series')nextMode='系列';
    if(id==='workbench'&&nextMode==='系列')id='series';
    const params=new URLSearchParams();
    if(nextMode==='系列'&&id!=='series')params.set('mode','series');
    if(id==='preflight'&&(preflightScope==='retouch'||nextMode==='系列'||preflightScope==='series'))
      params.set('scope',preflightScope==='retouch'?'retouch':'series');
    const hash=id+(params.size?'?'+params:'');
    if(location.hash.slice(1)===hash)return;
    if(focus&&(route==='workbench'||route==='series'))routeOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    setMenu(null);
    location.hash=hash;
    setPreflightKind(readPreflightKind());
    syncMode(nextMode);
    setRoute(id);
    setExpandedDirector(false);
  }
  function changeMode(value){
    go(value==='系列'?'series':'workbench',false,undefined,value);
  }

  function search(){show('搜索工作台',<SearchResults choose={id=>{show(null);go(id);}}/>);}
  function openTools(){show('工作台与管理工具',<div className="flow-tool-list">{extraRoutes.map(([id,title])=>
    <Button key={id} className="studio-control" onClick={()=>{show(null);go(id);}}>{title}</Button>)}</div>);}
  function expand(id){
    if(id==='director'){
      if(matchMedia('(max-width:780px)').matches)setDirectorRevealed(previous=>!previous);
      else setExpandedDirector(previous=>!previous);
    }else go(id);
  }
  useEffect(()=>{
    const onHash=()=>{
      const id=readRoute();
      setRoute(id);
      setPreflightKind(readPreflightKind());
      syncMode(readMode());
      setExpandedDirector(false);
    };
    window.addEventListener('hashchange',onHash);
    return ()=>window.removeEventListener('hashchange',onHash);
  },[]);
  useLayoutEffect(()=>{
    document.title='映作 · '+allPageTitles[route]+' · 模拟样机';
    const opener=routeOrigin.current;
    if((route==='workbench'||route==='series')&&opener?.isConnected&&opener.closest('.workbench'))opener.focus();
  },[route]);
  useEffect(()=>{
    function onKey(event){
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!modal){
        event.preventDefault();search();
      }
      if(event.key==='Escape'&&!modal){
        if(detail&&inWorkbench){
          setDetail(false);
          dockTrigger.current?.focus();
        }else if(expandedDirector)setExpandedDirector(false);
        else if(isDetail)go('workbench',false);
        else if(directorRevealed)setDirectorRevealed(false);
      }
    }
    document.addEventListener('keydown',onKey);
    return ()=>document.removeEventListener('keydown',onKey);
  },[route,expandedDirector,directorRevealed,modal,detail,inWorkbench]);
  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>setNotice(''),3500);
    return ()=>clearTimeout(timer);
  },[notice]);
  function action(title){
    const editing=scope==='retouch';
    const source=plan.visualRows?.find(row=>row.group==='样片')?.name;
    show(title,<ExecutionDraft title={title} mode={editing?'局部修改':mode} plan={plan} source={source} act={act} close={()=>show(null)}
      preview={()=>{show(null);go('preflight',true,scope);}}/>);
  }
  const preserveSources=new Set((plan.visualRows??[]).map(row=>row.group));
  const preserveControls=<PreserveControls values={studio.explicitPreserve} sources={preserveSources}
    onChange={explicitPreserve=>patch({explicitPreserve})}/>;
  const shared={studio,patch,show,act,notify:setNotice,go,kind:scope,preserveControls};
  return <div className={'app '+(!inWorkbench?'independent':'')}
    onContextMenu={contextMedia} data-mockup="true" data-page={route} data-detail={isDetail||undefined}>
    <TopBar navRoute={navRoute} go={go} search={search} show={show} count={2+studio.workflow.executionDrafts.length}/>
    {inWorkbench&&<section className="subbar" aria-label="当前创作">
      <Tabs label="创作模式" options={['单张','系列']} active={mode} change={changeMode} className="mode-tabs" />
      <strong>雨夜窗边</strong><span className="saved">{studio.workflow.mixVersions.length?'已有本地方案版本':'本地会话'}</span><span className="mock-tag" title="界面样机 · 页面数据和操作均为模拟">模拟样机</span>
      <div className="sub-actions"><Button type="button" onClick={()=>show('当前草稿',<p>雨夜窗边 · 第 5 版 · 模拟草稿</p>)}>草稿</Button>
        <Button type="button" onClick={()=>go('schemes')}>保存方案</Button>
        <Button type="button" onClick={()=>go('schemes')}>历史</Button>
        <NativeSelect className="density-select studio-control" aria-label="界面密度" value={studio.workflow.preferences.density}
          onChange={event=>act({type:'preferences',patch:{density:event.target.value}})}>
          {Object.keys(densityOptions).map(value=><option key={value}>{value}</option>)}
        </NativeSelect>
                {mode==='系列'&&<Button className="track-toggle" aria-expanded={showTrack} aria-controls="series-track" onClick={()=>setTrack(previous=>!previous)}>分镜</Button>}
        <Button className="tools-toggle" onClick={openTools}>工具</Button>
        {columns.some((width,index)=>Math.abs(width-defaultColumns[index])>.01)&&<Button type="button" className="reset-columns" onClick={()=>setColumns(defaultColumns)}>恢复栏宽</Button>}</div>
    </section>}
    {inWorkbench&&compact&&<div className="narrow-tabs">{isDetail?
      <WorkspaceNavigation route={route} go={go}/>:<Tabs label="工作台区域" options={zones.slice(1)} active={zones[zoneIds.indexOf(narrow)]}
        change={value=>{setExpandedDirector(false);setNarrow(zoneIds[zones.indexOf(value)]);}}/>}</div>}
    <main hidden={!inWorkbench} ref={workbench} className={'workbench '+(isDetail?'focused-workbench':'')}
      data-expanded={expandedDirector?'director':undefined} data-compact-director-open={directorRevealed||undefined}
      style={{'--director':columns[0]+'%','--workbench-columns':columns.map(value=>'minmax(0,'+value+'fr)').join(' ')}}
      data-narrow={seriesHome?'editor':narrow} data-series-track={showTrack||undefined} aria-label="创作工作台">
      {showTrack&&<SeriesTrack studio={studio} patch={patch}/>}
      <Section name="导演" id="director" active={expandedDirector||directorRevealed} expand={expand}><Director show={show} setNotice={setNotice} go={go}/></Section>
      <Section name="参考素材" id="references" expand={expand}><References show={show} setNotice={setNotice} studio={studio} go={go} act={act} patch={patch}/></Section>
      <Section name="专业配置" id="professional" expand={expand}><Professional show={show} studio={studio} go={go}/></Section>
      <Section name="创作编辑" id="editor" expand={expand}>
        <div className="home-editor-shell home-editor-scroll" hidden={seriesHome}><Editor show={show} setNotice={setNotice} studio={studio} patch={patch} go={go} act={act} preserveControls={preserveControls}/></div>
        <div className="home-editor-shell" hidden={!seriesHome}><SeriesSpace {...shared}/>{preserveControls}</div>
      </Section>
      <Section name="作品与任务" id="works" expand={expand}><WorkResults show={show} studio={studio} patch={patch} go={go} act={act}/></Section>
      <div className="focused-surface" hidden={!isDetail}>
        {!compact&&<WorkspaceNavigation route={route} go={go}/>}
                {[...workspaceRoutes,...workbenchExtras.filter(([id])=>id!=='series')].map(([id])=><div key={id} className={'surface-page surface-'+id} hidden={route!==id}>
          {extraById[id]?<ExtraPage id={id} shared={shared}/>:createStudioPage(pageComponents[id],shared)}</div>)}
      </div>
      {!isDetail&&!expandedDirector&&columns.slice(0,-1).map((_,index)=><ColumnResizer key={index} index={index} columns={columns}
        change={setColumns} container={workbench}/>)}
    </main>
    <main hidden={inWorkbench} className="independent-main" aria-label={allPageTitles[route]}>
      {[...mainRoutes.slice(1),...independentExtras].map(([id])=><div className="independent-surface" hidden={route!==id} key={id}>
        {extraById[id]?<ExtraPage id={id} shared={shared}/>:createStudioPage(pageComponents[id],shared)}</div>)}
    </main>
    {inWorkbench&&<ExecutionBar {...{studio,plan,detail,dockTrigger,action,patch,act,show}}
      toggleDetail={()=>setDetail(!detail)} openPreflight={()=>{
        go('preflight',false,scope);
        setDetail(false);
        dockTrigger.current?.focus();
      }}/>}
    {menu&&<MediaMenu entry={menu} close={()=>setMenu(null)} {...{studio,patch,go,show}}/>}
    {notice&&<div className="toast" role="status">{notice}</div>}
    {modal&&<Dialog modal={modal} close={()=>setModal(null)}/>}
  </div>;
}
function createStudioPage(Page,props){return <Page {...props}/>;}
function ExtraPage({id,shared}){
  const {title,back}=extraById[id];
  return <div className="extra-page">
    <header className="extra-title"><h1 tabIndex={-1}>{title}</h1><span className="mock-tag">模拟样机</span>
      <div className="local-actions">
        <Button className="studio-control" onClick={()=>shared.go(back)}>返回 {allPageTitles[back]}</Button>
      </div>
    </header>
    {createStudioPage(pageComponents[id],shared)}
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
