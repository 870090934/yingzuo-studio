export const professionalNavigationOperation = 'professional.navigation' as const;

export interface ProfessionalLibraryIdentity {
  owner: string;
  libraryVersion: string;
  ownerRevision: number;
}
export type ProfessionalNavigationTarget =
  | {kind: 'library'; library: ProfessionalLibraryIdentity; fieldId?: string; presetId?: string}
  | {kind: 'template'; id: string; templateKind: 'generation' | 'body'; version: number};
export interface ProfessionalLibraryDirectoryEntry {
  library: ProfessionalLibraryIdentity;
  name: string;
  fields: {id: string; name: string; layer: boolean}[];
  presets: {id: string; name: string}[];
}
export interface ProfessionalNavigationView {
  target: ProfessionalNavigationTarget;
  name: string;
  detail?: string;
}
export type ProfessionalNavigationRequest =
  | {op: 'list'}
  | {op: 'check'; target: ProfessionalNavigationTarget};
