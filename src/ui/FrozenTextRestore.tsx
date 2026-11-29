import {useEffect, useRef, useState} from 'react';
import {
  creationRestoreOperation, type CreationRestoreRequest, type FrozenTextIdentity, type FrozenTextPreview,
  type FrozenTextReceipt, type FrozenTextSection, type FrozenTextSource,
} from '../shared/creation-restore';
import {draftSignature} from '../shared/draft-comparison';
import type {DraftBinding, DraftTarget, DraftView} from '../shared/draft-target';
import {rpc} from './api';
import {FrozenRecipeSave} from './FrozenRecipeSave';

type Choice = DraftTarget & {name: string};
type Confirmation = Extract<CreationRestoreRequest, {op: 'confirm'}>;
const restore = <T,>(request: CreationRestoreRequest) => rpc<T>(creationRestoreOperation, {request});
const draft = <T,>(request: Record<string, unknown>) => rpc<T>('draft.target', {request});
const message = (reason: unknown) => reason instanceof Error ? reason.message : '无法核对作品冻结正文';

export function FrozenTextRestore({creationId, shot}: {creationId: string; shot?: {planId: string; shotId: string}}) {
  const key = 'yingzuo.creation.restore.pending.' + creationId;
  const [source, setSource] = useState<FrozenTextSource>();
  const [choices, setChoices] = useState<Choice[]>([]);
  const [section, setSection] = useState<FrozenTextSection>();
  const [target, setTarget] = useState<DraftTarget>();
  const [preview, setPreview] = useState<FrozenTextPreview>();
  const [receipt, setReceipt] = useState<FrozenTextReceipt>();
  const [pending, setPending] = useState<Confirmation | undefined>(() => {
    try {
      const record = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Confirmation | null;
      if (record?.op === 'confirm' && record.source?.creationId === creationId) return record;
    } catch { /* A closed local view does not confer access to the receipt. */ }
  });
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<object | undefined>(undefined);
  const livePreview = useRef<FrozenTextPreview | undefined>(undefined);

  useEffect(() => () => {
    active.current = undefined;
    const current = livePreview.current;
    if (current) void restore({op: 'cancel', previewId: current.previewId}).catch(() => {});
  }, []);

  async function run(operation: (visit: object) => Promise<void>) {
    if (active.current) return;
    const visit = {};
    active.current = visit;
    setBusy(true);
    setNotice('');
    try { await operation(visit); }
    catch (reason) { if (active.current === visit) setNotice(message(reason)); }
    finally {
      if (active.current === visit) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }

  function discard() {
    const current = livePreview.current;
    livePreview.current = undefined;
    setPreview(undefined);
    if (current) void restore({op: 'cancel', previewId: current.previewId}).catch(() => {});
  }

  function open() {
    void run(async visit => {
      const [result, options] = await Promise.all([restore<FrozenTextSource>({op: 'read', creationId}), draft<Choice[]>({op: 'list'})]);
      if (active.current !== visit) return;
      setSource(result);
      const allowed = options.filter(option => option.scope.kind === 'single' ||
        shot && option.scope.kind === 'seriesGlobal' && option.scope.planId === shot.planId);
      setChoices(allowed);
      if (pending) {
        setTarget(pending.target);
        setSection(pending.section);
      }
    });
  }

  function chooseTarget(id: string) {
    discard();
    setReceipt(undefined);
    const option = choices.find(item => item.draftId === id);
    if (!option) { setTarget(undefined); return; }
    const scope = option.scope.kind === 'seriesGlobal' && shot
      ? {...option.scope, kind: 'seriesShot' as const, shotId: shot.shotId} : option.scope;
    setTarget({draftId: option.draftId, scope});
  }

  async function plan(action: 'preview' | 'preview-undo', undoOf?: string) {
    if (!source || !target || !section || pending) return;
    discard();
    await run(async visit => {
      const selected: FrozenTextIdentity = {creationId: source.creationId, version: source.version};
      const current = await draft<DraftView>({op: 'read', target});
      if (active.current !== visit) return;
      const binding: DraftBinding = {draftId: current.draftId, scope: current.scope, draftRevision: current.draftRevision};
      const result = await restore<FrozenTextPreview>({op: action, target: binding, source: selected, section, undoOf});
      if (active.current !== visit) {
        void restore({op: 'cancel', previewId: result.previewId}).catch(() => {});
        return;
      }
      livePreview.current = result;
      setPreview(result);
    });
  }

  function clear(original: Confirmation) {
    try {
      const current = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Confirmation | null;
      if (current?.operationId === original.operationId) sessionStorage.removeItem(key);
    } catch { /* Keep the current mounted operation state accurate. */ }
    setPending(undefined);
  }

  function confirm() {
    if (!preview || pending) return;
    const request: Confirmation = {op: 'confirm', source: preview.source, section: preview.section,
      target: preview.target, previewId: preview.previewId, previewDigest: preview.previewDigest, operationId: crypto.randomUUID()};
    void run(async visit => {
      sessionStorage.setItem(key, JSON.stringify(request));
      setPending(request);
      livePreview.current = undefined;
      setPreview(undefined);
      try {
        const result = await restore<FrozenTextReceipt>(request);
        if (active.current !== visit) return;
        if (result.draft.operationId !== request.operationId) return;
        clear(request);
        setReceipt(result);
      } catch (reason) {
        if (active.current !== visit) return;
        const code = reason instanceof Error ? ('code' in reason&&reason.code ? String(reason.code) : reason.message) : '';
        if (/^(?:CREATION_|STALE_|SCOPE_|LOCKED$|SUCCESSOR$|DENIED$|OPERATION_USED$|DRAFT_TRANSACTION_ROLLED_BACK$)/.test(code)) clear(request);
        throw reason;
      }
    });
  }

  function check() {
    if (!pending) return;
    const original = pending;
    void run(async visit => {
      const {draftId,scope} = original.target;
      const target = {draftId,scope};
      await draft<DraftView>({op: 'read', target});
      if (active.current !== visit) return;
      const result = await restore<FrozenTextReceipt | null>({op: 'check', target, source: original.source,
        section: original.section, operationId: original.operationId});
      if (active.current !== visit) return;
      if (!result) { setNotice('原号暂无回执，结果仍待核对。'); return; }
      clear(original);
      setReceipt(result);
    });
  }

  return <section aria-label="作品冻结正文恢复">
    {!source && <button type="button" disabled={busy} onClick={open}>选择还原作品正文</button>}
    {source && (source.sections.length ? <>
      <label>作品正文片段 <select value={section ?? ''} disabled={busy || !!pending} onChange={event => {
        discard();
        setReceipt(undefined);
        setSection(source.sections.find(item => item.id === event.target.value)?.id);
      }}>
        <option value="">选择片段</option>
        {source.sections.map(item => <option key={item.id} value={item.id}>{item.id === 'panel' ? '冻结的面板正文' : '冻结的配方正文'}</option>)}
      </select></label>
      {section&&<FrozenRecipeSave key={section} source={{creationId:source.creationId,version:source.version}} section={section}/>}
      <label>还原到草稿 <select value={target?.draftId ?? ''} disabled={busy || !!pending} onChange={event => chooseTarget(event.target.value)}>
        <option value="">选择目标</option>
        {choices.map(item => <option key={item.draftId} value={item.draftId}>{item.name} · {item.draftId.slice(0, 6)}</option>)}
      </select></label>
      <button type="button" disabled={busy || !!pending || !target || !section} onClick={() => void plan('preview')}>预览追加正文的差异</button>
    </> : <p>作品没有可识别的冻结正文片段，历史缺项仍为未知。</p>)}
    {preview && <section aria-label="正文恢复差异">
      <h4>原草稿正文</h4><pre className="prompt-record">{preview.before}</pre>
      <h4>确认后的正文</h4><pre className="prompt-record">{preview.after}</pre>
      <button type="button" disabled={busy} onClick={confirm}>确认此差异</button>
      <button type="button" onClick={discard}>取消恢复</button>
    </section>}
    {pending && <button type="button" disabled={busy} onClick={check}>核对正文恢复原号 {pending.operationId.slice(0, 8)}</button>}
    {receipt && <p role="status">已核对原操作 {receipt.draft.operationId.slice(0, 8)} · 草稿修订 {receipt.draft.draftRevision}
      {receipt.draft.kind === 'confirm' && target && section && <button type="button" disabled={busy || !!pending}
        onClick={() => void plan('preview-undo', receipt.draft.operationId)}>预览撤销</button>}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
