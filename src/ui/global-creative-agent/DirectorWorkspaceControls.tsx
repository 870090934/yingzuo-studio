import {useEffect, useRef, useState} from 'react';
import {
  directorWorkspaceOperation, type DirectorConversationView, type DirectorProjectScope,
  type DirectorWorkspaceReceipt, type DirectorWorkspaceRequest, type DirectorWorkspaceView,
} from '../../shared/director-workspace';
import {rpc} from '../api';

type Mutation = Extract<DirectorWorkspaceRequest, {operationId: string}> & {op: Exclude<DirectorWorkspaceRequest['op'], 'check'>};
type Selection = {projectId: DirectorProjectScope; conversationId?: string};
interface PendingOperation {projectId: DirectorProjectScope; operationId: string}

const call = <T,>(request: DirectorWorkspaceRequest) => rpc<T>(directorWorkspaceOperation, {request});
const message = (error: unknown) => error instanceof Error ? error.message : '本地导演记录无法读取';
const recoveryKey = 'yingzuo.director.pending-operation';

function readPending(): PendingOperation | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(recoveryKey) ?? 'null') as PendingOperation | null;
    const id = /^[a-zA-Z0-9_-]{1,100}$/;
    return value && id.test(value.operationId) &&
      (value.projectId === null || typeof value.projectId === 'string' && id.test(value.projectId))
      ? value : undefined;
  } catch { return undefined; }
}

export function useDirectorWorkspace(clearRuntime: () => void,initial?:()=>Selection) {
  const [selection, setSelection] = useState<Selection>(initial??{projectId: null});
  const [view, setView] = useState<DirectorWorkspaceView>();
  const [history, setHistory] = useState<DirectorConversationView>();
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(readPending);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const selected = useRef(selection);
  const current = useRef<DirectorConversationView | undefined>(undefined);
  const pendingOperation = useRef(pending);
  const writeInFlight = useRef(false);

  async function reload(next = selected.current) {
    const [summary, conversation] = await Promise.all([
      call<DirectorWorkspaceView>({op: 'list', projectId: next.projectId}),
      next.conversationId ? call<DirectorConversationView>({op: 'read', projectId: next.projectId, conversationId: next.conversationId}) : undefined,
    ]);
    if (selected.current !== next) return;
    setView(summary);
    current.current = conversation;
    setHistory(conversation);
  }

  useEffect(() => {
    if (!loaded) return;
    const snapshot = selected.current;
    void reload(snapshot).catch(error => {
      if (selected.current === snapshot) setNotice(message(error));
    });
  }, [selection, loaded]);

  function select(next: Selection) {
    selected.current = next;
    current.current = undefined;
    setHistory(undefined);
    setNotice('');
    setSelection(next);
    clearRuntime();
  }

  async function write(request: Mutation, projectId: DirectorProjectScope): Promise<DirectorWorkspaceReceipt> {
    if (pendingOperation.current || writeInFlight.current) throw new Error('请先核对上一次导演操作的原号');
    const recovery = {projectId, operationId: request.operationId};
    sessionStorage.setItem(recoveryKey, JSON.stringify(recovery));
    writeInFlight.current = true;
    try {
      const result = await call<DirectorWorkspaceReceipt>(request);
      sessionStorage.removeItem(recoveryKey);
      return result;
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? String(error.code) : '';
      if (code.startsWith('DIRECTOR_') || message(error) === 'DRAFT_TRANSACTION_ROLLED_BACK') {
        sessionStorage.removeItem(recoveryKey);
        throw error;
      }
      pendingOperation.current = recovery;
      setPending(recovery);
      throw new Error('导演操作结果待核对，请查询原号。');
    } finally { writeInFlight.current = false; }
  }

  async function act(request: Mutation, after?: (receipt: DirectorWorkspaceReceipt) => void) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      const receipt = await write(request, request.op === 'create-project' ? null : request.projectId);
      after?.(receipt);
      await reload();
    } catch (error) {
      setNotice(message(error));
    } finally { setBusy(false); }
  }

  async function check() {
    const original = pendingOperation.current;
    if (!original || busy) return;
    setBusy(true);
    try {
      const result = await call<DirectorWorkspaceReceipt | null>({op: 'check', ...original});
      if (!result) {
        setNotice('原号暂无回执，尚不能确认结果。');
        return;
      }
      pendingOperation.current = undefined;
      setPending(undefined);
      sessionStorage.removeItem(recoveryKey);
      setNotice('已核对原操作。');
      const active = selected.current;
      if (result.action === 'delete-conversation' && result.entityId === active.conversationId) {
        select({projectId: active.projectId});
      }
      await reload();
    } catch (error) { setNotice(message(error)); }
    finally { setBusy(false); }
  }

  async function archive(role: 'user' | 'assistant', text: string, selectedVisit = selected.current) {
    if (!selectedVisit.conversationId || selectedVisit !== selected.current) return;
    const snapshot = current.current;
    if (snapshot?.conversation.id !== selectedVisit.conversationId) throw new Error('请先读取原对话，再继续记录消息');
    try {
      await write({op: 'append', projectId: selectedVisit.projectId, conversationId: selectedVisit.conversationId,
        expectedRevision: snapshot.conversation.revision, role, text, operationId: crypto.randomUUID()}, selectedVisit.projectId);
      await reload(selectedVisit);
    } catch (error) {
      if (selectedVisit === selected.current) setNotice(message(error));
      throw error;
    }
  }

  return {selection, selected, view: view?.projectId === selection.projectId ? view : undefined,
    history, notice, pending, busy, enable: () => setLoaded(true), select, act, check, archive,reload};
}

export function DirectorWorkspaceControls({workspace}: {workspace: ReturnType<typeof useDirectorWorkspace>}) {
  const [projectName, setProjectName] = useState('');
  const [conversationTitle, setConversationTitle] = useState('');
  const [deleting, setDeleting] = useState<string>();
  const {view, history, selection, notice, pending, busy} = workspace;
  const operationId = () => crypto.randomUUID();
  const disabled = busy || !!pending;
  const preference = view?.preferences.items.find(item => item.key === 'detail');
  return <details>
    <summary>本地项目与历史对话</summary>
    {view && <div className="creative-agent-composer">
      <label>导演项目 <select value={selection.projectId ?? ''} disabled={disabled} onChange={event => {
        setDeleting(undefined);
        workspace.select({projectId: event.target.value || null});
      }}>
        <option value="">未归类</option>
        {view.projects.map(project => <option key={project.id} value={project.id}>{project.name} · {project.id.slice(0, 6)}</option>)}
      </select></label>
      <form onSubmit={event => {
        event.preventDefault();
        const name = projectName.trim();
        if (!name || disabled) return;
        void workspace.act({op: 'create-project', name, operationId: operationId()}, receipt => {
          if (receipt.entityId) workspace.select({projectId: receipt.entityId});
          setProjectName('');
        });
      }}>
        <label>项目名称 <input value={projectName} maxLength={80} onChange={event => setProjectName(event.target.value)}/></label>
        <button type="submit" disabled={disabled || !projectName.trim()}>新建项目</button>
      </form>
      <label>本地对话 <select value={selection.conversationId ?? ''} disabled={disabled} onChange={event => {
        setDeleting(undefined);
        workspace.select({projectId: selection.projectId, conversationId: event.target.value || undefined});
      }}>
        <option value="">临时对话</option>
        {view.conversations.map(conversation => <option key={conversation.id} value={conversation.id}>
          {conversation.title} · {conversation.id.slice(0, 6)}
        </option>)}
      </select></label>
      <form onSubmit={event => {
        event.preventDefault();
        const title = conversationTitle.trim();
        if (!title || disabled) return;
        void workspace.act({op: 'create-conversation', projectId: selection.projectId, title, operationId: operationId()}, receipt => {
          workspace.select({projectId: selection.projectId, conversationId: receipt.entityId});
          setConversationTitle('');
        });
      }}>
        <label>对话名称 <input value={conversationTitle} maxLength={100} onChange={event => setConversationTitle(event.target.value)}/></label>
        <button type="submit" disabled={disabled || !conversationTitle.trim()}>新建对话</button>
      </form>
      {history && <details>
        <summary>读取已保存消息（{history.messages.length}）</summary>
        <ol>{history.messages.map(item => <li key={item.id}><strong>{item.role === 'user' ? '你' : '创作助手'}</strong> {item.text}</li>)}</ol>
        {deleting === history.conversation.id ? <div>
          <p>删除这份本地对话会清除其消息。</p>
          <button type="button" disabled={disabled} onClick={() => void workspace.act({op: 'delete-conversation',
            projectId: selection.projectId, conversationId: history.conversation.id,
            expectedRevision: history.conversation.revision, operationId: operationId()}, () => {
            workspace.select({projectId: selection.projectId});
            setDeleting(undefined);
          })}>确认删除对话</button>
          <button type="button" onClick={() => setDeleting(undefined)}>取消</button>
        </div> : <button type="button" disabled={disabled} onClick={() => setDeleting(history.conversation.id)}>删除此对话</button>}
      </details>}
      <details>
        <summary>长期偏好</summary>
        <p>当前范围的回复详略记录为 {preference?.value === 'detailed' ? '详细' : preference ? '简洁' : '未设置'}。</p>
        {(['concise', 'detailed'] as const).map(value => <button key={value} type="button" disabled={disabled}
          onClick={() => void workspace.act({op: 'set-preference', projectId: selection.projectId, expectedRevision: view.preferences.revision,
            preference: {key: 'detail', value}, confirmed: true, operationId: operationId()})}>
          记为{value === 'detailed' ? '详细' : '简洁'}</button>)}
        <button type="button" disabled={disabled || !preference} onClick={() => void workspace.act({op: 'clear-preference',
          projectId: selection.projectId, expectedRevision: view.preferences.revision, key: 'detail', confirmed: true,
          operationId: operationId()})}>撤回此偏好</button>
      </details>
    </div>}
    {notice && <p role="status">{notice}</p>}
    {pending && <button type="button" disabled={busy} onClick={() => void workspace.check()}>查询导演操作原号 {pending.operationId.slice(0, 8)}</button>}
  </details>;
}
