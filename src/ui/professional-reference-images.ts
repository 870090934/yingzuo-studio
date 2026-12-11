import lighting from '../shared/lighting-reference-map.json';
import camera from '../shared/camera-reference-map.json';
import quality from '../shared/image-quality-reference-map.json';
import photographicColor from '../shared/photographic-color-reference-map.json';

type ReferenceFields=(typeof lighting.items)[number];
export type ProfessionalReference=ReferenceFields&{owner:string;libraryName:string};
type Pack={owner:string;name:string;manifest:{libraryVersion:string;items:ReferenceFields[]};thumbnail?:true};

const registries:readonly Pack[]=[
 {owner:'lighting',name:'光影照明',manifest:lighting},
 {owner:'camera_variation',name:'镜头变化摄影',manifest:camera},
 {owner:'image_quality',name:'相机成像与画质',manifest:quality,thumbnail:true},
 {owner:'photographic_color',name:'专业摄影色彩',manifest:photographicColor,thumbnail:true},
];

export const professionalReferencePacks=registries.map(({owner,name,manifest,thumbnail})=>({
 owner,name,thumbnail,version:manifest.libraryVersion,categories:[...new Set(manifest.items.map(item=>item.category))],
 byPreset:new Map(manifest.items.map(item=>[item.presetId,{...item,owner,libraryName:name}])),
}));

export function referenceCategoryLabel(owner:string,category:string){
 if(owner==='photographic_color'){
  if(category==='photography')return '摄影色彩';
  if(category==='art_color')return '艺术色彩';
 }
 return category;
}

export function referenceForPreset(library:{owner:string;libraryVersion:string},preset:{id:string;name:string;custom?:boolean}){
 const pack=professionalReferencePacks.find(item=>item.owner===library.owner&&item.version===library.libraryVersion);
 const illustration=preset.custom?undefined:pack?.byPreset.get(preset.id);
 return illustration?.name===preset.name?illustration:undefined;
}

export function professionalReferenceUrl(owner:string,presetId:string,variant:'full'|'thumb'='full'){
 const pack=professionalReferencePacks.find(item=>item.owner===owner);
 if(!pack?.byPreset.has(presetId))return;
 return globalThis.chrome?.runtime?.getURL?.(owner+(pack.thumbnail&&variant==='thumb'?'/thumbs/':'/')+presetId+'.webp');
}
