import type {DraftBinding, DraftReceipt, DraftTarget} from './draft-target';

export const creationRestoreOperation = 'creation.restore' as const;
export type FrozenTextSection = 'panel' | 'prompt';
export interface FrozenTextIdentity {
  creationId: string;
  version: string;
}
export interface FrozenTextSource extends FrozenTextIdentity {
  sections: {id: FrozenTextSection; text: string}[];
  archivedReferenceCount?: number;
}
interface ScopedRestore {
  source: FrozenTextIdentity;
  section: FrozenTextSection;
}
export interface FrozenTextPreview extends ScopedRestore {
  target: DraftBinding;
  before: string;
  after: string;
  previewId: string;
  previewDigest: string;
}
export interface FrozenTextReceipt extends ScopedRestore {
  draft: DraftReceipt;
}
export type CreationRestoreRequest =
  | {op: 'read'; creationId: string}
  | ({op: 'preview' | 'preview-undo'; target: DraftBinding; undoOf?: string} & ScopedRestore)
  | ({op: 'confirm'; target: DraftBinding; previewId: string; previewDigest: string; operationId: string} & ScopedRestore)
  | ({op: 'check'; target: DraftTarget; operationId: string} & ScopedRestore)
  | {op: 'cancel'; previewId: string};
