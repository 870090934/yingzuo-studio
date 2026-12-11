import type {Library} from './configurator';

export const professionalNavigationOperation = 'professional.navigation' as const;
export const professionalDirectoryChanged = 'professional-directory-changed' as const;
export const workbenchConfigOwners=['lighting','photographic_color','camera_variation','scene_styling','image_quality'] as const;

export interface ProfessionalLibraryIdentity {
  owner: string;
  libraryVersion: string;
  ownerRevision: number;
}
export type ProfessionalNavigationTarget =
  | {kind: 'library'; library: ProfessionalLibraryIdentity; fieldId?: string; presetId?: string}
  | {kind: 'template'; id: string; templateKind: 'generation' | 'body'; version: number};
export interface ProfessionalLibraryDefinition {
  identity: ProfessionalLibraryIdentity;
  definition: Library;
}
export interface ProfessionalLibraryDirectoryEntry {
  library: ProfessionalLibraryIdentity;
  name: string;
  favorite?: true;
  fields: {id: string; name: string; layer: boolean}[];
  presetGroups?: string[];
  presets: {id: string; name: string; group?: string; custom?: true; favorite?: true}[];
}
export interface ProfessionalNavigationView {
  target: ProfessionalNavigationTarget;
  name: string;
  detail?: string;
}
export type ProfessionalNavigationRequest =
  | {op: 'list' | 'configurations'}
  | {op: 'definition'; library: ProfessionalLibraryIdentity}
  | {op: 'favorite'; library: ProfessionalLibraryIdentity; presetId?: string; favorite: boolean}
  | {op: 'preset-group.create'; library: ProfessionalLibraryIdentity; group: string}
  | {op: 'preset-group.assign'; library: ProfessionalLibraryIdentity; presetId: string; group: string}
  | {op: 'check'; target: ProfessionalNavigationTarget};
