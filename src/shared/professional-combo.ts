import type {ProfessionalLibraryIdentity} from './professional-navigation';

export const FACE_ID='face_morphology';
export const quickCombinationOwners=['lighting','photographic_color','camera_variation','image_quality','skin_surface',FACE_ID,'makeup_styling'] as const;
export const quickCombinationOperation='professional.quickCombination';
export type QuickCombinationPick={library:ProfessionalLibraryIdentity;presetId:string};
export type ProfessionalPresetOrigin={id:string;name:string;libraryVersion:string};
