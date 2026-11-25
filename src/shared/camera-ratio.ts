import {effective,type Choice,type Library} from './configurator';
import type {ParameterBlock} from './parameter-blocks';
export function blockRatio(lib:Library,c:Choice):ParameterBlock['ratio']{
 if((lib.source_library_id??lib.library_id)!=='camera_variation')return;
 const id=effective(lib,c).aspect_ratio?.[0];if(!id&&!c.custom_values.aspect_ratio)return;
 const line=c.custom_values.aspect_ratio||lib.variables.find(v=>v.id==='aspect_ratio')?.options.find(o=>o.id===id)?.name||'';
 return (['1:1','3:4','4:3','9:16','16:9'] as const).find(r=>line.match(/\d+(?:\.\d+)?:\d+/)?.[0]===r)??'auto';
}
