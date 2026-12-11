export const SCHEMA_VERSION = 1;
/** Local request budget; the upstream model may enforce a smaller limit. */
export const MAX_VISUAL_INPUTS = 99;
export const MAX_PROMPT_LENGTH = 32768;
export const MAX_COMPOSITION_LENGTH = 48000;
export const LOCAL_IMAGE_BYTES = 20*1024*1024;
export type Mode = 'prompt' | 'reference';
export type Provider = 'codex' | 'chatgpt' | 'evolink';
export type Ratio = '1:1' | '3:4' | '4:3' | '9:16' | '16:9' | 'auto';
export type Batch = 'variants' | 'series';
export type PreparationKind = 'reverse' | 'decompose' | 'white' | 'sketch';
export interface OtherReferenceGroup {name:string;assetIds:string[];enabled:boolean}
export interface GenerationInputs {
  otherReferences?:OtherReferenceGroup[];
  source: boolean; recipe: boolean; identity: boolean; decompose: boolean; white: boolean; sketch?: boolean; depth?: boolean;
  extraSourceIds?: string[];
  extraDecomposeIds?:string[]; extraWhiteIds?:string[]; additionalCardIds?:string[];
  usePalette?: boolean;
  useExtraPrompt?: boolean;
  generationRecipeId?: string;
  bodyTemplateId?: string;
  parameters?: import('./parameter-blocks').ParameterBlock[];
  includePanelPrompt?: boolean;
  decomposeId?: string; whiteId?: string; sketchId?: string; depthId?: string;
}
export interface WorkbenchDraft {promptEdited?:true;storyboard?:import('./storyboard').StoryboardPlan; batch?:Batch;sourceId?:string;prompt?:string;promptSourceId?:string;inputs?:GenerationInputs;outputs?:PreparationKind[];preparationJobs?:Partial<Record<'decompose'|'white'|'sketch',string>>}
export interface PreparationSnapshot {kind:PreparationKind;instruction:string;version:number;referencePolicy:'source-only'}
export interface AssetMeta {
  id: string; kind: 'source' | 'result' | 'portrait'; name: string; mime: string;
  titleEditedByUser?: boolean;
  width: number; height: number; size: number; createdAt: number;
  favorite: boolean; tags: string[]; collection: string;
  sourceUrl?: string; pageUrl?: string; deletedAt?: number; creationId?: string;
  directorDraftImage?:true;
  directorReferenceCollections?:string[];
  /** Verified destination projected for an archived classified image. */
  classifiedReferenceCollection?:string;
}
export interface Asset extends AssetMeta { blob: Blob; thumb: Blob }
export interface CardVersion { id: string; assetId: string; createdAt: number; confirmed: boolean }
export interface CharacterCard {
  id: string; name: string; tags: string[]; description: string; sourceIds: string[];
  mainSourceId: string; versions: CardVersion[]; activeVersionId?: string;
  referenceAssetIds?: string[];
  faceDesign?: import('./face-morphology').FaceDesignSource;
  createdAt: number; updatedAt: number; deletedAt?: number;
}
export type VariableType='text'|'integer'|'number'|'boolean'|'enum';
export interface TemplateVariable {
 key:string; required:boolean; defaultValue:string; type?:VariableType;
 minimum?:number; maximum?:number; maxLength?:number; values?:string[];
}
export interface FrozenVariable {
 templateId:string; templateVersion:number; definition:TemplateVariable; value:string|number|boolean|null;
}
export interface PreserveSelection { identity: string[]; reference: string[] }
export interface ModificationReference { assetId: string; instruction: string }
export interface Template {
  preparationRoutes?: import('./function-bindings').PreparationRoutes;
  photography?:{schema:1;modules:import('./photography-registry').ModuleSelection[]};
  id: string; kind: 'reverse' | 'continue' | 'generation' | 'body'; name: string; description: string; category: string;
  instruction: string; preserve: string[]; change: string[]; variables: TemplateVariable[];
  preserveFrom?: PreserveSelection;
  mode: Mode; count: number; ratio: Ratio; batch?: Batch; identityStrategy: 'inherit' | 'selected' | 'none';
  version: number; sortOrder: number; isDefault: boolean; coverAssetId?: string; createdAt: number; updatedAt: number; deletedAt?: number;
}
export interface IdentitySnapshot { cardId: string; name: string; versionId?: string; referenceIds: string[]; description: string; portraitAssetId?:string; portraitAssetIds?:string[]; sourceAssetId?:string }
export interface Snapshot {
  directorImage?:true;
  registeredPreparation?: import('./registered-preparation').PreparationFlow;
  preparationRecipe?: import('./preparation-recipe').PreparationRecipe;
  functionBinding?: import('./function-bindings').FrozenImageBinding;
  reverseMode?:'professional';
  structureAnalysis?:true;
  professionalReverse?:import('./professional-reverse').ProfessionalProfile;
  /** Local adoption binding. Never sent to a reverse channel. */
  professionalSubject?:{cardId:string;revision:number};
  editArtStyle?:import('./parameter-blocks').ParameterBlock;
  storyboard?:import('./storyboard').FrozenStoryboardShot;
  frozenLook?:import('./portrait-look').FrozenLook;
  reverseModel?:'gemini-4-neon';
  additionalIdentities?:IdentitySnapshot[];
  palette?:import('./palette').PaletteColor[];
  evolink?: import('./evolink').EvolinkOptions;
  provider?: Provider;
  inputs?: GenerationInputs;
  preparation?: PreparationSnapshot;
  generationExtraPrompt?: string;
  panelPrompt?: string;
  /** The panel contains independently authored paragraphs alongside a nonempty saved recipe. */
  independentPanelText?:true;
  bodyTemplate?: Pick<Template,'id'|'name'|'version'|'instruction'>;
  generationRecipe?: Pick<Template,'id'|'name'|'version'>&{photography?:true;photographicColor?:import('./photography-registry').ModuleSelection};
  mode: Mode; ratio: Ratio; count: number; batch: Batch; prompt: string;
  sourceId?: string; initialSourceId?: string; identity?: IdentitySnapshot;
  template?: Template; reverseTemplate?: Template; variables: Record<string,string>; typedVariables?:FrozenVariable[];
  parentCreationId?: string; preserve: string[];
  operation?: 'create' | 'edit'; preserveFrom?: PreserveSelection;
  modifications?: string; modificationReferences?: ModificationReference[];
  continuationPrompt?: string;
  faceEdit?: import('./face-morphology').FaceEdit;
  faceIdentityProtected?: true;
  /** Uses the adopted face and styling fields as scoped changes to the selected identity. */
  identityConfigurationScoped?: true;
  /** New generation snapshots use selected photos and preserve fields, without sending free-form card descriptions.
      Older snapshots omit this flag so their frozen instructions can still be compiled verbatim. */
  omitCardDescription?: true;
}
export type JobStatus = 'queued' | 'loading' | 'reversing' | 'generating' | 'done' | 'failed' | 'cancelled' | 'interrupted';
export type ProgressPhase = 'loading' | 'reversing' | 'generating' | 'saving';
export interface Job {
 execution?:import('../background/p06-history').ExecutionRecord;
 draftTarget?:import('./draft-target').DraftBinding;
 draftOperationId?:string;
  professionalResult?:import('./professional-reverse').ProfessionalResult;
  /** Bounded response for readback, including protocol errors. */
  professionalRaw?:string;
  importedArtStyle?:true;
  analysis?:import('./visual-analysis').VisualAnalysis;
  evolinkReceipt?: import('./evolink').EvolinkReceipt;
  retryOf?: string; serviceUrl?: string;
  id: string; groupId: string; kind: 'reverse' | 'generate' | 'quick' | 'character' | 'decompose' | 'white' | 'sketch';
  dependencies?: {kind:PreparationKind;jobId:string}[];
  dependenciesResolved?: boolean;
  /** Stable request key, retained when dependency outputs are bound to the snapshot. */
  preparationKey?: string;
  status: JobStatus; stage: string; snapshot: Snapshot; index: number;
  createdAt: number; updatedAt: number; reversePrompt?: string; resultIds: string[];
  nativeId?: string; nativeReverseId?: string; error?: string; hidden?: boolean; characterTargetId?: string;
  effectivePrompt?: string;
  /** Latest enqueue/retry time; old records fall back to startedAt/createdAt for display. */
  queuedAt?: number; startedAt?: number; phaseStartedAt?: number; finishedAt?: number;
  progressPhase?: ProgressPhase; waitingForService?: boolean;
  /** Remote task currently occupying the selected conversation; absent in older records. */
  waitingForTaskId?: string;
  manualReverseRetry?: boolean;
}
export interface Creation {
  id: string; assetId: string; jobId: string; createdAt: number; parentId?: string;
  snapshot: Snapshot; prompt: string; actualReferenceIds?: string[];
  effectivePrompt?: string;
  continuationPrompt?: string;
}
export interface QuickSettings {
  provider?: Provider;
  reverseProvider?: Provider;
  inputs?: GenerationInputs; outputs?: PreparationKind[];
  characterId: string; reverseTemplateId: string; mode: Mode; ratio: Ratio; count: number; batch: Batch; variables: Record<string,string>;
  preserveOptions?: PreserveSelection; preserveFrom?: PreserveSelection;
  modifications?: string; modificationReferences?: ModificationReference[];
}
export interface Preferences {
  referenceLibraries?:string[];
  functionDefaults?: import('./function-bindings').FunctionDefaults;
  reverseMode?:'legacy'|'professional';
  paletteMode?:boolean; defaultPalette?:boolean;
  structureNotes?:{label:string;value:string}[];
  favoritePalettes?:import('./palette').PaletteColor[][];
  evolink?: import('./evolink').EvolinkOptions;
  autoVisionNaming?: {
    enabled: boolean;
    model?:
      | 'gemini-4-neon-low'
      | 'gemini-4-neon-medium'
      | 'gemini-4-neon-high'
      | 'gemini-4-carbon-medium'
      | 'gemini-4-hydrogen-medium'
      | 'claude-sonnet-5-5-medium'
      | 'claude-opus-5-5-medium'
      | 'grok-4.7'
      | 'gemini-3.5-flash'
      | 'gemini-3.1-flash-lite'
      | 'gemini-2.5-flash'
      | 'gemini-2.5-pro';
  };
  preparationPrompts?: {decompose:string;white:string;sketch?:string};
  categoryRecipeOverrides?:import('./category-reverse-recipes').CategoryRecipeOverrides;
  categoryReversePrompts?:import('./category-reverse-config').CategoryPromptSettings;
  generationExtraPrompt?: string;
  generationExtraPromptAutomatic?: true;
  chatgptProjectUrl?: string;
  chatgptConversationUrl?: string;
  schema: number; quick: QuickSettings; maintenance: boolean; disabledSites: string[];
  panels: { gallery: boolean; queue: boolean }; defaultContinueId: string;
}
export interface CheckResult { at: number; status: string; error?: string }
export interface Connection {
  connected: boolean; error?: string; version?: string; protocol?: number; loggedIn?: boolean;
  codexVersion?: string; checks?: {reverse?: CheckResult; generate?: CheckResult; reference?: CheckResult};
}
export interface AppState {
  referenceDraftVersion?:string;
  lookGeneration?:{active:boolean; supported:true};
  draftReferenceAssets?:AssetMeta[];
  assets: AssetMeta[]; cards: CharacterCard[]; templates: Template[]; jobs: Job[];
  creations: Creation[]; prefs: Preferences; connection: Connection;
  draft: WorkbenchDraft;
  colorRevision?:string;
}
export interface CreateRequest {
  reverseMode?:'professional';
  editArtStyle?:import('./parameter-blocks').ParameterBlock;
  artStyleApproval?:string;
  storyboard?:import('./storyboard').StoryboardPlan;
  storyboardShotIds?:string[];
  inheritStoryboardParameters?:boolean;
  inheritSceneEffectBinding?:boolean;
  evolink?: import('./evolink').EvolinkOptions;
  provider?: Provider;
  inputs?: GenerationInputs;
  kind: Job['kind']; sourceId?: string; prompt?: string; characterId?: string;
  mode?: Mode; ratio?: Ratio; count?: number; batch?: Batch;
  templateId?: string; templateOverride?: Template; reverseTemplateId?: string;
  variables?: Record<string,string|number|boolean>; parentCreationId?: string; referenceChoice?: 'current' | 'initial';
  preserve?: string[]; forceNew?: boolean;
  operation?: 'create' | 'edit'; preserveFrom?: PreserveSelection;
  modifications?: string; modificationReferences?: ModificationReference[];
  faceEdit?: import('./face-morphology').FaceEdit;
}
export interface NativeImage { key: string; role: 'source' | 'identity' }
export interface NativeJob {
  evolinkReceipt?: import('./evolink').EvolinkReceipt;
  serviceUrl?: string;
  waitingForTaskId?: string;
  id: string; kind: 'reverse' | 'generate'; state: 'queued'|'running'|'done'|'failed'|'cancelled'|'interrupted';
  stage: string; createdAt: number; finishedAt?: number; text?: string;
  outputs?: {key:string;mime:string;size:number}[]; error?: string; inputRoles?: NativeImage[];
}
export interface RpcResult<T=unknown> { ok: boolean; data?: T; error?: string }
export type BackupScope = { type: 'all' } | { type: 'card' | 'template'; id: string };
