import {WorkImage} from './studio-flow-ui';
import {LocalTaskList} from './studio-task-preview';
import {initialPositivePrompt,positivePrompt} from './studio-flow-operations';
import {useState} from 'react';
import {Art,Button,ChoiceList,Filter,Group,Icon,Meter,Pane,Search,Switch,Tabs,Tags,toggleId} from './studio-ui';
import {archivedDrafts,chapters,draftTarget,find,generationModels,linkItems,people,personBody,personThumbs,personViews,preserveGroups,presets,retainItems,shotNames,shotPortrait,shotThumbs,works} from './studio-data';

export function PreserveControls({values,sources,onChange}){
  return <fieldset className="preserve-options">
    <legend>明确保留</legend>
    {preserveGroups.map(({source,options})=>{
      const available=sources.has(source);
      return <div className="preserve-row" key={source}>
        <span className="preserve-source">{source==='样片'?'样片参考':source}{!available&&' · 未参与'}</span>
        <div className="preserve-choices">
          {options.map(label=><label className="flow-check" key={label}>
            <input type="checkbox" checked={values.includes(label)} disabled={!available}
              onChange={()=>onChange(toggleId(values,label))}/>{label}
          </label>)}
        </div>
      </div>;
    })}
  </fieldset>;
}

export function EditorPage({studio,patch,show,notify,go,act,preserveControls}){
  const [chapter,setChapter]=useState('chapter2'),[editorTab,setEditorTab]=useState('提示词正文'),[promptType,setPromptType]=useState('正向提示词');
  const [previewTab,setPreviewTab]=useState('生成预览'),[versions,setVersions]=useState('v3');
  const [locked,setLocked]=useState({chapter1:true,chapter2:true,chapter3:true,chapter4:true});
  const [reversed,setReversed]=useState(false),[selectedImage,setSelectedImage]=useState(0),[temporaryChapters,setTemporaryChapters]=useState([]);
  const {promptAnnotations:source,promptIncluded:included}=studio;
  const target=draftTarget(studio);
  const scopeLocked=!!studio.workflow.shotSettings[target]?.locked;
  const selectedLabel=target==='single-photo'?'单张照片':target==='series'?'整套照片 · 系列说明':studio.workflow.photos.find(row=>row.id===studio.shot)?.name||'当前镜头';
  const model=generationModels.find(item=>item.label===studio.model);
  const key=target+':'+promptType;
  const currentPrompt=positivePrompt(studio,target);
  const text=promptType==='正向提示词'?currentPrompt:(studio.drafts[key]??'');
  const note=studio.drafts[target+':修改要求']??'';
  function chooseModel(label){
    const next=generationModels.find(item=>item.label===label);
    patch({model:label,resolution:next.resolutions.includes(studio.resolution)?studio.resolution:'2K'});
  }
  const chapterRows=[...chapters,...temporaryChapters];
  function write(draftKey,value){if(!scopeLocked)patch({drafts:{...studio.drafts,[draftKey]:value}});}
  function addChapter(){
    const id='local'+temporaryChapters.length;
    setTemporaryChapters(list=>[...list,{id,name:'新段落 '+(list.length+1),count:1,status:'本地草稿'}]);
    setChapter(id);
  }
  return <div className="surface-grid editing-layout">
    <Pane title="段落导航与锁定" className="sidebar-pane">
      <div className="studio-toolbar">
        <Button className="studio-control" type="button" onClick={addChapter}>＋ 新增段落</Button>
        <Button className="studio-control" type="button" aria-pressed={reversed} onClick={()=>setReversed(!reversed)}>⇅ 排序</Button>
        <Button className="studio-control" type="button" onClick={()=>notify('已选 '+studio.shotSet.length+' 个模拟镜头')}>批量操作</Button>
      </div>
      <div className="studio-scroll chapter-scroll">{chapterRows.map((row,index)=>{
        const shots=row.id==='chapter2'?studio.workflow.photos:[];
        const chapterShots=reversed?[...shots].reverse():shots;
        return <article key={row.id} className={'chapter '+(chapter===row.id?'active':'')}>
          <div className="chapter-heading"><Button type="button" aria-expanded={chapter===row.id} onClick={()=>setChapter(chapter===row.id?'':row.id)}>
            <strong>{chapter===row.id?'⌄':'›'} {String(index+1).padStart(2,'0')} {row.name}</strong><small>{row.count} 张　{row.status}</small></Button>
            <Button type="button" aria-label={(locked[row.id]?'解锁 ':'锁定 ')+row.name} aria-pressed={!!locked[row.id]}
              onClick={()=>setLocked({...locked,[row.id]:!locked[row.id]})}>{locked[row.id]?'▣':'▢'}</Button>
          </div>
          {chapter===row.id&&studio.creationMode==='系列'&&<div className="shot-list">{chapterShots.map((item,position)=>{
            const {id,name}=item;
            const label='镜头 '+String(position+1).padStart(2,'0')+' · '+name;
            return <div key={id} className={id===studio.shot&&studio.shotScope==='single'?'current':''}>
              <Button type="button" aria-pressed={id===studio.shot&&studio.shotScope==='single'} onClick={()=>patch({shot:id,shotScope:'single'})}><Art crop={shotThumbs[position%4]}/>{label}</Button>
              <input type="checkbox" aria-label={'参与生成 '+label} checked={studio.shotSet.includes(id)}
                onChange={()=>patch({shotSet:toggleId(studio.shotSet,id)})}/>
            </div>;
          })}</div>}
        </article>;
      })}</div>
    </Pane>
    <Pane title="提示词正文" className="results-pane draft-pane">
      <Tabs className="row-tabs" label="创作编辑子区" options={['提示词正文','修改要求','执行预览']} active={editorTab} change={setEditorTab}/>
      <div className="draft-meta"><strong>{selectedLabel}{studio.derivedWork?' · 来自作品 '+studio.derivedWork:''}</strong>
        <div><Filter label="提示词版本" value={versions} options={['v3','v2','v1']} change={setVersions}/>
          <Switch label="标注来源" checked={source} onChange={()=>patch({promptAnnotations:!source})}/><Switch label="参与生成" checked={included} onChange={()=>patch({promptIncluded:!included})}/></div></div>
      {editorTab==='提示词正文'&&<Tabs className="row-tabs" label="提示词结构" options={['正向提示词','负向提示词','风格限定','结构化','变量','模板']}
        active={promptType} change={setPromptType}/>}
      {studio.workflow.reverseProposal?.target===target&&<div className="flow-strip">
        <span>有一条本地反推正文候选，手改原文已保留。</span>
        <Button className="studio-control" disabled={scopeLocked} onClick={()=>{
          const proposal=studio.workflow.reverseProposal,expected=currentPrompt;
          show('核对反推候选与手改正文',<><p>来源 {proposal.source} · {proposal.receipt}</p>
            <div className="draft-difference"><div><h2>当前原文</h2><pre>{expected}</pre></div><div><h2>候选正文</h2><pre>{proposal.text}</pre></div></div>
            <div className="local-actions">{[[true,'追加并保留手改'],[false,'明确替换正文']].map(([append,label])=>
              <Button key={label} className={append?'studio-primary':'studio-control'} onClick={()=>{act({type:'proposal-apply',append,expected,
                initialText:initialPositivePrompt(studio,target),receipt:proposal.receipt});show(null);}}>{label}</Button>)}</div></>);
        }}>核对候选正文</Button>
      </div>}
      <div className="draft-work">
        {editorTab==='提示词正文'?<div className={'draft-code '+(source?'source-marked':'')}>
          <div aria-hidden="true" className="line-rail">{Array.from({length:32},(_,i)=><span key={i}>{i+1}</span>)}</div>
          <textarea aria-label="当前镜头正文" spellCheck="false" value={versions==='v3'?text:archivedDrafts[versions]} readOnly={versions!=='v3'||scopeLocked}
            onChange={event=>write(key,event.target.value)}/></div>:editorTab==='修改要求'?
          <textarea className="draft-note" aria-label="镜头修改要求" readOnly={scopeLocked} value={note} onChange={event=>write(target+':修改要求',event.target.value)}/>:
          <div className="studio-scroll execution-read"><p className="preview-marker">模拟执行预览 · {versions}</p><pre>{included?(versions==='v3'?text:archivedDrafts[versions]):'当前镜头的提示词未参与生成。'}</pre>
            {note&&<p>{note}</p>}</div>}
      </div>
      <footer className="studio-list-foot"><span>{[...text].length} 字，{text.split('\n').length} 行</span><div className="local-actions">
        <Button type="button" onClick={()=>show('复制模拟正文',<textarea className="copy-text" readOnly value={text} onFocus={e=>e.currentTarget.select()}/>)}>复制</Button>
        <Button type="button" onClick={()=>{act({type:'recipe-new',kind:'快捷配方',name:'创作编辑正文',instruction:text});go('recipes');}}>存为快照配方</Button>
        <Button type="button" disabled={scopeLocked} onClick={()=>write(key,text.split('\n').map(line=>line.trimEnd()).join('\n'))}>格式化</Button></div></footer>
      {preserveControls}
    </Pane>
    <Pane title="执行预览与差异" className="inspector-pane execution-pane">
      <Tabs className="row-tabs" label="执行详情" options={['生成预览','历史版本','差异对比','参数面板']} active={previewTab} change={setPreviewTab}/>
      <div className="studio-scroll inspector-content">
        {previewTab==='生成预览'&&<><div className="shot-preview">
          <Art crop={selectedImage?shotThumbs[selectedImage]:shotPortrait} label="本地示例镜头预览"/>
          <div className="shot-preview-strip">{shotThumbs.map((crop,index)=><Button key={index} type="button" aria-label={'预览变体 '+(index+1)}
            aria-pressed={selectedImage===index} onClick={()=>setSelectedImage(index)}><Art crop={crop}/></Button>)}</div>
        </div><p className="shot-caption">{selectedLabel} · {studio.ratio} · {studio.model} · {studio.resolution}</p></>}
        {previewTab==='历史版本'&&<Group title="示例历史版本"><ChoiceList title="版本选择" items={['v3','v2','v1']} active={versions} choose={setVersions}/></Group>}
        {['生成预览','差异对比'].includes(previewTab)&&<Group title="与上一版本差异（v2 → v3）">
          <dl className="studio-def"><div><dt>光影</dt><dd>冷调增强，暗部保留更多层次</dd></div><div><dt>构图</dt><dd>主体略向左，右侧留空</dd></div>
            <div><dt>细节</dt><dd>保留皮肤和织物纹理</dd></div></dl><Button className="studio-control" type="button"
              onClick={()=>show('模拟正文差异',<div className="draft-difference"><section><h2>v2 · 示例原文</h2><pre>{archivedDrafts.v2}</pre></section><section><h2>v3 · 本次正文</h2><pre>{text}</pre></section></div>)}>查看对比图</Button>
        </Group>}
        {['生成预览','参数面板'].includes(previewTab)&&<Group title="执行设置">
          <p className="subtle">原生模型与任务字段 · 模拟预览</p>
          <label className="field-row"><span>生成模型</span><Filter label="镜头模型" value={studio.model} options={generationModels.map(model=>model.label)} change={chooseModel}/></label>
          <label className="field-row"><span>画幅</span><Filter label="镜头画幅" value={studio.ratio} options={['1:1','3:4','4:3','9:16','16:9','auto']} change={ratio=>patch({ratio})}/></label>
          <label className="field-row"><span>分辨率</span><Filter label="模型分辨率" value={studio.resolution} options={model.resolutions} change={resolution=>patch({resolution})}/></label>
          {model.quality&&<label className="field-row"><span>质量</span><Filter label="模型质量" value={studio.quality} options={model.quality} change={quality=>patch({quality})}/></label>}
          <label className="field-row"><span>生成数量</span><Filter label="镜头生成数量" value={String(studio.count)} options={['1','2','3','4','6']} change={count=>patch({count:Number(count)})}/></label>
          <p className="subtle">图像处理参数等待实际媒体处理器映射。</p>
          <div className="local-actions"><Button className="studio-control" onClick={()=>go('series')}>打开系列写真</Button><Button className="studio-control" onClick={()=>go('preflight')}>打开执行预检</Button></div>
        </Group>}
      </div>
    </Pane>
  </div>;
}

export function WorksPage({studio,patch,show,notify,go,act}){
  const [natural,setNatural]=useState(false);
  const [range,setRange]=useState('雨夜窗边（当前）'),[tab,setTab]=useState('检视'),[detail,setDetail]=useState('作品详情');
  const [ratio,setRatio]=useState('3:4'),[zoom,setZoom]=useState(100),[second,setSecond]=useState(2),[filter,setFilter]=useState('');
  const work=find(works,studio.work);
  const alternate=find(works,second===work.id?(work.id===1?2:1):second);
  const index=works.indexOf(work);
  const queueOptions=['进行中','排队中','待处理','已完成','失败／重试','本地演示'];
  const queueMode=queueOptions.includes(range);
  const heading=queueMode?'任务队列':tab==='对比'?'作品对比':tab==='瀑布流'?'作品瀑布流':'作品检视';
  const workName='雨夜窗边_'+String(work.id).padStart(3,'0')+'.jpg';
  function walk(direction){
    const next=works[(index+direction+works.length)%works.length];patch({work:next.id});
  }
  function freeze(){patch({frozen:toggleId(studio.frozen,work.id)});}
  return <div className="surface-grid works-layout">
    <Pane title="作品及任务导航" className="sidebar-pane">
      <div className="studio-scroll">
        <ChoiceList title="作品范围" items={['全部作品']} active={range} choose={setRange}/>
        <Group title="按项目"><ChoiceList title="项目" items={['雨夜窗边（当前）','油画系列','梦核空间','角色写真','服装展示','临时创作']} active={range} choose={setRange}/></Group>
        <Group title="任务队列"><ChoiceList title="任务状态" items={queueOptions.map((value,index)=>[value,[1,1,0,1,0,studio.workflow.executionDrafts.length][index]])} active={range} choose={setRange}/></Group>
        <Group title="收藏与方案"><ChoiceList title="汇集范围" items={['收藏作品','冻结方案','对比组']} active={range} choose={setRange}/></Group>
        <Group title="筛选"><Search label="在当前范围内查找" value={filter} change={setFilter}/></Group>
      </div>
    </Pane>
    <Pane title={heading} className="results-pane works-view">
      {!queueMode&&<><Tabs className="row-tabs" label="作品查看方式" options={['检视','对比','瀑布流']} active={tab} change={setTab}/>
      <div className="works-controls"><Tabs className="row-tabs" label="作品查看比例" options={['1:1','3:4','4:3','16:9','自适应']} active={ratio} change={setRatio}/>
        <label className="zoom">缩放<input aria-label="作品缩放" type="range" min={60} max={180} value={zoom} onChange={e=>setZoom(Number(e.target.value))}/>
          <output>{zoom}%</output></label><Button type="button" className="studio-control" onClick={()=>{setZoom(100);setNatural(false);}}>适应窗口</Button><Button className="studio-control" aria-pressed={natural} onClick={()=>{setNatural(true);setZoom(100);}}>实际尺寸</Button></div></>}
      {queueMode?<div className="studio-scroll queue-view">
        <h3>{range}</h3>{range==='本地演示'&&studio.workflow.executionDrafts.length>0?<LocalTaskList work={studio.workflow} act={act}/>:['进行中','排队中','已完成'].includes(range)?<Button className="studio-control" type="button" onClick={()=>show('模拟任务详情',
          <p>第 {range==='已完成'?3:4} 张 · {range} · 仅本地示例</p>)}>查看模拟任务</Button>:<p>当前状态暂无模拟任务。</p>}
      </div>:filter&&!workName.includes(filter.trim())?<p className="studio-empty">当前范围未匹配作品。</p>:
      !['全部作品','雨夜窗边（当前）','收藏作品','冻结方案','对比组'].includes(range)?<p className="studio-empty">该项目暂无示例作品。</p>:
      tab==='瀑布流'?<div className="studio-scroll works-grid">{works.map(item=><Button type="button" key={item.id} aria-label={'打开第 '+item.id+' 张'} onClick={()=>{
        patch({work:item.id});setTab('检视');}}><Art crop={item.large||item.crop}/></Button>)}</div>:
      <div className={'work-canvas '+(tab==='对比'?'two-works':'')} data-size={natural?'actual':'fit'} data-frame={ratio==='自适应'?'auto':undefined} style={{'--work-zoom':zoom/100,'--work-ratio':ratio==='自适应'?1:ratio.split(':').map(Number).reduce((a,b)=>a/b)}}>
        <Button type="button" className="canvas-arrow left" aria-label="上一张作品" onClick={()=>walk(-1)}>‹</Button>
        <div className="work-stage"><div className="work-art-frame"><WorkImage id={work.id}/></div>
          {tab==='对比'&&<div className="work-art-frame"><WorkImage id={alternate.id} label={'对比第 '+alternate.id+' 张'}/></div>}</div>
        <Button type="button" className="canvas-arrow right" aria-label="下一张作品" onClick={()=>walk(1)}>›</Button>
      </div>}
      {!queueMode&&<footer className="filmstrip"><div>{works.map(item=><Button type="button" key={item.id}
        aria-label={'作品缩略图 '+item.id} aria-pressed={item.id===work.id} onClick={()=>{patch({work:item.id});setRange('雨夜窗边（当前）');}}>
        <Art crop={item.crop}/></Button>)}</div>
        <p>第 {work.id} / {works.length} 张 · 模拟作品</p></footer>}
    </Pane>
    {queueMode?<Pane title="任务说明" className="inspector-pane">
      <div className="studio-scroll inspector-content">
        <Group title="当前任务范围"><p>{range}</p></Group>
        {range==='本地演示'?<Group title="结果与原号">
          <p>任务草稿保存在当前样机会话。展开原操作可核对冻结内容及状态。</p>
          <p>本地草稿尚无通道回执或作品资产。</p>
        </Group>:<Group title="示例任务"><p>使用队列列表查看对应模拟任务。切回作品范围可检视原作品。</p></Group>}
      </div>
    </Pane>:<Pane title="作品详情" className="inspector-pane">
      <Tabs className="row-tabs" label="作品右侧详情" options={['作品详情','冻结配置','派生与复用']} active={detail} change={setDetail}/>
      <div className="studio-scroll inspector-content">
        <div className="scheme-head work-detail-head"><Art crop={work.crop}/><div><strong>{workName}</strong><p>图片 · 7.8 MB</p><p>1536 × 2048（示例）</p></div></div>
        {detail==='作品详情'&&<><Group title="基本信息"><dl className="studio-def">
          <div><dt>所属项目</dt><dd>雨夜窗边</dd></div><div><dt>时间</dt><dd>2026-11-26 22:14</dd></div>
          <div><dt>生成模型</dt><dd>Seedream 5.5</dd></div><div><dt>状态</dt><dd className="ready">● 已完成 · 模拟</dd></div>
        </dl></Group><Group title="标签"><Tags items={['雨夜','窗边','侧光','氛围','写真']}/></Group></>}
        {detail!=='派生与复用'&&<Group title="使用的方案／配置（可冻结）"><dl className="studio-def">
          <div><dt>光影</dt><dd>窗边侧光 v1.4</dd></div><div><dt>色彩</dt><dd>冷蓝低饱和 v1.2</dd></div>
          <div><dt>构图</dt><dd>三分法（左侧主体）</dd></div><div><dt>冻结</dt><dd>{studio.frozen.includes(work.id)?'已冻结（样机）':'未冻结'}</dd></div>
        </dl></Group>}
        {detail==='派生与复用'&&<Group title="派生记录"><p>当前样机可选作品重新进入工作台，原作品保持可查看。</p></Group>}
        <Group title="备注"><textarea aria-label="作品备注" className="inspector-note" maxLength={500}
          value={studio.notes[work.id]??(work.id===3?'第 3 张：光比 1.4，强化雨夜氛围。':'')}
          onChange={e=>patch({notes:{...studio.notes,[work.id]:e.target.value}})}/></Group>
      </div>
      <footer className="studio-actions"><Button className="studio-control" type="button" onClick={()=>{setSecond(work.id===2?1:2);setTab('对比');}}>设为对比组</Button>
        <Button className="studio-control" type="button" aria-pressed={studio.frozen.includes(work.id)} onClick={freeze}>{studio.frozen.includes(work.id)?'已冻结配置':'▣ 冻结配置'}</Button>
        <Button className="studio-primary grow" type="button" onClick={()=>{patch({derivedWork:work.id});go('editor');notify('已将第 '+work.id+' 张设为本地再创作候选');}}>▷ 再创作</Button>
        <Button className="studio-control" onClick={()=>{act({type:'retouch-open',workId:work.id});go('retouch');}}>修改这张</Button></footer>
    </Pane>}
  </div>;
}

const peopleTabs=['基本信息','人脸与五官','三视图','身材与比例','设定与标签'];
export function PeoplePage({studio,patch,show,notify,go}){
  const [scope,setScope]=useState('全部'),[category,setCategory]=useState('主要角色'),[tab,setTab]=useState('基本信息'),[tag,setTag]=useState('');
  const [filterCategory,setFilterCategory]=useState(false),[thumbnail,setThumbnail]=useState(-1);
  const person=find(people,studio.person),profile=studio.profiles[person.id]||{};
  const retain=studio.retain[person.id]||[0,1,2,6],linked=studio.linked[person.id]||[0,1,2,3,4,5];
  const rows=people.filter(item=>(scope!=='收藏'||studio.favorites.includes(item.id))
    &&(!filterCategory||item.category===category)
    &&(!tag||tag==='成人'||[item.style,item.gender].join(' ').includes(tag)));
  function save(part){patch({profiles:{...studio.profiles,[person.id]:{...profile,...part}}});}
  function toggle(field,list,index){patch({[field]:{...studio[field],[person.id]:toggleId(list,index)}});}
  const intro=profile.intro??'亚洲年轻女性，气质清冷柔和，五官精致，肤色白皙。整体风格可在纯欲、梦幻、时尚等题材中通用。';
  return <div className="global-studio-page">
    <header className="local-page-title"><div><h1 tabIndex={-1}>人物卡</h1><span className="mock-tag">模拟样机</span><p>角色身份管理 · 面部锚定 · 身材设定 · 多视图 · 生成保留与联动</p></div>
      <div className="local-actions">
        <Button className="studio-control" type="button" onClick={()=>go('person-builder')}>导入原照</Button>
        <Button className="studio-control" type="button" disabled title="待接宿主人物版本和批量授权">批量管理</Button>
        <Button className="studio-primary" type="button" onClick={()=>go('person-builder')}>人物卡制作 ＋</Button>
      </div></header>
    <div className="surface-grid people-layout">
      <Pane title="人物卡列表" className="sidebar-pane">
        <Tabs className="row-tabs" label="人物卡范围" options={['全部','我的角色','团队共享','收藏']} active={scope} change={setScope}/>
        <div className="studio-scroll">
          <Group title="分类管理"><ChoiceList title="人物类别" items={['主要角色','配角／群演','模板人物','风格人物','项目专用','临时创角']} active={category}
            choose={value=>{setCategory(value);setFilterCategory(!(value===category&&filterCategory));}}/></Group>
          <Group title="标签筛选"><div className="chip-filters">{['女','男','成人','写实','古风','现代'].map(value=><Button key={value} type="button"
            aria-pressed={tag===value} onClick={()=>setTag(tag===value?'':value)}>{value}</Button>)}</div></Group>
          <div className="person-list">{rows.map(item=><article key={item.id} className={item.id===person.id?'active':''}>
            <Button type="button" aria-label={item.name} aria-pressed={item.id===person.id} onClick={()=>{patch({person:item.id});setThumbnail(-1);}}>
              <Art crop={item.crop}/><span><strong>{item.name}</strong><small>{item.gender} | {item.age} | {item.style}</small></span></Button>
            <Button type="button" className="favorite" aria-label={'收藏 '+item.name} aria-pressed={studio.favorites.includes(item.id)}
              onClick={()=>patch({favorites:toggleId(studio.favorites,item.id)})}>{studio.favorites.includes(item.id)?'★':'☆'}</Button>
          </article>)}</div>
          {!rows.length&&<p className="studio-empty">当前筛选没有示例人物。</p>}
        </div>
      </Pane>
      <Pane title="人物预览" className="portrait-pane" right={<Button className="studio-control" type="button" aria-label="放大人物预览"
        onClick={()=>show(person.name,<Art crop={person.crop} className="dialog-figure portrait-dialog" label={person.name}/>)}>⛶</Button>}>
        <div className="studio-scroll">
          <Art className="person-portrait" crop={thumbnail>=0?personThumbs[thumbnail]:person.crop} label={person.name}/>
          <div className="person-thumbs">{personThumbs.map((crop,index)=><Button type="button" key={index} aria-label={'人物示意图 '+(index+1)}
            aria-pressed={thumbnail===index||(thumbnail===-1&&index===0)} onClick={()=>setThumbnail(index)}><Art crop={crop}/></Button>)}
            <Button className="studio-control" type="button" onClick={()=>show('添加人物图',<p>样机图像来自原图裁片。</p>)}>＋</Button></div>
        </div>
      </Pane>
      <Pane title="角色编辑" className="person-editor">
        <Tabs className="row-tabs" label="人物卡资料" options={peopleTabs} active={tab} change={setTab}/>
        <div className="studio-scroll inspector-content">
          <div className="profile-title"><h2>{person.name}</h2><span className="studio-badge">{profile.role||'主角'}</span></div>
          {tab==='基本信息'&&<>
            <label className="field-row"><span>所属项目</span><Filter label="所属项目" value={profile.project||'雨夜窗边'} options={['雨夜窗边','角色写真','独立练习']}
              change={project=>save({project})}/></label>
            <Tabs className="row-tabs" label="角色定位" options={['主角','配角','群演']} active={profile.role||'主角'} change={role=>save({role})}/>
            <Group title="基础信息"><div className="identity-grid"><label>性别<Filter label="人物性别" value={profile.gender||person.gender} options={['女','男','未指定']}
                change={gender=>save({gender})}/></label>
              <label>年龄<input className="studio-control" aria-label="年龄" type="number" min="18" max="99" value={profile.age??person.age}
                onChange={event=>save({age:event.target.value})}/></label>
              <label>风格<input className="studio-control" aria-label="人物风格" value={profile.style??person.style} onChange={event=>save({style:event.target.value})}/></label></div></Group>
            <Group title="形象特征"><Tags items={['清冷','甜美','纯欲','高颜值']}/></Group>
            <Group title="简要设定"><textarea className="inspector-note" aria-label="人物简要设定" maxLength={200} value={intro}
              onChange={event=>save({intro:event.target.value})}/></Group>
          </>}
          {tab==='人脸与五官'&&<Group title="面部锚定"><p>当前卡片：{person.name}。保留开关与右侧同一模拟状态。</p>
            <Switch label="锁定示例面部结构" checked={retain.includes(0)} onChange={()=>toggle('retain',retain,0)}/></Group>}
          {tab==='三视图'&&<Group title="三视图"><div className="people-refs">{personViews.map((crop,index)=><Art key={index} crop={crop} label={'人物三视图 '+(index+1)}/>)}</div></Group>}
          {tab==='身材与比例'&&<Group title="身材参考"><Art crop={personBody} className="body-view" label="人物身材参考"/>
            <Switch label="锁定示例身材比例" checked={retain.includes(6)} onChange={()=>toggle('retain',retain,6)}/></Group>}
          {tab==='设定与标签'&&<Group title="设定与标签"><textarea className="inspector-note" aria-label="人物标签草稿" value={profile.tags||'写实、冷感、室内人像'}
            onChange={event=>save({tags:event.target.value})}/></Group>}
          <Group title="关联资源"><div className="people-refs related-people"><Button type="button" onClick={()=>setTab('基本信息')}><strong>主原照（3）</strong><Art crop={person.crop}/></Button>
            <Button type="button" onClick={()=>setTab('三视图')}><strong>三视图（3）</strong><span>{personViews.map((crop,i)=><Art key={i} crop={crop}/>)}</span></Button>
            <Button type="button" onClick={()=>setTab('身材与比例')}><strong>身材参考（2）</strong><Art crop={personBody}/></Button></div></Group>
          <Group title="版本与记录"><p>当前版本 v2.3　·　2026-11-26</p><Button className="studio-control" type="button"
            onClick={()=>show('人物卡版本历史',<p>v2.3 · 负责人参考图对应的模拟记录。</p>)}>版本历史</Button></Group>
        </div>
      </Pane>
      <Pane title="生成保留与联动配置" className="inspector-pane people-inspector">
        <div className="studio-scroll inspector-content">
          <Group title="生成时保留（身份锁定）"><div className="check-list vertical">{retainItems.map((item,index)=><label key={item}><input type="checkbox"
            checked={retain.includes(index)} onChange={()=>toggle('retain',retain,index)}/>{item}</label>)}</div>
            <Button className="text-action" type="button" onClick={()=>patch({retain:{...studio.retain,[person.id]:[0,1,2,6]}})}>重置</Button></Group>
          <Group title="联动配置"><div className="link-switches">{linkItems.map((item,index)=><Switch key={item} label={item} checked={linked.includes(index)}
            onChange={()=>toggle('linked',linked,index)}/>)}</div></Group>
        </div>
        <footer className="studio-actions"><Button className="studio-primary grow" type="button" onClick={()=>{patch({appliedPerson:person.id});notify('已在模拟创作中绑定 '+person.name);}}>
          {studio.appliedPerson===person.id?'✓ 已应用到创作':'▷ 应用到创作'}</Button></footer>
      </Pane>
    </div>
  </div>;
}
