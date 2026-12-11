import type {ExperienceLayout,LayoutScope,WorkbenchRegion} from './contract';

export const regionNames: Readonly<Record<WorkbenchRegion,string>> = {
  director:'导演',references:'参考素材',config:'专业配置',editor:'创作编辑',works:'作品与任务',
};
export const regionOrder = Object.keys(regionNames) as WorkbenchRegion[];
export const layoutScopes: readonly LayoutScope[] = ['standard','series',...regionOrder];

export function layoutDefaults(scope:LayoutScope):ExperienceLayout {
  return scope==='standard'||scope==='series'
    ? {weights:[1.83,1.8,1.63,2.53,2.21],collapsed:[]}
    : {weights:[1,2.6,1.15],collapsed:[],leftVisible:true,rightVisible:true};
}

export function readLayout(scope:LayoutScope,stored?:ExperienceLayout):ExperienceLayout {
  const fallback=layoutDefaults(scope);
  if (!stored) return fallback;
  const weights=stored.weights;
  const validWeights=Array.isArray(weights)&&weights.length===fallback.weights.length&&
    weights.every(weight=>typeof weight==='number'&&Number.isFinite(weight)&&weight>=0.08&&weight<=10);
  const collapsed=Array.isArray(stored.collapsed)
    ? [...new Set(stored.collapsed.filter(region=>regionOrder.includes(region)))] : [];
  return {...fallback, weights:validWeights?[...weights]:fallback.weights,
    collapsed:collapsed.length===regionOrder.length?[]:collapsed,
    leftVisible:stored.leftVisible!==false,rightVisible:stored.rightVisible!==false};
}

export function distribute(
  weights:readonly number[], first:number, second:number, delta:number,
  width:number, visible:readonly number[],
):number[] {
  const next=[...weights];
  if (width<1||!Number.isFinite(delta)||first===second) return next;
  const span=weights[first]+weights[second];
  const visibleWeight=visible.reduce((total,index)=>total+weights[index],0);
  const minimum=Math.min(span/2,Math.max(0.08,145*visibleWeight/width));
  next[first]=Math.max(minimum,Math.min(span-minimum,weights[first]+delta*visibleWeight/width));
  next[second]=span-next[first];
  return next;
}

export function tracks(weights:readonly number[], visible:readonly number[]):string {
  return visible.map(index=>'minmax(0, '+weights[index]+'fr)').join(' ');
}
