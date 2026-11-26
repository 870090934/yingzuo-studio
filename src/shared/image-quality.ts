import type {Choice,Library} from './configurator';
import type {ParameterBlock} from './parameter-blocks';
import quality from './parameter-libraries/image-quality.json';

export function matchQualityDevice(lib:Library,choice:Choice,device:string,locked:string[]){
 const preset=lib.presets.find(p=>!p.custom&&p.selections.device?.includes(device));
 if(!preset)return;
 for(const [id,values] of Object.entries(preset.selections)){
  if(!locked.includes(id)&&!Object.hasOwn(choice.selections,id)&&!Object.hasOwn(choice.custom_values,id))
   choice.selections[id]=[...values];
 }
}

export function qualityContextWarnings(ids:string[],blocks:ParameterBlock[]){
 const light=blocks.find(b=>b.id==='lighting'),camera=blocks.find(b=>b.id==='camera_variation');
 const messages=quality.source_rules.warnings;
 const issues:string[]=[];
 if(ids.includes('HI06')&&!light?.optionIds?.some(id=>['LM08','LS04','LS12'].includes(id)))
  issues.push(messages.find(r=>r.when==='HI06 without flash lighting')!.message);
 if(ids.includes('AF04')&&camera?.optionIds?.some(id=>['P01','P02','P03'].includes(id)))
  issues.push(messages.find(r=>r.when==='AF04 and shallow depth of field')!.message);
 return issues;
}

export function digitalNoiseAdvice(effectiveCodes: readonly string[]): string | undefined {
 if (effectiveCodes.includes('DN05') && effectiveCodes.includes('NR05')) {
  return '已选强烈高感噪点和强降噪。若想保留明显的数码噪点，可以降低降噪强度，也可以保留当前组合。';
 }
}
