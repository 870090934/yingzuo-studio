import {useState} from 'react';
import {Button,ChoiceList,Filter,Group,Tags,toggleId} from './studio-ui';
import {draftTarget,people} from './studio-data';
import {CATEGORIES,EVIDENCE,MODES,mediaFor} from './studio-workflows';
import {Aside,Check,Confirm,Field,Grid,ImageView,KeyValues,LocalTabs,MediaChooser,Middle,Rail,Status,Thumb} from './studio-flow-ui';

const control='studio-control',primary='studio-primary',textarea='inspector-note flow-text';
const nameFor=(w,id)=>w.localSources.find(item=>item.id===id)?.label||mediaFor(id)?.label||'尚未选择';
function SourceLine({w,id}){return <div className="flow-source-line"><ImageView id={id} w={w}/><strong>{nameFor(w,id)}</strong></div>;}
function CopyText({show,title,text}){return <Button className={control} disabled={!text} onClick={()=>show(title,<textarea aria-label="只读原文"
  value={text} className="copy-text" readOnly onFocus={event=>event.currentTarget.select()}/>)}>复制原文</Button>;}

export function CategorySpace(props){
  const {studio,act,show,go}=props,w=studio.workflow,r=w.reverse;
  const [from,setFrom]=useState('当前主样片');
  const [advanced,setAdvanced]=useState(false);
  const [batchId,setBatchId]=useState('');
  const [outputId,setOutputId]=useState('');
  const [dispositions,setDispositions]=useState([]);
  const [history,setHistory]=useState(false);
  const [trace,setTrace]=useState(false);
  const batch=r.jobs.find(job=>job.id===batchId)||r.jobs.at(-1);
  const row=batch?.rows.find(item=>item.id===outputId)||batch?.rows[0];
  const change=patch=>act({type:'reverse-config',patch});
  const effective=r.categories.map(category=>[category,r.overrides[category]||r.globalMode]);
  const selectionAllowed=row?.track==='image'?['参考图片','保存为资产']:row?.category==='整体提示词'?['收录整体正文','保存为资产']:['保存为资产'];
  const source=r.source;
  function pick(value){
    setFrom(value);
    if(value==='当前主样片')change({source:'source'});
    if(value==='最近作品')change({source:'portrait'});
  }
  function issue(){
    setHistory(false);setBatchId('');setOutputId('');setDispositions([]);
    act({type:'reverse-run'});
  }
  return <Grid body="category-grid" left={<Rail title="选择来源">
    <ChoiceList title="反推来源" items={['当前主样片','我的资产','最近作品','本地导入']} active={from} choose={pick}/>
    <ImageView id={source} w={w} className="flow-portrait"/>
    <p>{nameFor(w,source)}</p>
    <MediaChooser props={props} title="选择反推图片" onPick={id=>change({source:id})}/>
    <Group title="整体提示词反推"><Check label="整体提示词反推" checked={r.overall} change={overall=>change({overall})}/>
      <Field label="反推配方"><Filter label="反推配方" value={w.recipes.find(item=>item.id===w.activeRecipe)?.name||w.recipes[0].name}
        options={w.recipes.map(item=>item.name)} change={name=>act({type:'recipe-use',id:w.recipes.find(item=>item.name===name).id})}/></Field></Group>
  </Rail>} right={<Aside title="结果浏览与处置" bottom={row&&<Button className={primary} disabled={!dispositions.length||row.status!=='模拟完成'}
      onClick={()=>Confirm({show,title:'确认分类结果处置',message:dispositions.join('、'),commit:()=>{
        const target=draftTarget(studio);
        act({type:'reverse-dispose',batch:batch.id,id:row.id,actions:dispositions,target});
      }})}>预览所选处置</Button>}>
    <LocalTabs label="反推结果视图" items={['本次结果','历史任务']} value={history?'历史任务':'本次结果'} change={value=>setHistory(value==='历史任务')}/>
    {history&&<ChoiceList title="历史批次" items={r.jobs.map(item=>[item.id,item.rows.length+' 轨'])} active={batch?.id} choose={id=>{setBatchId(id);setOutputId('');setDispositions([]);}}/>}
    {batch&&<div className="flow-rows">{batch.rows.map(item=><Button key={item.id} className="flow-record" aria-pressed={item.id===row?.id}
      onClick={()=>{setOutputId(item.id);setDispositions([]);setTrace(false);}}>
      {item.category} · {item.track==='image'?'图片':'文字'} <small>{item.status} · 第 {item.attempt} 次</small></Button>)}</div>}
    {row?<Group title={row.category+' · '+(row.track==='image'?'图片':'文字')}>
      <p className="subtle">来源 {nameFor(w,batch.source)} · {batch.id}</p>
      {row.status==='模拟失败'?<><p className="flow-error">此轨示例失败。成功轨保持。</p>
        <Button className={control} onClick={()=>act({type:'reverse-retry',batch:batch.id,id:row.id})}>只重试失败轨</Button></>:
        <>{row.media?<ImageView id={row.media} w={w} className="flow-medium"/>:<p>{row.text}</p>}
          <Button className={control} onClick={()=>setTrace(!trace)} aria-expanded={trace}>查看提示词来源</Button>
          {trace&&<KeyValues rows={[[ '原始指令','本地合成配方示意'],['实际通道提示词','未提交真实通道'],['本次返回描述',row.text||'无文字轨']]}/>}
          <div className="flow-checklist">{selectionAllowed.map(item=><Check key={item} label={item} checked={dispositions.includes(item)}
            change={()=>setDispositions(toggleId(dispositions,item))}/>)}</div>
          <Button className={control} disabled title="需要专业模块目标、字段映射及授权">预览专业参数采用（待接）</Button><p className="subtle">作为参考不自动勾选发送。</p></>}
    </Group>:<p className="extra-empty">预检后可在隔离环境查看模拟结果。</p>}
    {w.linkedReferences.length>0&&<Group title="已加入的参考">{w.linkedReferences.map(item=><Check key={item.id} label={nameFor(w,item.media)+' 参与生图'}
      checked={item.include} change={include=>act({type:'reference-include',id:item.id,include})}/>)}</Group>}
  </Aside>}>
    <Middle title="分类与输出" bottom={<Button className={primary} onClick={()=>show('本地反推预检',<>
      <KeyValues rows={[[ '来源',nameFor(w,source)],['整体反推',r.overall?'独立文字轨':'未选'],['分类',effective.map(row=>row.join(' · ')).join('、')||'不选'],['实际报价','未知'],['出站','禁用']]}/>
      <Button className={primary} disabled={!source||(!r.overall&&!r.categories.length)} onClick={()=>{issue();show(null);}}>运行本地模拟</Button>
    </>)}>预检所选任务</Button>}>
      <Group title="全局默认输出"><LocalTabs label="全局输出模式" items={MODES} value={r.globalMode} change={globalMode=>change({globalMode})}/></Group>
      <div className="flow-two">{CATEGORIES.map(([group,items])=><Group title={group} key={group}>{items.map(category=><Check key={category}
        label={category} checked={r.categories.includes(category)} change={()=>change({categories:toggleId(r.categories,category)})}/>)}</Group>)}</div>
      <Button className={control} aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>高级选项</Button>
      {advanced&&<Group title="逐类覆盖">{effective.map(([category,mode])=><Field key={category} label={category}>
        <Filter label={category+'输出模式'} value={r.overrides[category]||'继承全局'} options={['继承全局',...MODES]}
          change={value=>{const next={...r.overrides};if(value==='继承全局')delete next[category];else next[category]=value;change({overrides:next});}}/>
      </Field>)}<Button className={control} onClick={()=>change({overrides:{}})}>全项恢复全局</Button></Group>}
      <p className="subtle">整体与分类分别预检。历史轨按原编号读取，成功轨不会重做。</p><Status w={w}/>
      {w.reverse.actions.some(item=>item.action==='收录整体正文')&&<Button className={control} onClick={()=>go('editor')}>查看创作编辑</Button>}
    </Middle>
  </Grid>;
}

export function ColorSpace(props){
  const {studio,act,show}=props,w=studio.workflow,c=w.color;
  const [tab,setTab]=useState('图片分析');
  const [active,setActive]=useState(0);
  const [scope,setScope]=useState('当前镜头');
  const [compare,setCompare]=useState(false);
  const [hex,setHex]=useState(c.palette[0]);
  const update=patch=>act({type:'color-edit',patch});
  const paletteWeights=[27,25.4,19.2,16.1,12.3];
  return <Grid left={<Rail title="色彩图">
    <ChoiceList title="色彩工作区" items={['配色设计','图片分析','摄影调色','我的色库','色彩应用']} active={tab} choose={setTab}/>
    <SourceLine w={w} id={c.source}/><MediaChooser props={props} title="选择色彩原图" onPick={source=>update({source})}/>
    <Check label="显示参考对照" checked={compare} change={setCompare}/>
    <Group title="已保存的本地色板">{c.library.length?c.library.map(row=><Button key={row.id} className="flow-record" onClick={()=>{
      update({name:row.name,palette:row.colors,source:row.source});setHex(row.colors[active]);}}>{row.name}</Button>):<p>还没有本地色板。</p>}</Group>
  </Rail>} right={<Aside title="色板编辑与应用" bottom={<><Button className={control} onClick={()=>act({type:'color-save'})}>保存色板</Button>
    <Button className={primary} onClick={()=>Confirm({show,title:'采用本地色板',message:'把色板作为语义参考加入当前范围。原图不变。',commit:()=>act({type:'color-use',scope})})}>
      预览配置差异</Button></>}>
    <Field label="色板名称"><input className={control} value={c.name} onChange={e=>update({name:e.target.value})}/></Field>
    <div className="flow-swatches">{c.palette.map((value,index)=><Button className="flow-swatch" key={index} aria-pressed={active===index}
      onClick={()=>{setActive(index);setHex(value);}}><i style={{backgroundColor:value}}/><span>{index?'辅助色 '+index:'主色'}</span><code>{value.toUpperCase()}</code></Button>)}</div>
    <Field label="选中色块 HEX"><input className={control} value={hex} onChange={e=>setHex(e.target.value)}/></Field>
    <Button className={control} onClick={()=>update({palette:c.palette.map((value,i)=>i===active?hex.trim():value)})}>应用色块编辑</Button>
    <Group title="本次作用范围"><Filter label="色板作用范围" value={scope} options={['当前镜头','系列全局']} change={setScope}/>
      <p>{c.applied?'已采用 · '+c.applied.scope:'暂无已采用色板'}</p><p className="subtle">直接调色结果需图像处理器，尚待接入。</p></Group>
    <Status w={w}/>
  </Aside>}>
    <Middle title={tab==='摄影调色'?'摄影调色说明':'原图与取色'}>
      {tab==='摄影调色'&&<p className="flow-notice">此处查看色板对照。独立图像处理能力仍待接入。</p>}
      <div className={compare?'flow-two':''}><ImageView id={c.source} w={w} className="flow-canvas"/>
        {compare&&<ImageView id="glass" w={w} className="flow-canvas"/>}</div>
      <Group title="样例分布"><div className="flow-color-bar">{c.palette.map((color,index)=><Button key={index}
        aria-label={'选取样例色 '+(index+1)} style={{backgroundColor:color,flex:paletteWeights[index]}}
        onClick={()=>{setActive(index);setHex(color);}}/>)}</div>
        <p className="subtle">分布是参考图的界面示例。新导入图片的真实像素分析有待适配。</p></Group>
    </Middle>
  </Grid>;
}

export function StructureSpace(props){
  const {studio,act,show}=props,w=studio.workflow;
  const [source,setSource]=useState('portrait');
  const [index,setIndex]=useState(1);
  const [grid,setGrid]=useState(true);
  const [points,setPoints]=useState(true);
  const [view,setView]=useState('分项证据');
  const evidence=EVIDENCE[index];
  return <Grid left={<Rail title="分析记录">
    <SourceLine w={w} id={source}/><MediaChooser props={props} title="选择分析来源" onPick={setSource}/>
    <Group title="分析项目"><ChoiceList title="结构分析分项" items={EVIDENCE.map((row,i)=>[row[0],String(i+1).padStart(2,'0')])}
      active={evidence[0]} choose={label=>setIndex(EVIDENCE.findIndex(row=>row[0]===label))}/></Group>
    <Group title="检视辅助"><Check label="三分网格" checked={grid} change={setGrid}/><Check label="观察点标记" checked={points} change={setPoints}/></Group>
  </Rail>} right={<Aside title="分项证据" bottom={<><CopyText show={show} title="结构证据原文" text={source==='portrait'?evidence[1]:''}/>
    <Button className={primary} disabled={source!=='portrait'} onClick={()=>act({type:'structure-save',source,index})}>收录选段</Button></>}>
    <LocalTabs label="分析证据视图" items={['分项证据','已收录']} value={view} change={setView}/>
    {view==='分项证据'?<Group title={evidence[0]}><p>{source==='portrait'?evidence[1]:'未执行真实分析。仅已标注的示例图具备合成证据。'}</p>
      <p className="subtle">证据与原样片绑定。收录到结构资料，原提示词不变。</p></Group>:
      <>{w.structures.map(item=><Group key={item.section+item.source} title={item.section}><p>{item.text}</p><p>来源 {nameFor(w,item.source)}</p></Group>)}</>}
    <Status w={w}/>
  </Aside>}>
    <Middle title="原图检视">
      <div className="flow-evidence-frame"><div className="flow-stage">
        <img src={w.localSources.find(item=>item.id===source)?.url||'reference/r05/media/'+mediaFor(source)?.file} alt={nameFor(w,source)}/>
        {grid&&<span className="flow-guides" aria-hidden="true"/>}
        {points&&source==='portrait'&&<span className="flow-pin">{String(index+1).padStart(2,'0')} · {evidence[0]}</span>}
      </div></div>
      {source==='portrait'&&<Group title="空间层次"><Tags items={['前景：人物','中景：窗面','后景：灯点']}/></Group>}
    </Middle>
  </Grid>;
}

const personKinds=['面部三视图','全身三视图','无头身体参考','组合制作','表情集'];
export function PersonBuilderSpace(props){
  const {studio,act,go}=props,w=studio.workflow;
  const person=people.find(row=>row.id===studio.person)||people[0];
  const [kind,setKind]=useState(personKinds[0]);
  const [sources,setSources]=useState(['profile']);
  const [tab,setTab]=useState('原照与要求');
  const [checked,setChecked]=useState(false);
  const [preserve,setPreserve]=useState([true,true]);
  const candidate=w.personCandidates.filter(row=>row.person===person.id).at(-1);
  return <Grid left={<Rail title="素材制作类型">
    <ChoiceList title="人物制作类型" items={personKinds.map(name=>[name,name==='面部三视图'?'可演示':'待接'])} active={kind} choose={setKind}/>
    <Group title={'本次原照 '+sources.length+'/5'}>{sources.map(id=><SourceLine key={id} id={id} w={w}/>)}
      <MediaChooser props={props} title="选择人物原照" multiple onPick={setSources}/></Group>
  </Rail>} right={<Aside title="制作配置" bottom={<Button className={primary} disabled={!sources.length||kind!==personKinds[0]}
    onClick={()=>{act({type:'person-candidate',person:person.id,kind,sources});setTab('候选检视');setChecked(false);}}>校对制作输入</Button>}>
    <KeyValues rows={[[ '人物',person.name],['制作类型',kind],['模型状态','未验证'],['归属','本地工作台模拟']]}/>
    <Group title="身份保留">{['面部结构与五官比例','基础肤色与关键特征'].map((label,i)=>
      <Check key={label} label={label} checked={preserve[i]} change={value=>setPreserve(preserve.map((item,index)=>i===index?value:item))}/>)}
      <p className="subtle">主原照、独立候选与参与创作选图分别保存。</p></Group><Status w={w}/>
  </Aside>}>
    <Middle title={kind+'制作'} top={<LocalTabs label="人物制作视图" items={['原照与要求','候选检视','版本记录']} value={tab} change={setTab}/>}
      bottom={<Button className={control} onClick={()=>go('people')}>返回人物详情</Button>}>
      {tab==='原照与要求'&&<><ImageView id={sources[0]} w={w} className="flow-canvas"/><Group title="三视图出图要求">
        <Tags items={['正面','45°','90°','白底白衬衫','无文字及边框']}/><p>同一张候选先检视，确认后另成独立版本。</p></Group></>}
      {tab==='候选检视'&&(candidate?<><ImageView id={candidate.media} w={w} className="flow-medium"/>
        <p className="subtle">此图是模拟占位原照。没有真实三视图结果。</p>
        <Check label="已检查模拟候选和身份范围" checked={checked} change={setChecked}/>
        <Button className={primary} disabled={!checked||candidate.status!=='待检视'}
          onClick={()=>act({type:'person-confirm',id:candidate.id,checked})}>确认独立模拟版本</Button></>:<p className="extra-empty">还没有本地候选</p>)}
      {tab==='版本记录'&&w.personVersions.filter(item=>item.person===person.id).map(item=><Group key={item.id} title={item.id}><p>{item.status}</p><Tags items={item.sources}/></Group>)}
    </Middle>
  </Grid>;
}

const retainDefaults=['脸部与身份','姿态与构图','肩带与细节'];
export function RetouchSpace(props){
  const {studio,act,show,go}=props,w=studio.workflow,r=w.retouch;
  const [tab,setTab]=useState('并排对比');
  const [scope,setScope]=useState('人物左侧／窗外背景');
  const [historical,setHistorical]=useState('');
  const patch=values=>act({type:'retouch-patch',patch:values});
  const old=r.history.find(row=>row.id===historical);
  const candidate=old||r.candidate;
  return <Grid left={<Rail title="修改来源">
    <Group title="唯一底图"><SourceLine w={w} id={r.base}/>
      <p>底图来自作品入口。历史查看不自动替换它。</p></Group>
    <Group title="本次修改参考">{r.refs.map(id=><div key={id}><SourceLine id={id} w={w}/><Button className={control} onClick={()=>patch({refs:r.refs.filter(x=>x!==id)})}>移除 {nameFor(w,id)}</Button></div>)}
      <MediaChooser props={props} title="添加修改参考" multiple onPick={ids=>patch({refs:[...new Set([...r.refs,...ids.filter(id=>id!==r.base)])]})}/></Group>
    <Group title="历史版本"><ChoiceList title="局部修改历史" items={r.history.map(item=>item.id)} active={historical} choose={setHistorical}/>
      {historical&&<Button className={control} onClick={()=>setHistorical('')}>返回当前候选</Button>}</Group>
  </Rail>} right={<Aside title="修改参数" bottom={<><Button className={control} onClick={()=>go('preflight')}>校对修改输入</Button>
    <Button className={primary} disabled={!r.candidate||r.history.some(item=>item.id===r.candidate.id)}
      onClick={()=>Confirm({show,title:'另存候选',message:'另存示例候选为本地独立版本。原底图保持。',commit:()=>act({type:'retouch-save',id:r.candidate.id})})}>另存候选</Button></>}>
    <Field label="作用范围"><input className={control} value={scope} onChange={e=>setScope(e.target.value)}/></Field>
    <Group title="明确保留">{retainDefaults.map(label=><Check key={label} label={label} checked={r.preserve.includes(label)}
      change={()=>patch({preserve:toggleId(r.preserve,label)})}/>)}</Group>
    <Group title="实际输入隔离"><KeyValues rows={[[ '底图','1 张'],['本次修改参考',r.refs.length+' 张'],['旧配方与人物附件','本次不参与'],['渠道','未调用']]}/></Group>
    <Status w={w}/>
  </Aside>}>
    <Middle title="底图与候选对比" top={<LocalTabs label="局部修改查看方式" items={['并排对比','原图','候选']} value={tab} change={setTab}/>}
      bottom={<Button className={primary} disabled={!r.text.trim()} onClick={()=>{setHistorical('');act({type:'retouch-preview',scope});}}>准备模拟候选</Button>}>
      <div className={tab==='并排对比'?'flow-two':''}>
        {tab!=='候选'&&<div><p>原图 · 唯一底图</p><ImageView id={r.base} w={w} className="flow-canvas"/></div>}
        {tab!=='原图'&&<div><p>{candidate?'候选 · 版面示意':'候选 · 等待本地预检'}</p><ImageView id={candidate?.art} w={w} className="flow-canvas" empty="尚无候选。"/></div>}
      </div>
      <Field label="本轮修改要求"><textarea className={textarea} value={r.text} onChange={e=>patch({text:e.target.value})}/></Field>
      <p className="subtle">候选示意复用底图，只验证检视、确认、另存流程。</p>
    </Middle>
  </Grid>;
}
