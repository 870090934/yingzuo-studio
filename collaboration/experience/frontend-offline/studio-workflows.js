export const extraRoutes=[
  ['series','Series Studio 系列写真创作','workbench','editor'],
  ['recipes','配方管理中心','library','library'],
  ['settings','全局设置中心','settings','workbench'],
  ['category-reverse','分类反推工作台','workbench','references'],
  ['color-studio','色彩工作室','workbench','references'],
  ['structure','画面结构分析','workbench','references'],
  ['person-builder','人物卡制作窗口','people','people'],
  ['roles','Agent 岗位管理','settings','settings'],
  ['schemes','方案保存与混合','workbench','professional'],
  ['preflight','生成参数与执行预检','workbench','editor'],
  ['conflicts','冲突审核窗口','workbench','professional'],
  ['retouch','局部修改工作台','workbench','works'],
];
export const extraById=Object.fromEntries(extraRoutes.map(([id,title,root,back],i)=>[id,{title,root,back,ref:i+9}]));
export const MEDIA=[
  {id:'portrait',label:'雨夜窗边_003',file:'portrait.png',usage:'当前作品底图'},
  {id:'profile',label:'人物主原照',file:'profile.png',usage:'人物'},
  {id:'source',label:'窗边主样片',file:'source.png',usage:'样片'},
  {id:'glass',label:'雨夜玻璃',file:'glass.png',usage:'场景'},
  {id:'back',label:'窗边背影',file:'back.png',usage:'构图'},
  {id:'lamp',label:'室内暖灯',file:'lamp.png',usage:'光影'},
  {id:'detail',label:'袖口与布料',file:'detail.png',usage:'服装'},
  {id:'line',label:'线稿示例',file:'line-study.png',usage:'加工'},
  {id:'study',label:'白模效果示例',file:'study.png',usage:'加工'},
  {id:'wide',label:'窗边空间示例',file:'wide.png',usage:'场景'},
  {id:'seated',label:'坐姿示例',file:'seated.png',usage:'人物'},
];
const byMedia=Object.fromEntries(MEDIA.map(row=>[row.id,row]));
export const mediaFor=(id)=>byMedia[id];
export const CATEGORIES=[
  ['结构参考',['白模','线稿']],['人物造型',['服装','发型','妆容']],
  ['人物演绎',['姿态']],['画面元素',['场景','道具','光影','构图']],
];
export const MODES=['仅提示词','仅图片','图文'];
export const EVIDENCE=[
  ['图像类型','室内环境人像。人物与雨夜窗面存在前后关系。'],
  ['构图与留白','主体偏右，左侧窗帘和雨滴形成可见留白。'],
  ['主体与视线','头肩回望，视线靠向镜头。观察标签不是结构化裁决。'],
  ['空间层次','前景人物，中景窗边，背景为虚化灯点。'],
  ['景别与视角','近景视角。焦段与拍摄距离无法从示例图确认。'],
];
export const MIX_ROWS=[
  {id:'CR',label:'人物光比',source:'光影 · CR',before:'2:1 · CR02',after:'4:1 · CR03',status:'可选择',mode:'semantic'},
  {id:'LH',label:'主光方向',source:'已有主灯实例',before:'窗侧',after:'暖灯位置未指定',status:'已锁定',mode:'semantic'},
  {id:'identity',label:'人物身份',source:'林夏 · 当前版本',before:'保留身份',after:'替换人物',status:'已保护',mode:'scope'},
  {id:'grade',label:'色彩描述',source:'摄影色彩',before:'冷灰紫',after:'暖色调',status:'待映射',mode:'semantic'},
];
export const roleSeeds=[
  {id:'director',name:'创作导演',builtin:true,enabled:true,rev:1,instruction:'区分咨询与执行。仅使用当前会话授权元数据，采用前提供差异、来源和确认。',tools:['只读当前草稿','查看专业库']},
  {id:'stylist',name:'写真策划',builtin:false,enabled:true,rev:1,instruction:'基于已选择的系列范围提出逐镜建议。',tools:['只读当前草稿']},
];
export const recipeSeeds=[
  {id:'visual',name:'画面结构摘要',kind:'能力配方',rev:3,instruction:'先识别图像类型，再记录主体位置、景别、光影与空间层次。',variables:[['主样片','资产引用'],['精度','枚举'],['变体','布尔']],route:'继承功能默认',stages:['核对主样片','画面结构观察','解析分项结果']},
  {id:'quick',name:'雨夜窗边',kind:'快捷配方',rev:5,instruction:'保留窗外倒影与人物身份，用冷调侧光塑造人物。',variables:[['主样片','资产引用']],route:'继承功能默认',stages:['核对输入','编译正文']},
  {id:'full',name:'窗边环境人像',kind:'完整配方',rev:1,instruction:'以室内实景为主，控制背景层次。',variables:[],route:'继承功能默认',stages:['读取当前素材','生成预检']},
];
export const seedShots=['场景建立','转身与窗','回望','窗台停留','雨滴与光','离开窗边'].map((name,i)=>({
  id:'chapter2-'+(i+1),name,art:['wide','back','portrait','seated','glass','source'][i],number:i+1,
}));
export function createWorkflow(){
  return {
    preferences:{theme:'dark',rememberWidths:true,imageModel:'Seedream 5.5',resolution:'2K',density:'标准',bindings:{}},
    photos:seedShots,shotCount:2,overrides:{},seriesVersions:[],seriesExecution:"selected",seriesRules:{identity:true,color:true,wardrobe:true},shotSettings:{},selectedFormal:{'chapter2-3':'portrait'},
    recipes:recipeSeeds,savedRecipeVersions:{},activeRecipe:'visual',
    reverse:{source:'source',overall:true,globalMode:'图文',categories:['白模','线稿'],overrides:{},jobs:[],actions:[]},
    color:{source:'portrait',name:'雨夜灰紫',palette:['#827587','#141519','#534859','#282933','#1c1c22'],library:[],applied:null},
    structures:[],localSources:[],linkedReferences:[],pendingConflict:null,receipts:[],mixSources:['雨夜窗边 v5','室内暖灯 v2'],
    mixing:['CR'],mixVersions:[],protectedFields:['LH','identity'],semanticValue:'2:1 · CR02',
    roles:roleSeeds,roleHistory:[],selectedRole:'director',personCandidates:[],personVersions:[],
    retouch:{base:'portrait',refs:[],text:'只压低窗外背景的散景，保留人物肤色、头发和肩带。',preserve:['脸部与身份','姿态与构图','肩带与细节'],history:[],candidate:null},
    frozenPreflights:[],executionDrafts:[],notices:[],revision:0,last:null,bindings:{},
  };
}
const key=(w,tag)=>tag+'-'+(w.revision+1);
const replace=(arr,item)=>arr.map(o=>o.id===item.id?item:o);
const findRow=(arr,id)=>arr.find(o=>o.id===id);
const validId=(w,id)=>!!(byMedia[id]||findRow(w.localSources,id));
export function selectedSeriesShots(w,shot,selection){
  if(w.seriesExecution==='current')return w.photos.filter(row=>row.id===shot);
  if(w.seriesExecution==='all')return w.photos;
  return w.photos.filter(row=>selection.includes(row.id));
}
export function effectiveSeriesShot(w,id){
  const global=w.shotSettings.series||{};
  const own=w.shotSettings[id]||{};
  const override=id!=='series'&&own.inherit===false;
  return {text:override?w.overrides[id]??'':w.overrides.series??'',anchor:override&&own.anchor?own.anchor:global.anchor||'profile',
    locked:!!own.locked,inherited:id!=='series'&&!override,rules:{...w.seriesRules}};
}
const only=(array,valid)=>Array.isArray(array)&&array.every(i=>valid.includes(i));
const classify=(list)=>CATEGORIES.flatMap(row=>row[1]).filter(name=>list.includes(name));
const freeze=object=>JSON.parse(JSON.stringify(object));
function change(w,partial,text){return {...w,...partial,revision:w.revision+1,last:{ok:true,message:text,number:w.revision+1}};}
function deny(w,text){return {...w,last:{ok:false,message:text,number:w.revision}};}
export function workflowUpdate(w,action){
  const p=action||{};
  switch (p.type){
    case 'preferences':{
      if(p.patch.theme&&!['dark','light'].includes(p.patch.theme))return deny(w,'主题不可用。');
      return change(w,{preferences:{...w.preferences,...p.patch}},'已保存样机设置。');
    }
    case 'binding':return change(w,{bindings:{...w.bindings,[p.key]:p.value}},'已保存本地功能绑定，尚未执行。');
    case 'upload':{
      const accepted=(p.files||[]).filter(item=>/^image\/(png|jpeg|webp)$/.test(item.type)&&item.size>0&&item.size<=12*1024*1024);
      if(accepted.length!==p.files?.length||!accepted.length||accepted.length>5)return deny(w,'请选择 1–5 张 PNG、JPEG 或 WebP，单张最多 12 MB。');
      const localSources=[...w.localSources,...accepted.map((item,index)=>({...item,id:item.id||key(w,'local')+'-'+index}))];
      return change(w,{localSources},'图片仅留在当前样机会话。');
    }
    case 'series-count':return change(w,{shotCount:p.count},'已更新每镜候选数量。');
    case 'series-add':{
      const next=key(w,'shot');
      return change(w,{photos:[...w.photos,{id:next,name:'新镜头',art:'wide',number:w.photos.length+1}]},'已添加静态照片分镜。');
    }
    case 'series-copy':{
      const shot=findRow(w.photos,p.id);
      if(!shot)return deny(w,'没有可复制的镜头。');
      const id=key(w,'shot');
      return change(w,{photos:[...w.photos,{...shot,id,name:shot.name+' 副本'}],
        overrides:shot.id in w.overrides?{...w.overrides,[id]:w.overrides[shot.id]}:w.overrides,
        shotSettings:{...w.shotSettings,[id]:{...w.shotSettings[shot.id],locked:false}}},'已复制镜头配置。');
    }
    case 'series-move':{
      const photos=[...w.photos],index=photos.findIndex(shot=>shot.id===p.id),next=index+p.step;
      if(index<0||next<0||next>=photos.length)return deny(w,'镜头已在边界。');
      [photos[index],photos[next]]=[photos[next],photos[index]];
      return change(w,{photos},'已调整分镜顺序。');
    }
    case 'series-delete':{
      if(w.photos.length<2||!findRow(w.photos,p.id)||w.shotSettings[p.id]?.locked)return deny(w,'已锁定分镜不可移除，且系列至少保留一镜。');
      return change(w,{photos:w.photos.filter(row=>row.id!==p.id)},'已从模拟系列移除该镜。');
    }
    case 'series-execution':return ['current','selected','all'].includes(p.scope)
      ?change(w,{seriesExecution:p.scope},'已切换系列执行范围。'):deny(w,'未知系列范围。');
    case 'series-rule':
      return Object.hasOwn(w.seriesRules,p.key)&&!w.shotSettings.series?.locked
        ?change(w,{seriesRules:{...w.seriesRules,[p.key]:!!p.value}},'已更新全局一致性。'):deny(w,'当前全局配置已锁定。');
    case 'series-config':{
      const config=w.shotSettings[p.id]||{};
      if(p.id!=='series'&&!findRow(w.photos,p.id))return deny(w,'该镜头已删除。');
      if(config.locked&&Object.keys(p.patch).some(key=>key!=='locked'))return deny(w,'当前配置已锁定。');
      if(p.patch.anchor&&!validId(w,p.patch.anchor))return deny(w,'视觉锚点已失效。');
      return change(w,{shotSettings:{...w.shotSettings,[p.id]:{...config,...p.patch}}},'已更新当前系列范围的配置。');
    }
    case 'series-override':{
      const config=w.shotSettings[p.id]||{};
      if((p.id!=='series'&&!findRow(w.photos,p.id))||config.locked||(p.id!=='series'&&config.inherit===true))
        return deny(w,'镜头不存在、已锁定或当前继承整套配置。');
      return change(w,{overrides:{...w.overrides,[p.id]:p.text},
        shotSettings:{...w.shotSettings,[p.id]:{...config,inherit:false}}},'已保存模拟范围配置。');
    }
    case 'series-save':return change(w,{seriesVersions:[...w.seriesVersions,{id:key(w,'series'),photos:freeze(w.photos),overrides:freeze(w.overrides),settings:freeze(w.shotSettings),rules:freeze(w.seriesRules),selected:freeze(p.selected)}]},'已保存模拟系列版本。');
    case 'formal':return validId(w,p.assetId)&&findRow(w.photos,p.shot)
      ?change(w,{selectedFormal:{...w.selectedFormal,[p.shot]:p.assetId}},'已记为本地试选正式片，原图保留。'):deny(w,'作品或镜头已失效。');
    case 'recipe-save':{
      const row=findRow(w.recipes,p.id);
      if(!row||row.rev!==p.expected)return deny(w,'配方已改版。请重新读取后编辑。');
      if(!p.draft.name.trim()||!p.draft.instruction.trim())return deny(w,'名称和指令不能为空。');
      const saved={...freeze(p.draft),id:row.id,rev:row.rev+1};
      return change(w,{recipes:replace(w.recipes,saved),savedRecipeVersions:{...w.savedRecipeVersions,
        [row.id]:[...(w.savedRecipeVersions[row.id]||[]),row]}},'已保存本地配方新版本。');
    }
    case 'recipe-new':return change(w,{recipes:[...w.recipes,{...recipeSeeds[0],id:key(w,'recipe'),name:p.name||'新配方',instruction:p.instruction??recipeSeeds[0].instruction,rev:1,kind:p.kind||'能力配方'}],activeRecipe:key(w,'recipe')},'已新增本地配方。');
    case 'recipe-use':return findRow(w.recipes,p.id)?change(w,{activeRecipe:p.id},'已选择本地配方。'):deny(w,'配方已失效。');
    case 'reverse-config':return change(w,{reverse:{...w.reverse,...p.patch}},'已更新模拟反推范围。');
    case 'reverse-run':{
      const {source,overall,globalMode,categories,overrides,jobs}=w.reverse;
      if(!validId(w,source)||!overall&&!categories.length||!MODES.includes(globalMode))return deny(w,'请选择来源及至少一个任务。');
      const id=key(w,'reverse');
      const rows=[];
      if(overall)rows.push({id:id+'-overall',category:'整体提示词',track:'text',status:'模拟完成',text:'雨夜窗边写实人像，保留冷调侧光及人物身份。',attempt:1});
      for(const category of classify(categories)){
        const mode=overrides[category]||globalMode;
        if(mode!=='仅图片')rows.push({id:id+category+'-text',category,track:'text',status:category==='场景'?'模拟失败':'模拟完成',
          text:category+'：示例观察，保留原模型提示词的来源区分。',attempt:1});
        if(mode!=='仅提示词')rows.push({id:id+category+'-image',category,track:'image',status:'模拟完成',
          media:category==='线稿'?'line':category==='白模'?'study':source,attempt:1});
      }
      return change(w,{reverse:{...w.reverse,jobs:[...jobs,{id,source,overall,recipe:w.activeRecipe,rows}]}},'已生成本地示例输出。没有模型请求。');
    }
    case 'reverse-retry':{
      const batch=findRow(w.reverse.jobs,p.batch),row=batch&&findRow(batch.rows,p.id);
      if(!row||row.status!=='模拟失败')return deny(w,'只能重试同批的失败轨。');
      const next={...batch,rows:replace(batch.rows,{...row,attempt:row.attempt+1,status:'模拟完成'})};
      return change(w,{reverse:{...w.reverse,jobs:replace(w.reverse.jobs,next)}},'失败轨已在模拟环境重试。已完成轨保持。');
    }
    case 'reverse-dispose':{
      const batch=findRow(w.reverse.jobs,p.batch),row=batch&&findRow(batch.rows,p.id);
      if(!row||row.status!=='模拟完成'||!p.actions?.length)return deny(w,'没有可采用的输出。');
      const allowed=row.track==='image'?['参考图片','保存为资产']:['保存为资产','收录整体正文'];
      if(!only(p.actions,allowed)||p.actions.includes('收录整体正文')&&row.category!=='整体提示词')return deny(w,'该输出没有此处置权限。');
      const distinct=p.actions.filter(action=>!w.reverse.actions.some(r=>r.output===row.id&&r.action===action));
      if(!distinct.length)return deny(w,'该处置已执行，无需重复。');
      return change(w,{reverse:{...w.reverse,actions:[...w.reverse.actions,...distinct.map(action=>({output:row.id,action,source:batch.source,category:row.category,media:row.media,text:row.text}))]},
        linkedReferences:distinct.includes('参考图片')?[...w.linkedReferences,{id:row.id,media:row.media,include:false,source:batch.id}]:w.linkedReferences,
        reverseProposal:distinct.includes('收录整体正文')?{text:row.text,target:p.target,source:batch.source,receipt:row.id}:w.reverseProposal},
        '已记录模拟处置。新加入参考默认不随请求发送。');
    }
    case 'proposal-clear':return change(w,{reverseProposal:null},'本地正文候选已处理。');
    case 'reference-link':{
      const originId=p.originId||p.id;
      if(!validId(w,p.id)||w.linkedReferences.some(row=>row.originId===originId&&row.group===p.group))return w;
      const id=key(w,'ref');
      return change(w,{linkedReferences:[...w.linkedReferences,{id,media:p.id,originId,group:p.group,include:false}]},'已加入本地参考。参与生图可独立选择。');
    }
    case 'reference-unlink':return change(w,{linkedReferences:w.linkedReferences.filter(row=>row.originId!==p.id)},'已移除本地参考。');
    case 'reference-include':return change(w,{linkedReferences:w.linkedReferences.map(ref=>ref.id===p.id?{...ref,include:p.include}:ref)},'已更新参考参与状态。');
    case 'color-edit':{
      if(p.patch.palette&&!p.patch.palette.every(value=>/^#[a-f0-9]{6}$/i.test(value)))return deny(w,'色值须为六位十六进制。');
      return change(w,{color:{...w.color,...p.patch}},'已更新本地色板。');
    }
    case 'color-save':return change(w,{color:{...w.color,library:[...w.color.library,{id:key(w,'palette'),name:w.color.name,colors:freeze(w.color.palette),source:w.color.source}]}},'已保存本地色板版本。');
    case 'color-use':return change(w,{color:{...w.color,applied:{source:w.color.source,colors:freeze(w.color.palette),scope:p.scope}}},'已以语义参考采用色板。原图未修改。');
    case 'structure-save':{
      const row=EVIDENCE[p.index];
      if(!row||!validId(w,p.source))return deny(w,'分析来源或段落已失效。');
      if(w.structures.some(item=>item.source===p.source&&item.section===row[0]))return deny(w,'该来源的相同分项已经收录。');
      return change(w,{structures:[...w.structures,{source:p.source,section:row[0],text:row[1]}]},'已收录分项证据。创作正文未改变。');
    }
    case 'person-candidate':{
      if(!only(p.sources,[...Object.keys(byMedia),...w.localSources.map(file=>file.id)])||p.sources.length<1||p.sources.length>5||p.kind!=='面部三视图')
        return deny(w,'面部三视图需 1–5 张本地原照。该制作类型尚未映射。');
      return change(w,{personCandidates:[...w.personCandidates,{id:key(w,'person'),person:p.person,sources:freeze(p.sources),kind:p.kind,status:'待检视',media:'profile'}]},
        '已准备纯模拟候选。原人物版本不变。');
    }
    case 'person-confirm':{
      const row=findRow(w.personCandidates,p.id);
      if(!row||row.status!=='待检视'||!p.checked)return deny(w,'请先检查候选格式与身份。');
      return change(w,{personCandidates:replace(w.personCandidates,{...row,status:'已检视'}),
        personVersions:[...w.personVersions,{...row,id:key(w,'version'),status:'本地独立版本'}]},'已保存模拟版本。未切换参与创作的人物。');
    }
    case 'role-fork':{
      const row=findRow(w.roles,p.id);
      if(!row)return deny(w,'找不到岗位。');
      const id=key(w,'role');
      return change(w,{roles:[...w.roles,{...row,id,rev:1,builtin:false,name:row.name+' 副本',enabled:false}],selectedRole:id},'已派生本地岗位；默认不启用。');
    }
    case 'role-select':return findRow(w.roles,p.id)?change(w,{selectedRole:p.id},'已切换岗位查看范围。'):deny(w,'找不到岗位。');
    case 'role-save':{
      const row=findRow(w.roles,p.id);
      if(!row||row.builtin||row.rev!==p.expected||!p.patch.name?.trim()||!p.patch.instruction?.trim())
        return deny(w,'内置岗位、过期版本或空白指令不可保存。');
      const item={...row,name:p.patch.name,instruction:p.patch.instruction,rev:row.rev+1};
      return change(w,{roles:replace(w.roles,item),roleHistory:[...w.roleHistory,row]},'已保存岗位新版本。权限不变。');
    }
    case 'role-enable':{
      const row=findRow(w.roles,p.id);
      return row&&!row.builtin?change(w,{roles:replace(w.roles,{...row,enabled:!!p.enabled})},'已更新本地岗位启用状态。'):deny(w,'内置岗位保持只读。');
    }
    case 'mix-select':return change(w,{mixing:p.ids.filter(id=>MIX_ROWS.some(row=>row.id===id))},'已更新选择。');
    case 'mix-sources':return change(w,{mixSources:freeze(p.sources)},'已更新本地来源。');
    case 'mix-preview':{
      const rows=MIX_ROWS.filter(row=>w.mixing.includes(row.id)).map(row=>({...row,before:row.id==='CR'?w.semanticValue:row.before,
        eligible:row.id==='CR'&&!w.protectedFields.includes(row.id)&&w.semanticValue!==row.after}));
      if(!rows.length)return deny(w,'先选择差异。');
      return change(w,{pendingConflict:{id:key(w,'preview'),rows,source:freeze(w.mixSources),base:w.semanticValue,
        guard:freeze(w.protectedFields),scope:p.scope}},'已核对本地差异，未写入。');
    }
    case 'mix-save':return p.name?.trim()?change(w,{mixVersions:[...w.mixVersions,{id:key(w,'mix'),name:p.name.trim(),source:freeze(w.mixSources),
      rows:MIX_ROWS.filter(row=>w.mixing.includes(row.id)).map(row=>({...row}))}]},'已另存本地方案，工作台参数未变。'):deny(w,'请填写方案名称。');
    case 'lock-field':return change(w,{protectedFields:p.lock?[...new Set([...w.protectedFields,p.id])]:w.protectedFields.filter(id=>id!==p.id)},'已变更模拟锁。');
    case 'conflict-close':return w.pendingConflict?.id===p.preview?change(w,{pendingConflict:null},'已保留当前值。'):deny(w,'预览已失效。');
    case 'conflict-confirm':{
      const preview=w.pendingConflict;
      if(!preview||preview.id!==p.preview||preview.base!==w.semanticValue||JSON.stringify(preview.guard)!==JSON.stringify(w.protectedFields)
        ||JSON.stringify(preview.source)!==JSON.stringify(w.mixSources))return deny(w,'来源或锁已变化，请重新预览。');
      if(w.receipts.some(row=>row.preview===preview.id))return deny(w,'该预览已经处理。');
      const row=preview.rows.find(item=>item.id==='CR'&&item.eligible);
      if(p.choice!=='采用辅助'||!row||!p.approved)return deny(w,'保留当前值。本次没有可写入的选择。');
      const receipt={id:key(w,'receipt'),preview:preview.id,scope:preview.scope,before:w.semanticValue,after:row.after,undone:false};
      return change(w,{semanticValue:row.after,receipts:[...w.receipts,receipt]},'已采用一项模拟差异。');
    }
    case 'conflict-undo':{
      const row=findRow(w.receipts,p.id);
      if(!row||row.undone||w.semanticValue!==row.after||w.protectedFields.includes('CR'))return deny(w,'原操作无法撤销，当前值保留。');
      return change(w,{semanticValue:row.before,receipts:replace(w.receipts,{...row,undone:true})},'已撤销原模拟操作。');
    }
    case 'execution-create':{
      if(!p.plan||!['确认输出','一键生成','生成'].includes(p.title)
        ||p.title==='一键生成'&&p.mode==='系列'||p.title!=='生成'&&(!p.source||!p.outputs?.length))
        return deny(w,'当前范围不能保存任务草稿。');
      const plan=p.title==='确认输出'?{...p.plan,photos:[p.source],text:''}:p.plan;
      const fingerprint=JSON.stringify([p.title,p.outputs,plan]);
      if(w.executionDrafts.some(row=>row.status!=='本地已取消'&&row.fingerprint===fingerprint))
        return deny(w,'同一任务草稿已存在。');
      const item={id:key(w,'local-job'),title:p.title,outputs:[...p.outputs],plan:freeze(plan),fingerprint,status:'本地待确认',checks:0};
      return change(w,{executionDrafts:[item,...w.executionDrafts]},'已保存本地任务草稿，没有远端请求。');
    }
    case 'execution-transition':{
      const row=findRow(w.executionDrafts,p.id);
      if(!row)return deny(w,'原任务没有记录。');
      if(row.status==='模拟待核对'&&p.command==='check'){
        return change(w,{executionDrafts:replace(w.executionDrafts,{...row,checks:row.checks+1})},'原任务仍待核对，没有重发。');
      }
      if(row.status!=='本地待确认'||!['disconnect','cancel'].includes(p.command))return deny(w,'当前任务状态无法执行该操作。');
      const status=p.command==='disconnect'?'模拟待核对':'本地已取消';
      return change(w,{executionDrafts:replace(w.executionDrafts,{...row,status})},'已更新原任务的本地记录。');
    }
    case 'preflight-freeze':return change(w,{frozenPreflights:[...w.frozenPreflights,{id:key(w,'preflight'),snapshot:freeze(p.snapshot),bill:'未知',execution:'未发起'}]},'已冻结本地预检快照。');
    case 'retouch-open':return change(w,{retouch:{...w.retouch,workId:p.workId,base:['source','seated','portrait','wide','back','glass'][p.workId-1]||'portrait',refs:[],candidate:null}},'已绑定本次唯一作品底图。');
    case 'retouch-patch':return change(w,{retouch:{...w.retouch,...p.patch}},'已更新本地局部修改。');
    case 'retouch-preview':{
      if(!validId(w,w.retouch.base)||!w.retouch.text.trim()||w.retouch.refs.some(id=>!validId(w,id)||id===w.retouch.base))
        return deny(w,'检查唯一底图、修改要求和本次不同的参考图。');
      const candidate={id:key(w,'retouch'),base:w.retouch.base,refs:freeze(w.retouch.refs),text:w.retouch.text,art:w.retouch.base};
      return change(w,{retouch:{...w.retouch,candidate}},'已准备模拟候选，底图保持。');
    }
    case 'retouch-save':{
      const row=w.retouch.candidate;
      if(!row||row.id!==p.id||w.retouch.history.some(item=>item.id===row.id))return deny(w,'候选已保存或已失效。');
      return change(w,{retouch:{...w.retouch,history:[...w.retouch.history,row]}},'已在本地保存独立演示版本。');
    }
    default:return w;
  }
}
