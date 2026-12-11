export const ART_STYLE_ID = 'art_style';
export const ART_STYLE_VERSION = '1.0.0';

export const artFamilies = {
  western: '西方绘画', eastern: '东方绘画', drawing: '素描与线绘', print: '版画与印刷',
  illustration: '漫画与插画', ornament: '装饰与图案', collage: '拼贴与综合媒介', experimental: '实验性艺术表现',
} as const;
export const artModes = {background:'背景艺术化', overlay:'艺术技法叠加', local:'局部媒介转译', full:'完整艺术转译'} as const;
export const artFusions = {'by-target':'按区分配','process-overlay':'工艺叠加','property-borrow':'属性借用'} as const;
export type ArtMode = keyof typeof artModes;
export type ArtFamily = keyof typeof artFamilies;

export const artVariables = {
  V01:'历史语汇', V02:'地域与传统脉络', V03:'转译方式', V04:'基础媒介', V05:'叠加媒介', V06:'载体外观',
  V07:'写实度', V08:'简化方式', V09:'局部变形', V10:'身份保护范围', V11:'描边', V12:'线宽变化',
  V13:'边缘软硬', V14:'边缘连续性', V15:'形状词汇', V16:'正负形', V17:'装饰母题', V18:'重复节奏',
  V19:'空间表达', V20:'层间遮挡', V21:'图底关系', V22:'视线引导', V23:'笔触方向', V24:'铺色手法',
  V25:'印版痕迹', V26:'基底显露', V27:'图文关系', V28:'文字许可', V29:'拼贴连接', V30:'主风格',
  V31:'辅风格', V32:'融合方式', V33:'适用对象', V34:'表达强度',
} as const;
export type ArtVariable = keyof typeof artVariables;

type Options = Record<string, string>;
const options = {
  V04: {watercolor:'透明水彩', oil:'具象油画', gongbi:'工笔设色', graphite:'石墨素描', cel:'平涂插画'},
  V05: {ink:'平整丝印墨层', wash:'透明水彩叠洗', inkline:'墨线叠加', paper:'纸片叠层', graphite:'石墨线叠加', photogram:'物影印相外观'},
  V06: {cotton:'细纹水彩纸', canvas:'细纹画布', silk:'细绢外观', printpaper:'哑面印纸', graphitepaper:'细齿素描纸'},
  V07: {observed:'保留原有具象结构', simplified:'概括内部色面并保留可辨轮廓'},
  V08: {planes:'合并琐碎纹理成完整色面'},
  V11: {ink:'工细墨线沿原形体转折', contour:'清晰轮廓线组织原形体'},
  V12: {taper:'线条轻重随转折变化', fine:'均匀细线', broad:'较宽且克制的连续线'},
  V13: {wet:'颜料边缘局部湿渗', dry:'干纸上清楚的颜料边界', soft:'边界呈窄幅柔过渡', hard:'形块边界利落清楚'},
  V14: {continuous:'主要线条连续', broken:'笔线在次要结构间断开'},
  V15: {curves:'植物茎叶式连续曲线', geometric:'规整几何形片'},
  V16: {carved:'留墨实块与刀刻形成的负形', silhouette:'清楚的物影轮廓与可辨负形'},
  V17: {botanical:'植物卷线母题'},
  V18: {sparse:'疏落节奏、保留呼吸空间', even:'均匀重复节奏'},
  V19: {plane:'图面采用平面层次组织'},
  V20: {overlap:'上层纸片在相接处遮住下层，接缝有轻微层影', translucent:'上层半透，隐约看到下层轮廓'},
  V21: {figure:'装饰退到主体外侧，主体轮廓明确'},
  V22: {border:'沿图面边缘组织方向与节奏'},
  V23: {form:'细笔随形体走势', parallel:'同一方向整齐平行', cross:'交叉排线按形体积调'},
  V24: {transparent:'薄色层叠洗，底层明暗透出', impasto:'颜料笔脊随形体走势起伏',
    paletteknife:'呈短促刮刀面及清楚颜料脊', glaze:'薄层罩染，保留底层体积和明暗',
    silkWash:'沿原结构逐层淡染', celShade:'平整固有色与少量边界清楚的阴影色阶'},
  V25: {dots:'规则网点用点径差组织原明暗', fineDots:'细小规则网点保持原明暗', broadDots:'较粗规则网点保持原明暗',
    narrowCut:'细刀口与少量留墨组织纹样', broadCut:'较宽刀口与明确留墨块面'},
  V26: {paperlight:'局部露纸保留亮部', surface:'局部可见原有底层结构', tooth:'纸齿在排线间可见'},
  V29: {cut:'有明确的利落裁口', torn:'撕边不齐且可辨纸纤维'},
  V34: {low:'痕迹轻微且可辨', medium:'技法清晰可辨并保留必要原细节', high:'技法特征鲜明，严格留在指定范围'},
} satisfies Partial<Record<ArtVariable, Options>>;
export const artOptions: Partial<Record<ArtVariable, Options>> = options;

export interface ArtPreset {
  id: string;
  family: ArtFamily;
  name: string;
  modes: readonly ArtMode[];
  origin?: string;
  observation: string;
  picks: Partial<Record<ArtVariable, string>>;
  borrow?: readonly ArtVariable[];
}
export const artPresets: readonly ArtPreset[] = [
  {id:'screenprint',family:'print',name:'写实人物与背景丝印',modes:['background','overlay'],origin:'AS07',
    observation:'墨面与规则网点可各自修改。去掉网点，仍有平整墨面。',
    picks:{V05:'ink',V25:'dots',V34:'medium'},borrow:['V05','V25']},
  {id:'watercolor',family:'western',name:'局部透明水彩',modes:['background','local','overlay'],origin:'AS19',
    observation:'可辨纸亮和颜料边缘。湿边改干边时，底层明暗仍透出。',
    picks:{V04:'watercolor',V05:'wash',V06:'cotton',V13:'wet',V24:'transparent',V26:'paperlight',V34:'medium'},borrow:['V13','V24','V26']},
  {id:'woodcut',family:'print',name:'背景木刻刀线',modes:['background','overlay'],origin:'AS25',
    observation:'刻去的负形和留墨块面相邻。可换刀口宽度，保留原配色。',
    picks:{V16:'carved',V25:'narrowCut',V34:'medium'},borrow:['V16','V25']},
  {id:'impasto',family:'western',name:'油画厚涂转译',modes:['local','full','background'],origin:'AS21',
    observation:'颜料起脊贴合原结构。顺形笔脊与短促刮刀面可分别选择。',
    picks:{V04:'oil',V06:'canvas',V07:'observed',V23:'form',V24:'impasto',V34:'medium'},borrow:['V23','V24']},
  {id:'glazing',family:'western',name:'薄层罩染转译',modes:['local','full','background'],origin:'AS22',
    observation:'薄层下面仍可读出原明暗，暗部保有体积。',
    picks:{V04:'oil',V06:'canvas',V07:'observed',V24:'glaze',V26:'surface',V34:'medium'},borrow:['V24','V26']},
  {id:'gongbi',family:'eastern',name:'东方工笔分染',modes:['local','background','full'],
    observation:'墨线交代转折，色层循原形体分染。仅修改线宽即可观察用笔差异。',
    picks:{V04:'gongbi',V06:'silk',V07:'observed',V11:'ink',V12:'taper',V24:'silkWash',V34:'medium'},borrow:['V11','V12','V24']},
  {id:'baimiao',family:'eastern',name:'白描线性叠加',modes:['overlay','background'],
    observation:'以疏密和轻重表现原结构，原摄影底及未选区域继续可见。',
    picks:{V05:'inkline',V11:'ink',V12:'taper',V14:'continuous',V34:'low'},borrow:['V11','V12','V14']},
  {id:'graphite',family:'drawing',name:'石墨局部转译',modes:['local','background'],origin:'AS31',
    observation:'明暗由排线建立，纸齿间有露底。可比较顺形、平行和交叉排线。',
    picks:{V04:'graphite',V06:'graphitepaper',V07:'observed',V23:'form',V26:'tooth',V34:'medium'},borrow:['V23','V26']},
  {id:'collage',family:'collage',name:'摄影剪纸拼贴',modes:['overlay','background'],origin:'AS43',
    observation:'纸形边缘和上下层相接可辨。裁切与撕边可独立切换。',
    picks:{V05:'paper',V15:'geometric',V20:'overlap',V29:'cut',V34:'medium'},borrow:['V20','V29']},
  {id:'nouveau',family:'ornament',name:'新艺术装饰线',modes:['overlay','background'],origin:'AS13 借形式',
    observation:'植物线条在图面边缘连续生长，疏密与线宽可单独改变。',
    picks:{V12:'taper',V15:'curves',V17:'botanical',V18:'sparse',V21:'figure',V22:'border',V34:'low'},borrow:['V12','V15','V17','V18']},
  {id:'cel',family:'illustration',name:'赛璐璐局部平涂',modes:['background','local','full'],origin:'AS35',
    observation:'平涂色形及克制的硬边阴影共同维持体积，原身份结构保持可辨。',
    picks:{V04:'cel',V07:'simplified',V08:'planes',V11:'contour',V13:'hard',V24:'celShade',V34:'medium'},borrow:['V11','V13','V24']},
  {id:'photogram',family:'experimental',name:'背景物影印相外观',modes:['overlay','background'],origin:'AS05',
    observation:'透与遮形成两类轮廓密度，边缘变化只发生在平面物影层。',
    picks:{V05:'photogram',V13:'soft',V16:'silhouette',V19:'plane',V34:'low'},borrow:['V13','V16']},
];

export const artPreset = (id: string) => artPresets.find(preset => preset.id === id);
export function artPresetOptions(preset: ArtPreset, variable: ArtVariable): Options {
  if (!(variable in preset.picks)) return {};
  const supported: Record<string, Partial<Record<ArtVariable, readonly string[]>>> = {
    screenprint:{V25:['dots','fineDots','broadDots']}, watercolor:{V13:['wet','dry']},
    woodcut:{V25:['narrowCut','broadCut']}, impasto:{V24:['impasto','paletteknife']},
    gongbi:{V12:['taper','fine']}, baimiao:{V12:['taper','fine'],V14:['continuous','broken']},
    graphite:{V23:['form','parallel','cross']}, collage:{V20:['overlap','translucent'],V29:['cut','torn']},
    nouveau:{V12:['taper','fine','broad'],V18:['sparse','even']}, photogram:{V13:['soft','hard']},
  };
  const ids = variable === 'V34' ? ['low','medium','high'] : supported[preset.id]?.[variable] ?? [preset.picks[variable]!];
  return Object.fromEntries(ids.map(id => [id,artOptions[variable]![id]]));
}
