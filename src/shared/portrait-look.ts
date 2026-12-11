export const portraitLookSchema = 1 as const;
export type Owner = 'camera_variation' | 'photographic_color' | 'lighting' | 'skin_surface' | 'female_body' | 'image_quality';
export type Mode = 'full' | 'short';
export type Ratio = 'auto' | '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
export type Ref = { id: string; revision: string };
export type Slot = { index: number; asset: Ref; role: 'source'|'identity'|'decompose'|'white'|'sketch'|'depth'|'other'|'modification';
  purposes: readonly string[]; personId?: string; channel: string; available: boolean };
export type OwnerRef = { owner: Owner; libraryVersion: string; libraryDigest: string; settingsVersion: number; adapterVersion: string };
export interface Context {
  workspaceId: string; creationKey: string; name: string; basis: string; draftRevision: string; shot: Ref;
  person: { id: string; card: Ref; displayName: string; confirmedVersionId?: string; identityScope: 'face-structure' } | null;
  references: readonly Slot[]; locks: readonly string[]; protections: readonly {target:string; key:string; description:string}[]; owners: readonly OwnerRef[];
  authority: 'current'|'sync-pending'; capabilities: readonly Owner[];
}
export interface LookSummary extends Ref { family?:string; researchCoordinate?:string; title: string; category: string; description: string; referenceAssetIds: readonly string[];
 catalogKind?:'portrait'|'layout'|'technique'; availability?:'available'|'partial'|'reference'; limitation?:string;
 brief?:{full:string;short:string}; scenarios?:readonly string[]; illustrations?:readonly {src:string;alt:string;caption?:string}[];
}
export interface Suggestion {
  id: string; look: Ref; owner: Owner; variableId: string; optionIds: readonly string[];
  operation: 'set'|'remove'|'reconfirm'; target: 'frame'|'subject'; scope: readonly string[]; dependsOn: readonly string[];
}
export type RowState = 'available'|'locked'|'conflict'|'permission'|'unsupported'|'adopted';
export type Change = 'add'|'replace'|'remove'|'reconfirm';
export type Code = 'PERMISSION_REQUIRED'|'EMPTY_CATALOG'| 'READ_ONLY'|'STALE_CONTEXT'|'STALE_OWNER'|'STALE_PLAN'|'LOCKED'|'CONFLICT'|'DEPENDENCY'|
  'SCOPE_UNSUPPORTED'|'SYNC_PENDING'|'REBUILD_OWNER'|'UNDO_SUPERSEDED'|'REQUEST_MISMATCH'|'RESULT_UNKNOWN'|'REQUEST_NOT_RECEIVED';
export type Reason = {code: Code; message: string; keys: readonly string[]};
export interface Value { display: string; digest: string; optionIds?: readonly string[] }
export type Origin = {kind:'draft'} | {kind:'look';look:Ref;receiptId?:string};
export interface Difference {
  id: string; suggestionId: string; owner: Owner; name: string; target: string; effectiveKey: string;
  kind: Change; before: Value|null; after: Value|null; state: RowState;
  beforeOrigin: Origin|null; afterOrigin: Origin|null;
  source: 'selection'|'derived'; group: string; reason?: Reason;
}
/** Committed order is retained. reconfirm is distinct from an actual value change. */
export interface Receipt {
  id: string; requestId: string; creationKey: string; shot: Ref; card: Ref; look: Ref;
  lookTitle:string; subject:string; action: 'apply'|'undo'; reverses?: string; mode: Mode; atRevision: string;
  writes: readonly {difference: Difference; generation: string}[];
  previewDigest: string; canUndo: boolean; undoReason?: Reason;
}
export type InspectChoice = { creationKey: string; look: Ref; picked: readonly string[]; mode: Mode };
export interface Inspection {
  mode: Mode; bodyState:'current'|'candidate'|'fallback'|'unavailable'; confirmationIds:readonly string[];
  effective:readonly {effectiveKey:string;value:Value;origin:Origin}[];
  context: Context; look: Ref; suggestions: readonly Suggestion[]; differences: readonly Difference[];
  picked: readonly string[]; full: string; short: string; taskRatio: Ratio|null; attachments: readonly Slot[];
  previewDigest: string; receipts: readonly Receipt[]; approval?: string; stopReason?: Reason;
}
export type Operation = {creationKey: string; requestId: string} &
  ({action:'apply'; approval:string} | {action:'undo'; receiptId:string});
export type Outcome = {creationKey:string; requestId:string} & (
  {state:'applied'|'undone'; receiptId:string; draftRevision:string} |
  {state:'blocked'|'expired'|'unknown'; reason:Reason; pending?:boolean}
);
export interface PortraitLookAPI {
  open(): Promise<{schema:1; readOnly:boolean; context:Context; operations:readonly ('open'|'inspect'|'dispatch'|'check')[]; creationKey:string; pending:readonly {creationKey:string; requestId:string; action:'apply'|'undo'}[]; capabilities:readonly Owner[]; looks:readonly LookSummary[]; stopReason?:Reason}>;
  inspect(choice:InspectChoice): Promise<Inspection>;
  dispatch(operation:Operation): Promise<Outcome>;
  check(creationKey:string,requestId:string): Promise<Outcome>;
}
/** 后台专用。已有 job.create 返回 Job[]；界面没有传入或编辑 FrozenLook 的能力。 */
export interface LookEnqueueBinding { schema:1; creationKey:string; expectedDraftRevision:string; expectedPreviewDigest:string }
/** Preview accepts the normal workbench request. A confirming client sends just the binding and that request. */
export type LookGenerationMessage =
 | {op:'portraitLook.generationPreview';schema:1;request:import('./types').CreateRequest}
 | {op:'job.create';lookBinding:LookEnqueueBinding;request:import('./types').CreateRequest};
export interface LookGenerationPreview { binding:LookEnqueueBinding; frozen:FrozenLook }
export interface FrozenLook {
  schema: 1; required: readonly ['portrait-look.v1']; creationKey: string; draftRevision: string;
  look: Ref; shot: Ref; person: NonNullable<Context['person']>; receiptIds: readonly string[];
  owners: readonly OwnerRef[]; adopted: readonly {effectiveKey:string; value:Value|null; owner:OwnerRef; sourceLook:Ref; lookTitle:string; parameterName:string; mode:Mode; receiptId:string}[];
  attachments: readonly (Slot & {contentSha256:string})[]; ratio: Ratio; mode: Mode|'mixed'; full: string; short: string; selectedText: string; selectedTextDigest: string; channelText: string;
  provider: 'codex'|'chatgpt'|'evolink'; adoptedPalette?: Ref;
}
