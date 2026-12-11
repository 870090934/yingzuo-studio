import { ART_STYLE_ID, ART_STYLE_VERSION, artPresets, artPresetOptions, artVariables, type ArtVariable } from './art-style/catalog';
import type { Library } from './configurator';
import { workspaceParameterLibraries } from './parameter-catalog';

export const professionalSections = [
  { name:'摄影与成像', ids:['camera_variation','lighting','photographic_color','image_quality'] },
  { name:'人物与造型', ids:['pose_expression','face_morphology','female_body','skin_surface','makeup_styling','wardrobe_styling'] },
  { name:'画面与风格', ids:['scene_styling','visual_effects',ART_STYLE_ID,'portrait-look'] },
] as const;

type DirectoryEntry = {id:string; name:string; category:string; library?:Library};

/** Built-in definitions only. Custom definitions and Look revisions come from their own live owners. */
export function listProfessionalDirectory(): DirectoryEntry[] {
  return professionalSections.flatMap(({name:category,ids}) => ids.map(id => {
    if (id === ART_STYLE_ID) return {id, category, name:'艺术表现'};
    if (id === 'portrait-look') return {id, category, name:'人像风格预览'};
    const library = workspaceParameterLibraries[id];
    return {id, category, name:library.name, library};
  }));
}

/** A selection with a numeric override remains a choice of registered options as well. */
export function describeProfessionalField(library:Library, fieldId:string) {
  const field = library.variables.find(variable => variable.id === fieldId);
  if (!field) return;
  const repeated = !!library.repeat && field.scope === library.repeat.scope;
  const number = field.allow_custom && field.number ? {...field.number} : undefined;
  const control = number ? 'numeric' : field.text_only ? 'text' : 'options';
  return {
    owner:library.library_id, libraryVersion:library.version, fieldId:field.id, name:field.name,
    scope:field.scope ?? 'global', control, selection:field.selection_type, number,
    optionIds:field.options.map(option => option.id), allowCustom:field.allow_custom,
    parent:field.parent_variable, activeOptions:[...(field.active_options ?? [])],
    layerAnchor:repeated ? library.repeat!.anchor : undefined,
  };
}

/** Preset-level vocabulary. The ArtStyle editor determines eligible fields for the actual target and fusion. */
export function listArtSchemeDefinitions() {
  return artPresets.map(preset=>({
    owner:ART_STYLE_ID, libraryVersion:ART_STYLE_VERSION, presetId:preset.id, name:preset.name,
    modes:[...preset.modes], observation:preset.observation, borrowable:[...(preset.borrow??[])],
    fields:(Object.keys(preset.picks) as ArtVariable[]).map(fieldId=>({
      fieldId, name:artVariables[fieldId], defaultOption:preset.picks[fieldId],
      options:Object.entries(artPresetOptions(preset,fieldId)).map(([id,name])=>({id,name})),
    })),
  }));
}
