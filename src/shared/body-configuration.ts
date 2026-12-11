import {fromPreset,preview,type Choice,type Library,type Preset} from './configurator';
import {draftSignature} from './draft-comparison';
import {workspaceParameterLibraries} from './parameter-catalog';
import type {ParameterBlock} from './parameter-blocks';
import type {ProfessionalPresetOrigin} from './professional-combo';

function presetMatchesChoice(preset:Preset,choice:Choice){
 return draftSignature(fromPreset(choice))===draftSignature(fromPreset(preset));
}

export function bodyPresetOrigin(library:Library,choice:Choice,preset:Preset|undefined):ProfessionalPresetOrigin|undefined{
 if(!preset||!presetMatchesChoice(preset,choice))return;
 return {id:preset.id,name:preset.name,libraryVersion:library.version};
}

export function bodyConfigurationReadback(block:ParameterBlock){
 if(block.id!=='female_body'||!block.lookChoice)return;
 const library=workspaceParameterLibraries.female_body,choice=block.lookChoice;
 const matched=block.presetOrigin?[]:library.presets.filter(preset=>presetMatchesChoice(preset,choice)&&
  [false,true].some(compact=>preview(library,fromPreset(preset),compact).text===block.text));
 const optionIds=block.optionIds??[...new Set(Object.values(choice.selections).flat())];
 return {matched:matched.length===1?matched[0]:undefined,optionIds};
}
