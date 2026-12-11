import type {CreateRequest,Snapshot} from '../shared/types';
import type {FrozenLook,LookEnqueueBinding,LookGenerationPreview} from '../shared/portrait-look';
import {generationEnvelope} from '../shared/generation-envelope';
import {generationPrompt,snapshotReferences} from '../shared/domain';
import {normalizeGenerationInputs} from '../shared/preparation';
import {LookDraft,lookDraftId,same,type Ledger} from './look-draft';
import {digest} from './look-owners';
import {readLookContext} from './look-context';
import {inspectLook} from './portrait-look';
import {guardedReader} from './look-write';
import {committedCompilerRef} from './look-receipt-compat';
import {sha256} from './images';
import {freezeAutomaticReferenceRatio} from './reference-ratio';
import type {Store} from './store';

const stale=()=>{throw Error('人像风格、草稿或参考已变化，请重新预览本次生成');};
type Guards=Parameters<Store['write']>[0];
export interface LookPlan {preview:LookGenerationPreview;snapshot:Snapshot;guards:Guards}

// Recompute from the authoritative saved draft and the explicit workbench controls.
// The same plan is used for display and for the queue transaction.
export async function planLookGeneration(repo:LookDraft,request:CreateRequest):Promise<LookPlan|null>{
 const state=await repo.current();
 if(!state)return null;
 const active=Object.entries(state.keys).filter(([,v])=>v.origin?.kind==='look');
 if(!active.length)return null;
 const q=state.prefs.quick, draft=state.draft, mode=request.mode??q.mode;
 if(request.kind!=='generate'||request.storyboard!==undefined||request.parentCreationId||request.operation==='edit'||request.templateOverride||request.templateId||
    (request.count??q.count)!==1||(request.batch??q.batch)!=='variants')
  throw Error('已采用的人像风格仅支持工作台普通单张生成');
 const inputs=normalizeGenerationInputs(request.inputs,mode);
 const expected=normalizeGenerationInputs(draft.inputs??q.inputs,mode);
 const panel=inputs.generationRecipeId&&!inputs.includePanelPrompt?'':draft.prompt?.trim()??'';
 if(!same(inputs,expected)||request.sourceId!==draft.sourceId||(request.prompt?.trim()??'')!==panel||
    (request.characterId??q.characterId)!==q.characterId)stale();
 const guards:Guards=[];
 const reader=guardedReader(repo.db,guards);
 const host=await readLookContext(reader,{get:async()=>({...state})},state,request);
 const snapshot=host.snapshot&&{...host.snapshot},person=host.context.person;
 if(!snapshot||!person||host.stopReason)throw Error(host.stopReason?.message??'人物已变化，请重新预览');
 const requestedRatio=request.ratio??q.ratio;
 if(requestedRatio!=='auto'&&snapshot.ratio!==requestedRatio)throw Error('工作台画幅与镜头参数的派生画幅不同，请先统一画幅');
 await freezeAutomaticReferenceRatio(reader,snapshot);
 const generationHost={...host,resolvedReferenceRatio:snapshot.ratio};
 const adopted:FrozenLook['adopted'][number][]=[],entries=state.journal.filter(e=>active.some(([,k])=>k.origin?.kind==='look'&&k.origin.receiptId===e.receipt.id));
 const latest=entries.at(-1);if(!latest)return stale();
 const views=new Map<string,Awaited<ReturnType<typeof inspectLook>>>();
 for(const entry of entries){
  const ref=await committedCompilerRef(state,host,entry,'generate');
  if(!ref)throw Error('原采用回执与当前风格或专业设置不一致，请重新核对');
  const token=JSON.stringify([entry.receipt.look.id,entry.receipt.look.revision]);
  if(!views.has(token))views.set(token,await inspectLook(generationHost,{creationKey:state.creationKey,look:ref,mode:entry.receipt.mode,picked:[]}));
 }
 const view=views.get(JSON.stringify([latest.receipt.look.id,latest.receipt.look.revision]))!;
 if(view.taskRatio!==snapshot.ratio&&!view.stopReason)throw Error('预览派生画幅与任务不一致，请重新检查镜头设置');
 if(view.stopReason||view.bodyState!=='current')throw Error(view.stopReason?.message??'当前正文无法编译');
 for(const [key,k] of active){
  const entry=entries.find(e=>k.origin?.kind==='look'&&k.origin.receiptId===e.receipt.id);
  const row=entry?.receipt.writes.find(w=>w.difference.effectiveKey===key)?.difference;
  const value=view.effective.find(v=>v.effectiveKey===key)?.value;
  const owner=host.context.owners.find(o=>o.owner===k.owner);
  if(!entry||!row?.after||!value||!owner||value.digest!==row.after.digest||
     entry.contextEpoch!==state.epoch||!same(entry.receipt.card,person.card)||
     entry.confirmed?.ownerRefs.find(o=>o.owner===k.owner)?.libraryDigest!==owner.libraryDigest)return stale();
  const source=views.get(JSON.stringify([entry.receipt.look.id,entry.receipt.look.revision]))!;
  if(source.stopReason)throw Error(source.stopReason.message);
  const issue=source.differences.find(d=>d.effectiveKey===key)?.reason;
  if(issue)throw Error(issue.message);
  adopted.push({effectiveKey:key,value,owner,sourceLook:entry.receipt.look,lookTitle:entry.receipt.lookTitle,parameterName:row.name,mode:entry.receipt.mode,receiptId:entry.receipt.id});
 }
 const selectedText=generationPrompt(snapshot), selectedMode=selectedText===view.full&&selectedText===view.short?
  latest.receipt.mode:selectedText===view.full?'full':selectedText===view.short?'short':'mixed';
 const attachments:FrozenLook['attachments'][number][]=[];
 for(const slot of host.context.references){
  const image=await repo.db.get('images',slot.asset.id);
  if(!image)throw Error('已选参考图不在资料库中，请重新选择');
  attachments.push({...slot,contentSha256:await sha256(new Uint8Array(await image.blob.arrayBuffer()))});
 }
 const frozen:FrozenLook={schema:1,required:['portrait-look.v1'],creationKey:state.creationKey,draftRevision:String(state.revision),
  look:latest.receipt.look,shot:host.context.shot,person,receiptIds:entries.map(e=>e.receipt.id),owners:host.context.owners,
  adopted,attachments,ratio:snapshot.ratio,mode:selectedMode,full:view.full,short:view.short,
  selectedText,selectedTextDigest:await sha256(new TextEncoder().encode(selectedText)),provider:snapshot.provider??'codex',
  channelText:generationEnvelope(snapshot.provider,selectedText,attachments.map(a=>({role:a.role==='identity'?'identity':'source'})),snapshot.ratio)};
 const palette=snapshot.inputs?.parameters?.find(b=>b.id==='photographic_color')?.adoptedPalette;
 if(palette)frozen.adoptedPalette={id:palette.assetId,revision:String(palette.revision)};
 const binding:LookEnqueueBinding={schema:1,creationKey:state.creationKey,expectedDraftRevision:String(state.revision),
  expectedPreviewDigest:await digest([host.context.basis,frozen,snapshot])};
 guards.push({table:'meta',id:lookDraftId,update:row=>{
  const live=row?.value as Ledger|undefined;
  if(live?.creationKey!==state.creationKey||live?.epoch!==state.epoch||live?.revision!==state.revision)stale();
 }});
 snapshot.frozenLook=frozen;
 return {preview:{binding,frozen},snapshot,guards};
}

export async function verifyFrozenSend(snapshot:Snapshot,prompt:string){
 const f=snapshot.frozenLook;if(!f)return;
 if(f.schema!==1||f.selectedText!==prompt||await sha256(new TextEncoder().encode(prompt))!==f.selectedTextDigest||
    snapshot.ratio!==f.ratio||(snapshot.provider??'codex')!==f.provider||
    f.attachments.some((a,i)=>a.index!==i+1||a.channel!==f.provider)||
    !same(f.attachments.map(a=>a.asset.id),snapshotReferences(snapshot))||
    snapshot.identity?.cardId!==f.person.card.id)
  throw Error('人像风格任务快照与发送参数不一致，请重新预览生成');
}

// Read all immutable Blob handles before the first upload. Replacements under the same
// asset ID cannot silently change a queued task or its retry.
export async function frozenImageBlobs(db:Store,frozen:FrozenLook){
 const blobs:Blob[]=[];
 for(const slot of frozen.attachments){
  const image=await db.get('images',slot.asset.id);
  if(!image||await sha256(new Uint8Array(await image.blob.arrayBuffer()))!==slot.contentSha256)
   throw Error('冻结参考图内容已变更或缺失，请重新预览');
  blobs.push(image.blob);
 }
 return blobs;
}
