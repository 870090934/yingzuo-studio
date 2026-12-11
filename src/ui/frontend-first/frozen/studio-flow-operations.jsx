import {useState} from 'react';
import {Art,Button,ChoiceList,Filter,Group,Tags,toggleId} from './studio-ui';
import {assetItems,draftTarget,people,generationModels,preserveGroups,referenceItems,singlePrompt,supplementaryReferences} from './studio-data';
import {MIX_ROWS,effectiveSeriesShot,mediaFor,selectedSeriesShots} from './studio-workflows';
import {Aside,Check,Confirm,Explainer,Field,Grid,ImageView,KeyValues,LocalTabs,Middle,Rail,Status} from './studio-flow-ui';

const control='studio-control',primary='studio-primary';
function DifferenceTable({rows,active,choose}){
  return <div className="flow-table-wrap"><table className="flow-table" aria-label="逐项差异">
    <thead><tr><th scope="col">字段与来源</th><th scope="col">当前值</th><th scope="col">建议值</th><th scope="col">状态</th></tr></thead>
    <tbody>{rows.map(row=><tr className={row.id===active?'flow-row-active':''} key={row.id}><th scope="row">
      <Button aria-pressed={row.id===active} onClick={()=>choose(row.id)}>{row.label}<small>{row.source}</small></Button></th>
      <td>{row.before}</td><td>{row.after}</td><td>{row.status}</td></tr>)}</tbody>
  </table></div>;
}
export function SchemesSpace({studio,act,go,show}){
  const w=studio.workflow;
  const [stage,setStage]=useState('混合预览');
  const [target,setTarget]=useState('当前镜头');
  const [name,setName]=useState('雨夜窗边 · 窗光反差');
  const [active,setActive]=useState('CR');
  const [main,helper]=w.mixSources;
  const optionSet=['雨夜窗边 v5','室内暖灯 v2','窗边柔光 v3'];
  const rows=MIX_ROWS.filter(row=>stage!=='选中字段'||w.mixing.includes(row.id)).map(row=>({...row,
    before:row.id==='CR'?w.semanticValue:row.before,status:w.protectedFields.includes(row.id)?'已锁定':row.status}));
  return <Grid left={<Rail title="方案来源">
    <Field label="主方案"><Filter label="主方案" value={main} options={optionSet} change={value=>act({type:'mix-sources',sources:[value,helper]})}/></Field>
    <ImageView id="portrait" w={w} className="flow-medium"/>
    <Field label="辅助方案"><Filter label="辅助方案" value={helper} options={optionSet} change={value=>act({type:'mix-sources',sources:[main,value]})}/></Field>
    <ImageView id="lamp" w={w} className="flow-medium"/>
    <Group title="保存类别"><p>已映射单项可预览采用。跨模块组合只保存来源与候选描述。</p></Group>
  </Rail>} right={<Aside title="采用与另存" bottom={<>
    <Button className={control} disabled={!name.trim()} onClick={()=>act({type:'mix-save',name})}>另存为方案</Button>
    <Button className={primary} disabled={!w.mixing.length||main===helper} onClick={()=>{act({type:'mix-preview',scope:target});go('conflicts');}}>核对采用</Button></>}>
    <Group title="本次选择">{MIX_ROWS.map(row=><Check label={row.label} key={row.id} checked={w.mixing.includes(row.id)}
      change={()=>act({type:'mix-select',ids:toggleId(w.mixing,row.id)})}/>)}</Group>
    <Field label="作用范围"><Filter label="混合适用范围" value={target} options={['当前镜头','系列全局']} change={setTarget}/></Field>
    <Field label="新方案名称"><input className={control} value={name} onChange={e=>setName(e.target.value)}/></Field>
    <Group title="本地另存版本">{w.mixVersions.length?w.mixVersions.map(row=><p key={row.id}>{row.name} · {row.id}</p>):<p>未另存方案。</p>}</Group>
  </Aside>}>
    <Middle title="字段差异" top={<LocalTabs label="混合差异范围" items={['混合预览','选中字段','来源版本']} value={stage} change={setStage}/>}>
      {stage==='来源版本'?<KeyValues rows={[[ '主方案',main],['辅助方案',helper],['保存方式','派生独立版本']]}/>:
        <DifferenceTable rows={rows} active={active} choose={setActive}/>}
      <Group title="受保护内容"><Check label="锁定人物光比 CR" checked={w.protectedFields.includes('CR')}
        change={lock=>act({type:'lock-field',id:'CR',lock})}/>
        <p>人物身份和原灯实例保持。百分比连续滑块不转换为正式 CR。</p>
        <Explainer show={show} title="人物光比 CR"><p>真实光影库使用比值的离散 ID。预览中 2:1 为 CR02，4:1 为 CR03，语义不承诺成片的精确照度。</p></Explainer>
      </Group>
      {main===helper&&<p className="flow-error">请选择两个不同来源。</p>}<Status w={w}/>
    </Middle>
  </Grid>;
}

export function ConflictsSpace({studio,act,show,go}){
  const w=studio.workflow,preview=w.pendingConflict;
  const [active,setActive]=useState('CR');
  const [choice,setChoice]=useState('采用辅助');
  const [tab,setTab]=useState('当前差异');
  const [filter,setFilter]=useState('全部事项');
  const included=preview?.rows||MIX_ROWS;
  const rows=included.filter(row=>filter==='全部事项'||filter==='待裁决'&&row.id==='CR'||filter==='已保护'&&w.protectedFields.includes(row.id)
    ||filter==='专业建议'&&row.id==='grade');
  const row=rows.find(item=>item.id===active)||rows[0];
  const done=preview&&w.receipts.some(receipt=>receipt.preview===preview.id);
  const receipt=w.receipts.at(-1);
  const allowed=preview&&row?.id==='CR'&&row.eligible&&!done&&!w.protectedFields.includes('CR');
  function use(){
    if(choice==='保留当前'){act({type:'conflict-close',preview:preview.id});return;}
    Confirm({show,title:'确认采用所选差异',message:'本地预计修改 '+row.label+'，其余受保护字段不变。',
      commit:()=>act({type:'conflict-confirm',preview:preview.id,choice,approved:true})});
  }
  return <Grid left={<Rail title="待审事项">
    <ChoiceList title="冲突事项筛选" items={['全部事项','待裁决','已保护','专业建议']} active={filter} choose={setFilter}/>
    <Group title="本次范围"><KeyValues rows={[[ '方案来源',preview?.source.join('／')||'尚无预检'],['范围',preview?.scope||'示例镜头'],['写入',done?'有本地处理记录':'尚未写入']]}/></Group>
    <Button className={control} onClick={()=>go('schemes')}>返回方案混合</Button>
  </Rail>} right={<Aside title="差异确认" bottom={<>
    <Button className={control} onClick={()=>go('professional')}>返回不采用</Button>
    <Button className={primary} disabled={!allowed} onClick={use}>确认所选差异</Button></>}>
    <Group title="目标与影响"><KeyValues rows={[[ '字段',row?.label||'—'],['影响',preview?.scope||'当前示例范围'],['未映射字段','不得写入']]}/></Group>
    <Group title="撤销与历史"><p>{receipt?receipt.id+' · '+(receipt.undone?'已撤销':'本地已处理'):'当前无操作回执'}</p>
      <Button className={control} disabled={!receipt||receipt.undone} onClick={()=>Confirm({show,title:'撤销原模拟操作',
        message:receipt.before+' ← '+receipt.after,commit:()=>act({type:'conflict-undo',id:receipt.id})})}>按原操作号撤销</Button></Group>
    <Status w={w}/>
  </Aside>}>
    <Middle title="逐项审核" top={<LocalTabs label="冲突审核视图" items={['当前差异','处理记录']} value={tab} change={setTab}/>}>
      {tab==='处理记录'?<>{w.receipts.length?w.receipts.map(item=><Group key={item.id} title={item.id}>
        <p>{item.before} → {item.after} · {item.undone?'已撤销':'已处理'}</p></Group>):<p>暂无处理记录。</p>}</>:
        <><DifferenceTable rows={rows} active={row?.id} choose={setActive}/>
        {row&&<Group title={row.label+' · 两个来源'}><div className="flow-two">
          <div className="flow-block"><strong>当前</strong><p>{row.id==='CR'?w.semanticValue:row.before}</p></div>
          <div className="flow-block"><strong>建议</strong><p>{row.after}</p></div></div>
          {row.id==='CR'&&<fieldset className="flow-group"><legend>本次处理</legend>
            {['采用辅助','保留当前'].map(option=><label className="flow-check" key={option}><input type="radio" name="conflict-choice"
              checked={option===choice} onChange={()=>setChoice(option)}/>{option}</label>)}</fieldset>}
        </Group>}</>}
      {!preview&&<p className="subtle">此处展示示例差异。请从方案混合预检获得本地操作号。</p>}
    </Middle>
  </Grid>;
}

export function initialPositivePrompt(studio,target){
  return target==='single-photo'?singlePrompt:effectiveSeriesShot(studio.workflow,target).text;
}

export function positivePrompt(studio,target){
  return studio.drafts[target+':正向提示词']??initialPositivePrompt(studio,target);
}

export function makePreflightSnapshot(studio,kind){
  const w=studio.workflow;
  const model=generationModels.find(row=>row.label===studio.model)||generationModels[0];
  const target=kind==='series'&&studio.shotScope==='whole'?'series':draftTarget(studio);
  if(kind==='retouch')return {kind:'局部修改',target:w.retouch.base,photos:[w.retouch.base,...w.retouch.refs],text:w.retouch.text,
    model:model.label,resolution:studio.resolution,ratio:studio.ratio,count:1,excluded:['人物卡','旧配方','历史参考'],
    blocks:[...(!w.retouch.text.trim()?['修改要求为空']:[]),'真实通道与费用尚未核验']};
  const referenceCatalog=[...referenceItems,...supplementaryReferences];
  const ids=new Set(studio.usedReferences);
  if(studio.referenceSelection.white)ids.add('r-white');
  if(studio.referenceSelection.identity)ids.add('r-character');
  const visualRows=[...ids].map(id=>referenceCatalog.find(row=>row.id===id)).filter(row=>row&&
    (row.group==='样片'?studio.referenceMask.sample:
      row.group==='加工参考'?studio.referenceMask.processed:row.group==='人物卡'?studio.referenceMask.identity:true))
    .map(row=>({...row,media:row.id==='r-character'?'profile':row.id==='r-white'?'study':undefined,
      name:row.id==='r-character'?'人物卡 · '+(people.find(item=>item.id===(studio.appliedPerson||studio.person))?.name||'未选'):row.name}));
  const selected=selectedSeriesShots(w,studio.shot,studio.shotSet);
  const added=w.linkedReferences.filter(row=>row.include&&
    (row.group==='样片'?studio.referenceMask.sample:row.group==='加工参考'?studio.referenceMask.processed:true));
  for(const row of added){
    const source=w.localSources.find(item=>item.id===row.media)||mediaFor(row.media);
    if(source)visualRows.push({id:row.id,media:row.media,name:source.label,group:row.group});
  }
  for(const id of studio.usedAssets){
    const asset=assetItems.find(row=>row.id===id);
    if(asset?.category==='图片素材')visualRows.push(asset);
  }
  const photos=visualRows.map(row=>row.name);
  const preserve=preserveGroups
    .filter(({source})=>visualRows.some(row=>row.group===source))
    .flatMap(({options})=>options.filter(label=>studio.explicitPreserve.includes(label)));
  const series=kind==='series',count=series?selected.length*w.shotCount:studio.count;
  const blocks=['真实通道与费用尚未核验'];
  if(!model.resolutions.includes(studio.resolution))blocks.unshift('分辨率和模型不匹配');
  if(series&&!selected.length)blocks.unshift('请选择要预检的静态镜头');
  if(!studio.promptIncluded&&!photos.length)blocks.unshift('没有参与的正文或选图');
  if(photos.length>model.maxImages)blocks.unshift('视觉输入超过该模型的示例校验上限');
  const perShot=series?selected.map(row=>{
    const config=effectiveSeriesShot(w,row.id);
    return {...config,shotId:row.id,name:row.name,text:studio.promptIncluded?positivePrompt(studio,row.id):''};
  }):undefined;
  return {kind:series?'静态照片系列':'普通创作',target,shots:series?selected.map(row=>row.id):undefined,perShot,photos,visualRows,
    text:studio.promptIncluded?positivePrompt(studio,target):'',
    model:model.label,resolution:studio.resolution,ratio:studio.ratio,count,recipe:w.activeRecipe,semantic:w.semanticValue,
    palette:w.color.applied,preserve,excluded:studio.promptIncluded?[]:['未勾选的正文'],blocks};
}

export function PreflightSpace({studio,act,kind='current',go,show}){
  const w=studio.workflow,snapshot=makePreflightSnapshot(studio,kind);
  const [tab,setTab]=useState('视觉输入');
  const [active,setActive]=useState('参考与人物');
  const [frozen,setFrozen]=useState('');
  const receipt=w.frozenPreflights.find(row=>row.id===frozen)||w.frozenPreflights.at(-1);
  const verifiedImageIds=snapshot.photos.filter(id=>mediaFor(id)||w.localSources.some(row=>row.id===id));
  const view=['参考与人物','正文与配方','模型参数','加工依赖','费用与授权'];
  const resultImages=kind==='retouch'?verifiedImageIds.map(id=>({id,media:id})):snapshot.visualRows;
  return <Grid left={<Rail title="本次拍摄单">
    <p>{snapshot.kind} · {snapshot.target}</p>
    <ChoiceList title="预检目录" items={view} active={active} choose={value=>{setActive(value);setTab(value==='正文与配方'?'提示词正文':value==='模型参数'?'冻结清单':'视觉输入');}}/>
    <p className="subtle">此处校对当前请求。归档记录和实际交接需由权威通道回执提供。</p>
  </Rail>} right={<Aside title="模型与执行条件" bottom={<Button className={control}
    onClick={()=>go(kind==='retouch'?'retouch':kind==='series'?'series':'editor')}>返回当前配置</Button>}>
    <Group title="模型参数"><KeyValues rows={[[ '模型',snapshot.model],['分辨率',snapshot.resolution],['画幅',snapshot.ratio],
      ['本次请求',snapshot.count+' 张'],['已列视觉输入',snapshot.photos.length+' 张']]}/></Group>
    <Group title="阻断原因"><ul>{snapshot.blocks.map(block=><li key={block}>{block}</li>)}</ul><p>费用未知。没有可核报价或真实授权。</p></Group>
    <Group title="执行入口说明"><p>确认输出只加工；一键等待本轮原依赖；生成用已选且就绪的配置。</p></Group>
    <Button className={primary} disabled title="独立样机禁止实际提交">提交生成（未授权）</Button>
  </Aside>}>
    <Middle title="最终执行输入" top={<LocalTabs label="预检视图" items={['视觉输入','提示词正文','冻结清单']} value={tab} change={setTab}/>}
      bottom={<><Button className={primary} onClick={()=>act({type:'preflight-freeze',snapshot})}>保存本地预检快照</Button>
      <Button className={control} onClick={()=>show('执行预检边界',<p>没有正式报价、模型调用或远端回执。快照仅用于离线比较。</p>)}>查看执行条件</Button></>}>
      {tab==='视觉输入'&&<><div className="flow-two">{resultImages.slice(0,4).map(row=>row.media?<ImageView w={w} id={row.media} className="flow-medium" key={row.id}/>:<Art key={row.id} crop={row.crop} label={row.name} className="flow-medium"/>)}</div>
        <Group title="本次参与项">{snapshot.photos.length?<ul>{snapshot.photos.map((id,index)=><li key={id+index}>{id}</li>)}</ul>:<p>没有已选择图片。</p>}</Group>
        {snapshot.perShot&&<Group title="本次分镜"><ul>{snapshot.perShot.map(row=><li key={row.shotId}>{row.name} · {row.inherited?'全局继承':'本镜覆盖'} · {row.anchor}</li>)}</ul></Group>}
        {snapshot.preserve&&<p>明确保留　{snapshot.preserve.join('、')||'无'}</p>}
        <p>排除项　{snapshot.excluded.join('、')||'无'}</p></>}
      {tab==='提示词正文'&&<><Group title="本次正文"><pre>{snapshot.text||'本范围没有正文。'}</pre></Group>
        {snapshot.perShot?.map(row=><Group key={row.shotId} title={row.name+' · 本镜正文'}><pre>{row.text||'本镜没有参与的正文。'}</pre></Group>)}</>}
      {tab==='冻结清单'&&<><ChoiceList title="本地冻结记录" items={w.frozenPreflights.map(row=>row.id)} active={receipt?.id} choose={setFrozen}/>
        {receipt?<Group title={receipt.id}><KeyValues rows={[[ '来源',receipt.snapshot.kind],['范围',receipt.snapshot.target],
          ['视图',receipt.snapshot.photos.join('、')||'无'],['请求状态',receipt.execution],['费用',receipt.bill]]}/><pre>{receipt.snapshot.text}</pre></Group>:
          <p>尚无本地冻结记录。</p>}</>}
      <Status w={w}/>
    </Middle>
  </Grid>;
}
