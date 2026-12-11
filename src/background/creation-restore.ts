import type {DraftBinding, DraftChange, DraftReceipt, DraftTarget} from '../shared/draft-target';
import {draftSignature} from '../shared/draft-comparison';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {renderTemplate,validateTemplate} from '../shared/domain';
import {sha256} from '../shared/sha256';
import type {
  CreationRestoreRequest, FrozenRecipePreview, FrozenRecipeReceipt, FrozenTextIdentity, FrozenTextReceipt, FrozenTextSection, FrozenTextSource,
} from '../shared/creation-restore';
import type {AssetMeta, Creation, Job, Template} from '../shared/types';
import {seriesFinalCreationVersion} from './series-final';
import type {DraftTargets} from './draft-targets';
import type {Store} from './store';

const receiptKey = (id: string) => 'creationRestore:v1:' + id;
const recipeReceiptKey = (id: string) => 'creationFrozenRecipe:v1:' + id;
type Writes = Parameters<Store['write']>[0];
export class CreationRestoreError extends Error {
  constructor(readonly code:string, message:string) {super(message);}
}

function denied(): never {
  throw new CreationRestoreError('CREATION_SOURCE_UNAVAILABLE','作品已不可读取或冻结版本已变化');
}
const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const validHash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const same = (a: unknown, b: unknown) => draftSignature(a) === draftSignature(b);
interface SavedRestore {
  requestSignature: string;
  receipt: FrozenTextReceipt;
}
interface SavedRecipe {
  requestSignature: string;
  receipt: FrozenRecipeReceipt;
}
type RecipeRequest = Extract<CreationRestoreRequest, {op: 'recipe-preview'|'recipe-save'|'recipe-check'}>;

function recipeConflict(): never {
  throw new CreationRestoreError('CREATION_RECIPE_CONFLICT','作品方案预览或原操作号已变化，请重新核对');
}

async function recipeRequest(db: Store, request: RecipeRequest, document: string) {
  if (!request.source || !validHash(request.source.version)) return denied();
  const {source, creation, guards} = await artifact(db, request.source.creationId);
  const identity = {creationId: source.creationId, version: source.version};
  const selected = source.sections.find(item => item.id === request.section);
  if (!selected || !same(identity, request.source)) return denied();
  const receiptId = request.op === 'recipe-preview' ? '' : recipeReceiptKey(request.operationId);
  if (request.op !== 'recipe-preview' && !id(request.operationId)) return denied();
  const receiptFrom = (row: {value: unknown}|undefined) => {
    const saved = row?.value as SavedRecipe | undefined;
    return saved && saved.receipt.section === selected.id && same(saved.receipt.source, identity) ? saved : undefined;
  };
  if (request.op === 'recipe-check') return receiptFrom(await db.get('meta',receiptId))?.receipt ?? null;
  if (typeof request.name !== 'string' || !request.name.trim() || request.name.trim().length > 80)
    throw new Error('请填写 1–80 个字的方案名称');
  const name = request.name.trim();
  const ratio = creation.snapshot.ratio;
  const now = Date.now();
  const recipe: Template = {id: crypto.randomUUID(), kind:'generation', name, ratio, mode:'prompt', count:1,
    batch:'variants', identityStrategy:'none', isDefault:false, version:1, sortOrder:now, createdAt:now, updatedAt:now,
    category:'作品正文', description:'取自作品 '+source.creationId+' · 冻结版本 '+source.version+' · '+(selected.id==='panel'?'面板正文':'配方正文'),
    instruction:selected.text, preserve:[], change:[], variables:[]};
  validateTemplate(recipe);
  try {
    if (renderTemplate(recipe,{}) !== selected.text) throw new Error('变更了原文');
  } catch {
    throw new CreationRestoreError('CREATION_RECIPE_UNMAPPED','冻结正文中有未解释的方案变量，请保留原作品正文');
  }
  const digest = await sha256(new TextEncoder().encode(draftSignature([document,identity,selected.id,name,ratio,selected.text])!));
  if (request.op === 'recipe-preview')
    return {source:identity,section:selected.id,name,ratio,instruction:selected.text,digest} satisfies FrozenRecipePreview;
  const expected = draftSignature(request)!;
  const past = await db.get('meta',receiptId);
  if (past) {
    const saved = receiptFrom(past);
    if (saved?.requestSignature!==expected) return recipeConflict();
    return saved.receipt;
  }
  if (request.digest !== digest) return recipeConflict();
  const receipt: FrozenRecipeReceipt = {source:identity,section:selected.id,operationId:request.operationId,
    recipeId:recipe.id,name,version:recipe.version};
  let known: FrozenRecipeReceipt|undefined;
  await db.write([...guards,
    {table:'meta',id:receiptId,update:row=>{
      if (row) {
        const original = receiptFrom(row);
        if (original?.requestSignature!==expected) return recipeConflict();
        known=original.receipt;
        return;
      }
      return {id:receiptId,value:{requestSignature:expected,receipt} satisfies SavedRecipe};
    }},
    {table:'templates',id:recipe.id,update:row=>{
      if(known)return;
      if(row)return recipeConflict();
      return recipe;
    }},
  ],true);
  return known??receipt;
}

async function artifact(db: Store, creationId: string) {
  if (!id(creationId)) return denied();
  const creation = await db.get('creations', creationId);
  if (!creation?.snapshot) return denied();
  const {assetId, jobId} = creation;
  const [job, asset, image] = await Promise.all([db.get('jobs', jobId), db.get('assets', assetId), db.get('images', assetId)]);
  const visible = (row: AssetMeta | undefined) => row && row.kind === 'result' && row.creationId === creationId &&
    row.deletedAt === undefined && !isClassifiedAsset(row);
  const finished = (row: Job | undefined) => row?.status === 'done' &&
    (row.kind === 'generate' || row.kind === 'quick') && row.resultIds?.includes(assetId);
  if (!visible(asset) || !finished(job) || !image?.blob?.size) return denied();
  const guards: Writes = [
    {table: 'creations', id: creationId, update: (row: Creation | undefined) => { if (!same(row, creation)) denied(); }},
    {table: 'jobs', id: jobId, update: (row: Job | undefined) => { if (!finished(row)) denied(); }},
    {table: 'assets', id: assetId, update: (row: AssetMeta | undefined) => { if (!visible(row)) denied(); }},
    {table: 'images', id: assetId, update: (row: {blob?: Blob} | undefined) => { if (!row?.blob?.size) denied(); }},
  ];
  const sections: FrozenTextSource['sections'] = [];
  const snapshot = creation.snapshot;
  if (snapshot.panelPrompt?.trim() && snapshot.inputs?.includePanelPrompt === true) sections.push({id: 'panel', text: snapshot.panelPrompt});
  if (snapshot.prompt?.trim() && snapshot.inputs?.recipe === true) sections.push({id: 'prompt', text: snapshot.prompt});
  const source: FrozenTextSource = {creationId, version: await seriesFinalCreationVersion(creation), sections,
    ...(creation.actualReferenceIds ? {archivedReferenceCount: creation.actualReferenceIds.length} : {})};
  return {source, creation, guards};
}

function validateTarget(target: DraftTarget, source: Creation) {
  if (target.scope.kind === 'single') return;
  const frozen = source.snapshot.storyboard;
  if (target.scope.kind === 'seriesShot' && frozen?.planId === target.scope.planId &&
      frozen.shot.id === target.scope.shotId) return;
  throw new CreationRestoreError('CREATION_TARGET_UNMAPPED','该作品的正文只能还原到单张或原计划的同一单镜');
}

function boundReceipt(receipt: FrozenTextReceipt | undefined,
                      request: {source: FrozenTextIdentity; section: FrozenTextSection; target: DraftTarget}) {
  return receipt && same(receipt.source, request.source) && receipt.section === request.section &&
    receipt.draft.draftId === request.target.draftId && same(receipt.draft.scope, request.target.scope) ? receipt : undefined;
}

/** Source guards and the restore receipt execute within the original P06 confirmation transaction. */
export class CreationRestore {
  constructor(private db: Store, private drafts: DraftTargets) {}

  async handle(input: unknown, document: string, visit = this.drafts.capture(document)) {
    const request = input as CreationRestoreRequest | null;
    if (!request || typeof request !== 'object') return denied();
    if (request.op === 'read') return (await artifact(this.db, request.creationId)).source;
    if (request.op === 'recipe-preview' || request.op === 'recipe-save' || request.op === 'recipe-check')
      return recipeRequest(this.db,request,document);
    if (request.op === 'cancel') {
      if (!id(request.previewId)) return denied();
      this.drafts.cancelPreview(document, request.previewId);
      return true;
    }
    if (!['preview', 'preview-undo', 'confirm', 'check'].includes(request.op) ||
        !request.source || !validHash(request.source.version) || !request.target?.scope) return denied();
    const {source, creation, guards} = await artifact(this.db, request.source.creationId);
    const identity = {creationId: source.creationId, version: source.version};
    const selected = source.sections.find(section => section.id === request.section);
    if (!same(identity, request.source) || !selected) return denied();
    validateTarget(request.target, creation);
    const view = await this.drafts.inspectSelected(request.target, document, visit);
    visit();
    const lookup = async (operationId: string) => {
      if (!id(operationId)) return denied();
      const row = await this.db.get('meta', receiptKey(operationId));
      const stored = row?.value as SavedRestore | undefined;
      return stored && boundReceipt(stored.receipt, request) ? stored : undefined;
    };
    if (request.op === 'check') return (await lookup(request.operationId))?.receipt ?? null;
    const owner = 'creationRestore:' + source.creationId + ':' + source.version + ':' + request.section;
    const target = request.target as DraftBinding;
    if (request.op === 'confirm') {
      const prior = await lookup(request.operationId);
      if (prior) {
        if (prior.requestSignature !== draftSignature(request))
          throw new CreationRestoreError('OPERATION_USED','原操作号已用于不同确认');
        return prior.receipt;
      }
    }
    if (target.draftRevision !== view.draftRevision)
      throw new CreationRestoreError('STALE_DRAFT','目标草稿已变化，请重新预览');
    if (request.op === 'preview' || request.op === 'preview-undo') {
      let change: DraftChange;
      if (request.op === 'preview-undo') {
        const old = request.undoOf ? (await lookup(request.undoOf))?.receipt : undefined;
        if (!old || old.draft.kind !== 'confirm') return denied();
        change = {kind: 'undo', originalOperationId: old.draft.operationId};
      } else {
        if (view.locked || view.editor?.clearIntent || view.editor?.mode === 'fullText' || view.editor?.participates === false)
          throw new CreationRestoreError('CREATION_TARGET_PROTECTED','目标正文已锁定、清空、排除或处于全文模式，请先在原草稿核对');
        change = {kind: 'paragraph', intent: {action: 'insert', text: selected.text}};
      }
      const preview = await this.drafts.preview(target, change, document, visit, undefined, owner);
      return {source: identity, section: request.section, target, before: preview.before, after: preview.after,
        previewId: preview.previewId, previewDigest: preview.previewDigest};
    }
    if (request.op !== 'confirm' || !id(request.previewId) || !validHash(request.previewDigest) ||
        !id(request.operationId)) return denied();
    const requestSignature = draftSignature(request)!;
    const receiptFor = (draft: DraftReceipt): FrozenTextReceipt => ({source: identity, section: request.section, draft});
    const draft = await this.drafts.confirm(target, request.previewId, request.previewDigest, request.operationId,
      document, visit, {owner, writes: receipt => [
        ...guards,
        {table: 'meta', id: receiptKey(request.operationId), update: row => {
          if (row) throw new CreationRestoreError('OPERATION_USED','原操作号已使用');
          return {id: receiptKey(request.operationId), value: {requestSignature, receipt: receiptFor(receipt)} satisfies SavedRestore};
        }},
      ]});
    return receiptFor(draft);
  }
}
