import {effectiveSeriesShot,selectedSeriesShots} from './studio-workflows';
import {readStudioAgentProjection} from './studio-agent-adapter';
import {useEffect,useState} from 'react';
import {Button,ChoiceList,Filter,Group,NativeSelect,Search,Switch,Tags,toggleId} from './studio-ui';
import {densityOptions,generationModels} from './studio-data';
import {Aside,Check,Confirm,Explainer,Field,Grid,ImageView,KeyValues,LocalTabs,MediaChooser,Middle,Rail,Status} from './studio-flow-ui';

const control='studio-control',primary='studio-primary';
const textarea='inspector-note flow-text';
const formats=['1:1','3:4','4:3','9:16','16:9','auto'];
const counts=['1','2','3','4','6'];

const executionScopes={'单镜':'current','选中分镜':'selected','全部分镜':'all'};

export function SeriesSpace(props){
  const {studio,act,patch,show,go}=props;
  const w=studio.workflow;
  const shot=w.photos.find(row=>row.id===studio.shot)||w.photos[0];
  const target=studio.shotScope==='whole'?'series':shot.id;
  const effective=effectiveSeriesShot(w,target);
  const [drafts,setDrafts]=useState({});
  const [view,setView]=useState('范围与配置');
  const text=drafts[target]??(w.overrides[target]||'');
  const formal=w.selectedFormal[shot.id];
  const selected=studio.shotSet.filter(id=>w.photos.some(row=>row.id===id));
  const planned=selectedSeriesShots(w,shot.id,selected);
  const currentLabel=target==='series'?'整套照片':shot.name;
  const selectedScope=Object.keys(executionScopes).find(key=>executionScopes[key]===w.seriesExecution);
  const shotPosition=w.photos.indexOf(shot);
  function config(update){act({type:'series-config',id:target,patch:update});}
  function remove(){
    Confirm({show,title:'移除分镜',message:'旧作品和冻结快照仍保留。',commit:()=>act({type:'series-delete',id:shot.id})});
  }
  return <section aria-label="系列写真配置" className="series-editor">
    <div className="series-head"><h2 className="series-heading">Series Studio · 系列写真</h2><span className="mock-tag">模拟</span></div>
    <LocalTabs label="系列配置子区" items={['范围与配置','视觉锚点','候选与选片']} value={view} change={setView}/>
    <div className="flow-strip series-actions">
      <Button className={control} onClick={()=>act({type:'series-add'})}>新增镜头</Button>
      <Button className={control} onClick={()=>act({type:'series-copy',id:shot.id})}>复制镜头</Button>
      <Button className={control} disabled={shotPosition===0} onClick={()=>act({type:'series-move',id:shot.id,step:-1})}>前移镜头</Button>
      <Button className={control} disabled={shotPosition===w.photos.length-1} onClick={()=>act({type:'series-move',id:shot.id,step:1})}>后移镜头</Button>
      <Button className={control} disabled={w.photos.length<2||!!w.shotSettings[shot.id]?.locked} onClick={remove}>移除镜头</Button>
    </div>
    <div className="studio-scroll series-editor-body">
      {view==='范围与配置'&&<>
        <Group title={target==='series'?'整套配置':'本镜配置'}>
          <Check label="锁定当前配置" checked={effective.locked} change={locked=>config({locked})}/>
          {target!=='series'&&<Check label="继承整套配置" checked={effective.inherited} disabled={effective.locked} change={inherit=>config({inherit})}/>}
          <Field label={target==='series'?'整套说明':'单镜覆盖说明'}><textarea className={textarea} value={effective.inherited?effective.text:text}
            readOnly={effective.inherited||effective.locked} onChange={event=>setDrafts({...drafts,[target]:event.target.value})}/></Field>
          {effective.inherited&&<p className="subtle">当前镜头继承整套内容。关闭继承可编辑镜头覆盖。</p>}
          <Button className={control} disabled={effective.locked||effective.inherited}
            onClick={()=>act({type:'series-override',id:target,text})}>暂存当前范围</Button>
        </Group>
        <Group title="全局一致性">{Object.entries({identity:'人物身份',color:'色彩与光影',wardrobe:'服装与妆造'}).map(([key,label])=>
          <Check key={key} label={'跨镜保持'+label} checked={w.seriesRules[key]} disabled={!!w.shotSettings.series?.locked}
            change={value=>act({type:'series-rule',key,value})}/>)}</Group>
        <Group title="执行与数量">
          <Field label="系列执行范围"><Filter label="系列执行范围" value={selectedScope} options={Object.keys(executionScopes)}
            change={scope=>act({type:'series-execution',scope:executionScopes[scope]})}/></Field>
          <Field label="每镜候选数量"><Filter label="每镜候选数量" value={String(w.shotCount)} options={counts} change={count=>act({type:'series-count',count:Number(count)})}/></Field>
          <KeyValues rows={[[ '分镜',w.photos.length],['执行分镜',planned.length],['候选／镜',w.shotCount],['生成总量',planned.length*w.shotCount],['已选正式片',Object.keys(w.selectedFormal).filter(id=>w.photos.some(row=>row.id===id)).length]]}/>
        </Group>
        <Group title="选中分镜">{w.photos.map((item,index)=><Check key={item.id} label={String(index+1).padStart(2,'0')+' '+item.name+' 参与'} checked={selected.includes(item.id)}
          change={()=>patch({shotSet:toggleId(selected,item.id)})}/>)}</Group>
      </>}
      {view==='视觉锚点'&&<Group title={currentLabel+' · 视觉锚点'}>
        <ImageView id={effective.anchor} w={w} className="flow-medium"/>
        <p>{effective.inherited?'继承整套视觉锚点':'当前范围视觉锚点'}</p>
        {effective.locked||effective.inherited?<p className="subtle">当前锚点受锁或继承保护。</p>:
          <MediaChooser props={props} title="选择视觉锚点" onPick={anchor=>config({anchor})}/>}
      </Group>}
      {view==='候选与选片'&&<Group title={shot.name+' · 候选与选片'}>
        <ImageView id={formal||shot.art} w={w} className="flow-medium"/>
        <p>{formal?'本地已选的示例正式片':'当前示例候选'}</p>
        <Button className={control} onClick={()=>Confirm({show,title:'试选正式片',message:'只标记本地样机的镜头和作品关联。',
          commit:()=>act({type:'formal',shot:shot.id,assetId:shot.art})})}>作为本镜正式片</Button>
        <Button className={control} onClick={()=>go('works')}>检查全系列作品</Button>
      </Group>}
      <Status w={w}/>
    </div>
    <footer className="studio-actions">
      <Button className={control} onClick={()=>act({type:'series-save',selected})}>保存系列版本</Button>
      <Button className={primary} onClick={()=>go('preflight',true,'series')}>预检静态照片</Button>
    </footer>
  </section>;
}

const recipeKinds=['全部','快捷配方','完整配方','模块配方','组合配方','能力配方'];
function RecipeEditor({item,w,act,show,go}){
  const [draft,setDraft]=useState(item);
  const [tab,setTab]=useState('编辑');
  const [rev,setRev]=useState('');
  const [stage,setStage]=useState(0);
  const history=w.savedRecipeVersions[item.id]||[];
  const selected=history.find(row=>String(row.rev)===rev);
  const visible=selected||draft;
  function change(fields){setDraft({...draft,...fields});}
  function validate(){
    const issue=!draft.name.trim()||!draft.instruction.trim()?'名称和专业指令不能为空。':
      draft.variables.some(([name])=>!name.trim())?'变量需要非空名称。':new Set(draft.variables.map(v=>v[0])).size!==draft.variables.length?'变量名称不能重复。':'本地检查通过。变量只按文本替换。';
    show('配方本地校验',<><p>{issue}</p><p className="subtle">模型执行能力和最终报价需由正式适配器核验。</p></>);
  }
  return <div className="flow-edit-pair">
    <Middle title="编辑能力配方" top={<LocalTabs label="配方编辑视图" items={['编辑','历史版本']} value={tab} change={setTab}/>}>
      {tab==='历史版本'?<><ChoiceList title="历史列表" items={history.map(row=>'v'+row.rev)} active={rev?'v'+rev:''} choose={value=>setRev(value.slice(1))}/>
        {selected?<Group title={'版本 v'+selected.rev}><p>{selected.name}</p><pre>{selected.instruction}</pre></Group>:<p>选择历史版本查看原文。</p>}</>:
        <><div className="flow-two"><Field label="配方名称"><input className={control} value={draft.name} onChange={e=>change({name:e.target.value})}/></Field>
          <Field label="配方类型"><Filter label="配方类型" value={draft.kind} options={recipeKinds.slice(1)} change={kind=>change({kind})}/></Field></div>
        <Group title="输入变量">
          <div className="flow-variable">{draft.variables.map(([name,type],index)=><div key={index}>
            <input className={control} aria-label={'变量名称 '+(index+1)} value={name} onChange={e=>change({variables:draft.variables.map((row,i)=>i===index?[e.target.value,type]:row)})}/>
            <Filter label={'变量类型 '+(index+1)} value={type} options={['资产引用','枚举','布尔','文本']} change={value=>change({variables:draft.variables.map((row,i)=>i===index?[name,value]:row)})}/>
            <Button className={control} aria-label={'移除变量 '+(index+1)} onClick={()=>change({variables:draft.variables.filter((_,i)=>i!==index)})}>×</Button></div>)}</div>
          <Button className={control} onClick={()=>change({variables:[...draft.variables,['新变量','文本']]})}>添加变量</Button>
        </Group>
        <Field label="专业指令"><textarea className={textarea} value={draft.instruction} onChange={e=>change({instruction:e.target.value})}/></Field>
        <Group title="阶段流程"><LocalTabs label="配方阶段" items={draft.stages} value={draft.stages[stage]} change={value=>setStage(draft.stages.indexOf(value))}/>
          <p>{stage===0?'核对必选输入。':'本阶段继承明确的上下文和模型路由，输出由适配器校验。'}</p></Group></>}
      <Status w={w}/>
    </Middle>
    <Aside title="路由、输出与版本" bottom={<><Button className={control} onClick={validate}>本地校验</Button>
      <Button className={primary} disabled={tab!=='编辑'||!draft.name.trim()||!draft.instruction.trim()} onClick={()=>act({type:'recipe-save',id:item.id,expected:item.rev,draft})}>保存新版本</Button></>}>
      <Field label="阶段模型路由"><Filter label="阶段模型路由" value={visible.route} options={['继承功能默认','继承配方默认','当前模拟本地观察']}
        change={route=>change({route})}/></Field>
      <Group title="输出契约"><KeyValues rows={[[ 'prompt','正文字符串'],['sections','label/value 有序列表'],['variant','可选示例字符串']]}/></Group>
      <Group title="修订记录"><p>正在查看 v{visible.rev}。提交只生成新修订，既有任务保留原版本。</p>
        <Button className={control} onClick={()=>{act({type:'recipe-use',id:item.id});go('preflight');}}>本次使用并预检</Button></Group>
    </Aside>
  </div>;
}
export function RecipesSpace({studio,act,show,go}){
  const w=studio.workflow;
  const [kind,setKind]=useState('全部');
  const [query,setQuery]=useState('');
  const [chosen,setChosen]=useState(null);
  const rows=w.recipes.filter(item=>(kind==='全部'||item.kind===kind)&&item.name.includes(query.trim()));
  const item=rows.find(row=>row.id===(chosen||w.activeRecipe))||rows[0];
  return <Grid body="two-part-flow" left={<Rail title="配方目录" bottom={<Button className={control} onClick={()=>{act({type:'recipe-new',kind:kind==='全部'?undefined:kind});setChosen(null);}}>新建配方</Button>}>
    <Search label="搜索配方" value={query} change={setQuery}/>
    <ChoiceList title="配方分类" items={recipeKinds} active={kind} choose={setKind}/>
    <Group title="当前目录">{rows.map(row=><Button className="flow-record" aria-pressed={row.id===item?.id} key={row.id}
      onClick={()=>setChosen(row.id)}>{row.name} <small>v{row.rev}</small></Button>)}</Group>
  </Rail>}>{item?<RecipeEditor key={item.id+':'+item.rev} {...{item,w,act,show,go}}/>:<Middle title="配方编辑"><p>没有匹配的配方。</p></Middle>}</Grid>;
}

const settingTabs=['常规设置','外观与布局','模型与 API','Agent 配置','创作默认值','任务设置','快捷键','数据管理','隐私与安全','关于'];
export function SettingsSpace({studio,patch,act,show,go}){
  const w=studio.workflow;
  const [tab,setTab]=useState('模型与 API');
  const [draft,setDraft]=useState(w.preferences);
  useEffect(()=>setDraft(previous=>({...previous,density:w.preferences.density})),[w.preferences.density]);
  const [checked,setChecked]=useState(false);
  const model=generationModels.find(row=>row.label===draft.imageModel)||generationModels[0];
  function change(values){setDraft({...draft,...values});}
  function save(){
    act({type:'preferences',patch:draft});
    patch({model:draft.imageModel,resolution:draft.resolution});
  }
  return <Grid left={<Rail title="设置分类">
    <ChoiceList title="全局设置分类" items={settingTabs} active={tab} choose={setTab}/>
  </Rail>} right={<Aside title="连接与能力状态">
    <Group title="当前检查范围"><KeyValues rows={[[ '通道','EvoLink · 本地配置示例'],['登录','未检测'],['模型执行','未验证'],['报价','未知'],['配置范围','仅样机']]}/></Group>
    {checked&&<p className="flow-notice" role="status">本地样机不连接外部服务。未读取凭据，未发起模型调用。</p>}
    <Group title="生效顺序"><p>本次明确指定 → 配方阶段／配方 → 功能默认 → 适配器能力默认。</p></Group>
  </Aside>}>
    <Middle title={tab} bottom={<><Button className={control} onClick={()=>setDraft(w.preferences)}>取消更改</Button>
      <Button className={primary} onClick={save}>保存设置</Button></>}>
      {tab==='模型与 API'&&<>
        <Group title="服务连接"><p>只显示绑定，真实凭据由本机适配器核对。</p><Button className={control} onClick={()=>setChecked(true)}>检测连接</Button></Group>
        <Group title="生图模型"><div className="flow-two">
          <Field label="默认图片模型"><Filter label="默认图片模型" value={draft.imageModel} options={generationModels.map(item=>item.label)}
            change={imageModel=>change({imageModel,resolution:generationModels.find(item=>item.label===imageModel).resolutions.includes(draft.resolution)?draft.resolution:'2K'})}/></Field>
          <Field label="模型分辨率"><Filter label="默认模型分辨率" value={draft.resolution} options={model.resolutions} change={resolution=>change({resolution})}/></Field>
        </div></Group>
        <Group title="功能绑定">{['普通生成','文字反推','导演咨询'].map(label=><Field label={label} key={label}>
          <Filter label={label+'绑定'} value={w.bindings[label]||'功能默认'} options={['功能默认','当前任务显式指定','本地只读咨询']}
            change={value=>act({type:'binding',key:label,value})}/></Field>)}</Group></>}
      {tab==='外观与布局'&&<><Field label="主题"><Filter label="界面主题" value={draft.theme==='dark'?'深色':'浅色'} options={['深色','浅色']}
        change={value=>change({theme:value==='深色'?'dark':'light'})}/></Field>
        <Field label="界面密度"><Filter label="界面密度" options={Object.keys(densityOptions)} value={draft.density} change={density=>change({density})}/></Field>
        <Switch label="记忆五栏宽度" checked={draft.rememberWidths} onChange={()=>change({rememberWidths:!draft.rememberWidths})}/></>}
      {tab==='Agent 配置'&&<><p>进入统一岗位管理，核对岗位版本与已授权工具。</p><Button className={control} onClick={()=>go('roles')}>打开 Agent 岗位管理</Button></>}
      {tab==='创作默认值'&&<Field label="默认拍摄模式"><Filter label="默认拍摄模式" value={draft.shotMode||'单张'} options={['单张','系列']} change={shotMode=>change({shotMode})}/></Field>}
      {tab==='任务设置'&&<Switch label="本地保留任务详情" checked={draft.keepHistory!==false} onChange={()=>change({keepHistory:draft.keepHistory===false})}/>}
      {tab==='快捷键'&&<KeyValues rows={[[ '全局搜索','Ctrl+K'],['退出弹窗／专业空间','Esc'],['调节栏宽','方向键'],['恢复栏宽','Home']]}/>}
      {tab==='数据管理'&&<Button className={control} onClick={()=>show('样机数据说明',<p>本地上传与草稿仅在本次会话。重载后恢复示例数据。</p>)}>查看存储说明</Button>}
      {tab==='隐私与安全'&&<><p>没有生产权限、收费请求或自动外发。</p><Check label="显示本地权限提示" checked={draft.privacyHelp!==false}
        change={privacyHelp=>change({privacyHelp})}/></>}
      {['常规设置','关于'].includes(tab)&&<><p>映作统一前端样机。无需登录即可离线运行。</p><Button className={control}
        onClick={()=>show('样机版本',<p>UI-01 至 UI-20 · 独立运行</p>)}>查看版本信息</Button></>}
      <Status w={w}/>
    </Middle>
  </Grid>;
}

function RoleEditor({row,w,act,show}){
  const [draft,setDraft]=useState(row);
  const [tab,setTab]=useState('岗位与知识');
  const [checked,setChecked]=useState(false);
  return <div className="flow-edit-pair">
    <Middle title={row.name} top={<LocalTabs label="岗位配置标签" items={['岗位与知识','模型绑定','工具权限','运行记录']} value={tab} change={setTab}/>}
      bottom={!row.builtin&&<Button className={primary} onClick={()=>act({type:'role-save',id:row.id,expected:row.rev,patch:draft})}>保存岗位新版本</Button>}>
      <Tags items={[row.builtin?'内置只读':'自定义',row.enabled?'本地已启用':'未启用','v'+row.rev]}/>
      {tab==='岗位与知识'&&<><Field label="岗位名称"><input className={control} readOnly={row.builtin} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></Field>
        <Field label="岗位指令"><textarea className={textarea} readOnly={row.builtin} value={draft.instruction} onChange={e=>setDraft({...draft,instruction:e.target.value})}/></Field>
        <Group title="专业知识分组"><Tags items={['人像企划','局部艺术','方案混合','系列写真','专业复核']}/></Group></>}
      {tab==='模型绑定'&&<KeyValues rows={[[ '推理','本地规则示例'],['图片执行','未授予'],['真实模型检查','未运行']]}/>}
      {tab==='工具权限'&&<><p>本地示例读取范围</p><ul>{row.tools.map(tool=><li key={tool}>{tool}</li>)}</ul><p>采用需要当前方案、差异和人工确认。</p>
      <Button className={control} onClick={()=>show('结构化能力清单',<pre className="candidate-json">
        {JSON.stringify(readStudioAgentProjection(w,row.id),null,2)}</pre>)}>查看结构化能力</Button></>}
      {tab==='运行记录'&&<><p>真实运行 0 次。历史岗位修订 {w.roleHistory.filter(item=>item.id===row.id).length} 条。</p>
        <Button className={control} onClick={()=>show('岗位修订',<pre>{JSON.stringify(w.roleHistory.filter(item=>item.id===row.id),null,2)}</pre>)}>查看版本记录</Button></>}
      <Status w={w}/>
    </Middle>
    <Aside title="就绪与授权" bottom={<Button className={control} onClick={()=>setChecked(true)}>本地就绪检查</Button>}>
      <KeyValues rows={[[ '权限模式','读取与建议'],['确认后执行','仅显示已映射能力'],['自主执行','未授权'],['外发图片字节','未授权']]}/>
      {!row.builtin&&<Switch label="启用本地岗位" checked={row.enabled} onChange={()=>act({type:'role-enable',id:row.id,enabled:!row.enabled})}/>}
      {checked&&<p className="flow-notice">本地岗位结构可读。真实模型、外发和写入能力均未校验。</p>}
    </Aside>
  </div>;
}
export function RolesSpace({studio,act,show}){
  const w=studio.workflow,row=w.roles.find(item=>item.id===w.selectedRole)||w.roles[0];
  const [scope,setScope]=useState('全部');
  return <Grid body="two-part-flow" left={<Rail title="岗位目录" bottom={<Button className={control} onClick={()=>act({type:'role-fork',id:row.id})}>从当前版本衍生</Button>}>
    <LocalTabs label="岗位范围" items={['全部','内置','自定义']} value={scope} change={setScope}/>
    {w.roles.filter(item=>scope==='全部'||(scope==='内置')===item.builtin).map(item=><Button key={item.id} className="flow-record"
      aria-pressed={item.id===row.id} onClick={()=>act({type:'role-select',id:item.id})}>{item.name}</Button>)}
    <Group title="岗位管理"><Button className={control} onClick={()=>show('导出岗位版本',<pre>{JSON.stringify({name:row.name,version:row.rev,instruction:row.instruction,tools:row.tools},null,2)}</pre>)}>查看导出内容</Button></Group>
  </Rail>}><RoleEditor key={row.id+':'+row.rev} {...{row,w,act,show}}/></Grid>;
}
