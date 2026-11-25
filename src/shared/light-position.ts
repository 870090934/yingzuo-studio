import type {Fields,Layer} from './configurator';

export const wrapAngle=(angle:number)=>((angle%360)+360)%360;
function angle(fields:Fields,id:string,defaultAngles:Record<string,number>){
 const custom=fields.custom_values[id];
 return custom?.trim()?Number(custom):defaultAngles[fields.selections[id]?.[0]]??0;
}
export function heading(global:Fields,mode:string|undefined){
 if(mode==='CO_camera')return Number(global.custom_values.camera_heading)||0;
 if(mode==='CO_subject')return Number(global.custom_values.subject_heading)||0;
 return 0;
}
export function lightPosition(global:Fields,layer:Layer){
 const mode=layer.selections.coordinate?.[0];
 const azimuth=angle(layer,'LA',{LA02:45,LA03:315,LA04:90,LA05:270,LA06:135,LA07:225,LA08:180});
 const elevation=angle(layer,'LV',{LV01:90,LV02:60,LV03:30,LV05:-30,LV06:-90});
 const distance=Number(layer.custom_values.LD)||({LD01:0.3,LD02:0.7,LD03:1,LD04:2,LD05:3,LD06:6,LD07:10} as Record<string,number>)[layer.selections.LD?.[0]]||2;
 return {world:wrapAngle(azimuth+heading(global,mode)),elevation,distance};
}
export function changeCoordinates(global:Fields,layer:Layer,mode:string){
 const world=lightPosition(global,layer).world;
 return {...layer,selections:{...layer.selections,coordinate:[mode],LA:[]},custom_values:{...layer.custom_values,LA:String(wrapAngle(world-heading(global,mode)))}};
}
