import type {Snapshot} from '../types';
import {gradingDescription} from './grading';
import {designDescription} from './creation';

export function colorInheritance(snapshot:Pick<Snapshot,'inputs'|'palette'>){
 const groups:Record<string,string[]>={'整体配色':[],'物体色':[],'光源色':[],'成像色':[],'调色风格':[]};
 const blocks=snapshot.inputs?.parameters??[];
 for(const block of blocks){
  if(block.designPalette){groups['整体配色'].push(designDescription(block.designPalette,'混合'));continue;}
  if(block.gradingRecipe){groups['调色风格'].push(gradingDescription(block.gradingRecipe,'混合'));continue;}
  // Only explicit mappings carry a color role. Other parameter prose can include identity or exposure.
  for(const match of block.text.matchAll(/(固有色|光源色|相机成像色|后期分级) · [^\n；。]*?（#[A-Fa-f0-9]{6}）/g)){
   const target=({'固有色':'物体色','光源色':'光源色','相机成像色':'成像色','后期分级':'调色风格'} as Record<string,string>)[match[1]];
   groups[target].push(match[0]);
  }
 }
 if(snapshot.palette?.length)groups['成像色'].push('成像配色参考 '+snapshot.palette.map(c=>c.hex).join('、'));
 return Object.entries(groups).map(([name,items])=>({name,text:[...new Set(items)].filter(Boolean).join('；')})).filter(g=>g.text);
}
