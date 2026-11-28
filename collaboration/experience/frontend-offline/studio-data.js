export const routes=[
  ['workbench','工作台'],['references','参考素材'],['professional','专业配置'],['editor','创作编辑'],
  ['works','作品与任务'],['library','专业库'],['people','人物卡'],['assets','我的资产'],
];
export const titles=Object.fromEntries(routes);
export const workspaceRoutes=routes.slice(1,5);
export const mainRoutes=[routes[0],...routes.slice(5)];
export const defaultColumns=[18.3,18.0,16.3,25.3,22.1];
export const initialValues=[1.40,68,24,36,12];
export const lightFields=[
  {name:'光比',min:.5,max:2.5,step:.05},{name:'主光强度',min:0,max:100,step:1,unit:'%'},
  {name:'辅光强度',min:0,max:100,step:1,unit:'%'},{name:'轮廓光',min:0,max:100,step:1,unit:'%'},
  {name:'环境光',min:0,max:100,step:1,unit:'%'},
];

// Coordinates are in the 1000 × 563 inspection sheet of each authorized source image.
const crop=(page,x,y,w,h)=>({page,x,y,w,h});
const gridCrops=(page,xs,ys,w,h)=>ys.flatMap(y=>xs.map(x=>crop(page,x,y,w,h)));
const refCrops=gridCrops(2,[352,498,645],[166,278,389],135,87);
export const referenceItems=[
  ['REF_0004763.jpg','人物参考','雨夜 窗边 侧光 写真','3.8 MB'],
  ['REF_0004764.jpg','人物参考','雨夜 背影 冷色','3.2 MB'],
  ['REF_0004765.jpg','人物参考','夜景 坐姿 侧光','3.2 MB'],
  ['REF_0004766.jpg','人物参考','人物 窗景 背光','4.1 MB'],
  ['雨夜玻璃_01.jpg','场景环境','窗边 雨夜 雨滴','2.2 MB'],
  ['卧室窗边_01.jpg','场景环境','室内 窗景 夜景','5.1 MB'],
  ['窗前剪影.jpg','人物参考','自然 剪影 冷色','2.9 MB'],
  ['雨滴路面.jpg','场景环境','夜景 倒影 雨夜','4.3 MB'],
  ['床头灯.jpg','光影氛围','暖色 夜景 室内','3.9 MB'],
].map(([name,category,tags,size],index)=>({id:'r'+index,name,category,tags:tags.split(' '),size,kind:'图片',group:index<4?'样片':'其他参考',crop:refCrops[index]}));

const presetCrops=gridCrops(6,[182,319,455,593],[184,304,421],120,47);
export const presets=[
  ['雨夜窗边 v5','光影与色彩','光影 氛围 人物','近距离人像／雨夜',[1.40,68,24,36,12]],
  ['柔光寝室 v3','光影与色彩','柔光 氛围 室内','卧室人像／柔光',[1.10,55,38,22,20]],
  ['梦核空间 v4','场景与环境','梦核 超现实 粉色','梦核／室内',[1.15,54,34,18,40]],
  ['黑金影棚 v2','基础控制','棚拍 性感 高对比','影棚／暗调',[2.0,76,12,38,12]],
  ['古风窗前 v3','人物与放置','古风 人像 画意','古风／人像',[1.3,64,31,30,18]],
  ['都市夜色 v4','光影与色彩','夜景 霓虹 电影感','夜间／城市',[2.0,69,22,39,15]],
  ['废弃医院 v2','场景与环境','场景 阴暗 恐怖','室内／氛围',[1.8,47,20,12,30]],
  ['伞下临水 v3','基础控制','古风 夜景 水面','夜景／雨水',[1.4,55,29,43,15]],
  ['城市夜战 v3','风格化与艺术','写实 战术 低饱和','城市／叙事',[1.8,70,29,33,18]],
  ['粉色闺房 v4','场景与环境','梦核 空间 超现实','摄影／梦核',[1.2,56,41,32,33]],
  ['健身房 v2','人物与放置','写实 运动 多角度','室内／运动',[1.35,66,40,15,18]],
  ['婚礼仪式 v3','风格化与艺术','婚礼 梦幻 柔光','柔光／人像',[1.15,55,36,34,26]],
].map(([name,module,tags,scene,values],i)=>({id:'p'+i,name,module,tags:tags.split(' '),scene,values,crop:presetCrops[i]}));
export const professionalRows=[0,5,1,2,3,11,6,8].map(id=>presets[id]);
export const referenceGroups=['人物卡','样片','加工参考','其他参考','专业工具'];
export const referenceTools=[
  {id:'classification',name:'分类反推',caption:'从图到提示词',icon:'mix'},
  {id:'color',name:'色彩工作室',caption:'配色与氛围',icon:'lock'},
  {id:'composition',name:'画面结构分析',caption:'构图与层次',icon:'scene'},
];
export const presetModules=[
  ['基础控制',['画幅与构图','视角与镜头','摄影与景深','构图与布局']],
  ['光影与色彩',['光源设置','光比与明暗','色调与氛围','色彩风格','影调处理']],
  ['人物与放置',['人物设定','妆容方案','发型发色','服装造型','饰品与细节']],
  ['场景与环境',['场景类型','背景风格','氛围元素','天气与时间','材质与质感']],
  ['风格化与艺术',['艺术处理','媒介风格']],['摄影技法',['曝光与运动']],['后期与质感',['后期外观']],['自定义方案',['自定义参数']],
];

const faceCrops=[
  crop(7,217,104,198,324),crop(7,22,402,30,28),crop(7,22,436,30,29),crop(7,22,472,30,29),crop(7,22,508,30,29),
];
export const people=[
  ['林夏_主卡','主要角色','女',24,'写实／韩系'],['沈知意','配角／群演','女',23,'古风／仙侠'],
  ['顾景','风格人物','男',28,'现代／酷感'],['萧棠','主要角色','男',26,'古风／温柔'],
  ['明英','模板人物','男',27,'古风／冷感'],
].map(([name,category,gender,age,style],i)=>({id:'c'+i,name,category,gender,age,style,crop:faceCrops[i]}));
export const retainItems=['面部结构（脸型、五官比例）','基础肤色与肤质','关键特征（痣、疤、泪痣等）','发型（可更换）','发色（可更换）','妆容（可更换）','身材比例与体型','服装（可更换）','场景与光线（可更换）'];
export const linkItems=['作为生图默认人物','允许跨方案调用','与妆造库联动','与服装库联动','与姿态库联动','与场景库联动'];
export const personThumbs=[crop(7,217,438,34,36),crop(7,256,438,34,36),crop(7,296,438,34,36),crop(7,337,438,33,36)];
export const personViews=[crop(7,542,432,30,33),crop(7,574,432,29,33),crop(7,605,432,31,33)];
export const generationModels=[
  {label:'Seedream 5.5',id:'doubao-seedream-5.5',maxImages:10,resolutions:['1K','1.5K','2K']},
  {label:'GPT Image 2',id:'gpt-image-2',maxImages:16,resolutions:['1K','2K','4K'],quality:['快速','标准','精细']},
  {label:'Seedream 4.5',id:'doubao-seedream-4.5',maxImages:14,resolutions:['2K','4K']},
];
export const semanticLighting=[
  {id:'CR',label:'人物光比',options:['1:1','2:1','4:1','8:1']},
  {id:'SD',label:'阴影表现',options:['浅阴影','自然阴影','深阴影','极深阴影']},
  {id:'SR',label:'皮肤高光',options:['自然漫反射','克制局部高光','柔和宽高光','清晰小高光']},
];
export const personBody=crop(7,669,429,53,39);

const mediaCrops=[
  ...gridCrops(8,[188,331,479,627],[155],123,71),
  ...gridCrops(8,[189,307,425,544,659],[298],101,42),
  ...gridCrops(8,[189,307,425,543,659],[405],100,36),
];
export const assetItems=[
  ['雨夜窗边_003.jpg','图片素材','写真 雨夜 人像'],['梦核空间_01.jpg','图片素材','梦核 室内 场景'],
  ['黑金_氛围_02.jpg','图片素材','暗色 影棚 人像'],['蕾丝_材质_01.jpg','图片素材','材质 服装 蕾丝'],
  ['女性白模_基础.fbx','模型文件','白模 人体 结构'],['人物三视图_线稿.png','图片素材','三视图 线稿 人物'],
  ['眼妆参考_01.jpg','参考资料','妆容 眼妆 细节'],['十字吊坠_素材.png','图片素材','材质 饰品 道具'],
  ['粉色房间_场景.jpg','图片素材','室内 粉色 场景'],['城市夜景_参考.mp4','视频素材','城市 夜景 雨夜'],
  ['胶片颗粒_叠加.png','图片素材','胶片 颗粒 叠加'],['粉紫色板_色盘.ase','预设方案','配色 色卡 粉紫'],
  ['梦核_风格参考.pdf','参考资料','梦核 视觉研究 文档'],['妆造参考_洛丽塔.jpg','图片素材','妆造 肖像 人物'],
].map(([name,category,tags],i)=>({id:'a'+i,name,category,tags:tags.split(' '),kind:name.split('.').at(-1).toUpperCase(),size:i?'3.8 MB':'7.8 MB',crop:mediaCrops[i]}));

export const supplementaryReferences=[
  {id:'r-character',name:'林夏_主卡',category:'人物参考',kind:'图片',group:'人物卡',size:'本地示例',tags:['人物卡','角色'],crop:faceCrops[0]},
  {id:'r-white',name:'白模参考',category:'人物参考',kind:'图片',group:'加工参考',size:'本地示例',tags:['白模','结构'],crop:assetItems[4].crop},
  {id:'r-line',name:'线稿参考',category:'人物参考',kind:'图片',group:'加工参考',size:'本地示例',tags:['线稿','构图'],crop:assetItems[5].crop},
  {id:'r-breakdown',name:'拆解参考',category:'服装造型',kind:'图片',group:'加工参考',size:'本地示例',tags:['拆解','服装'],crop:assetItems[3].crop},
];
export const works=[
  {id:1,crop:crop(5,375,451,45,54)},{id:2,crop:crop(5,429,451,44,54)},
  {id:3,crop:crop(5,481,452,45,53),large:crop(5,428,120,244,324)},
  {id:4,crop:crop(5,534,451,46,54)},{id:5,crop:crop(5,594,450,45,54)},{id:6,crop:crop(5,650,450,45,54)},
];
export const shotPortrait=crop(4,748,95,182,218);
export const shotThumbs=[crop(4,943,100,42,49),crop(4,943,157,42,49),crop(4,943,210,42,49),crop(4,943,264,42,48)];
export const chapters=[
  {id:'chapter1',name:'场景建立：雨夜窗边',count:4,status:'已完成'},
  {id:'chapter2',name:'接近与互动',count:6,status:'编辑中'},
  {id:'chapter3',name:'情绪升温：强烈互动',count:8,status:'待编辑'},
  {id:'chapter4',name:'余韵与收束',count:3,status:'待编辑'},
];
export const shotNames=['近景·靠近','半身·触碰','俯身·压迫','特写·情绪','细节·手部','收束·视线'];
export const draftSections=[
  ['画面主体','一名年轻成年东亚女性，短黑发，齐刘海，白皙冷调肌肤，精致的妆容与冷静的神情。'],
  ['姿态与动作','半身近景，身体微向前倾，单手扶在窗边，视线对向镜头。'],
  ['服装与造型','黑色蕾丝内搭、肩带细、蕾丝花纹清晰，轻微滑落的肩带与肩部线条。'],
  ['场景与氛围','室内雨夜窗边，窗外有雨水与模糊的城市灯光，整体低饱和、冷灰紫蓝色调。'],
  ['摄影风格','写实摄影，85mm 人像镜头，浅景深、柔光和清晰的皮肤与织物细节。'],
  ['画面参数','画幅：3:4 竖向；构图：人物居中偏左；焦点：面部与上身；景深：浅。'],
];
export const singlePromptParagraphs=[
  {title:'场景与氛围',text:'深夜室内，人物侧身站在落地窗前，窗外是被雨打湿的城市灯光，玻璃上挂着细密的水珠。'},
  {title:'人物与姿态',text:'她回头看向镜头，眼神平静，带有隐忍的情绪。肩颈与背部线条自然延展，姿态放松。'},
  {title:'光影与色调',text:'主光来自左侧窗户，柔和偏冷；背部保留轮廓光，营造湿润、安静的夜色氛围。'},
  {title:'服装与细节',text:'白色蕾丝吊带，肩带细，材质轻薄，局部花纹清晰。'},
];
export const singlePrompt=singlePromptParagraphs.map(({title,text})=>'【'+title+'】\n'+text).join('\n\n');
export const defaultDraft=draftSections.map(([label,value])=>'# '+label+'\n'+value).join('\n\n');
export const archivedDrafts={
  v2:defaultDraft.replace('主体','主体（构图前）').replace('整体低饱和、冷灰紫蓝色调','蓝紫窗景，光线偏亮').replace('人物居中偏左','人物居中'),
  v1:defaultDraft.split('\n\n').slice(0,3).join('\n\n'),
};
export const densityOptions={'紧凑':'compact','标准':'standard','宽松':'relaxed'};
export const draftTarget=studio=>studio.creationMode==='单张'?'single-photo':studio.shotScope==='whole'?'series':studio.shot;
export const preserveGroups=[
  {source:'人物卡',options:['人物身份','肤色与关键特征']},
  {source:'样片',options:['主体姿态','构图与空间','服装与细节']},
];
export const initialStudio={
  creationMode:'单张', asset:'a0', reference:'r0', preset:'p0', person:'c0', work:3, shot:'chapter2-2',
  referenceMask:{identity:true,sample:true,processed:true}, referenceSelection:{identity:true,white:true}, usedReferences:['r0','r4'], usedAssets:[], appliedPreset:null, appliedPerson:null,
  explicitPreserve:['人物身份','构图与空间'], favorites:['p0','a3'], trash:[], notes:{}, drafts:{}, shotSet:['chapter2-1','chapter2-2'],
  libraryValues:{}, configLocks:{}, ratio:'3:4', model:'Seedream 5.5', resolution:'2K', quality:'标准', count:1, shotScope:'single', semanticChoices:{}, scheme:[],
  promptIncluded:true, promptAnnotations:true, draftProtected:true, derivedWork:null,
  retain:{c0:[0,1,2,6]}, linked:{c0:[0,1,2,3,4,5]}, profiles:{}, frozen:[],
};
export const find=(items,id)=>items.find(item=>item.id===id)||items[0];
