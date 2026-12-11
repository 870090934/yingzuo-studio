import {useCallback,useEffect,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {FileText,FolderOpen,Layers,Plus,RefreshCw,Trash2,X} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import type {DraftReceipt,DraftScope,DraftTarget,DraftView} from '../../../shared/draft-target';
import {
  draftStartupPreference,
  rememberDraftSelection,
  storeDraftStartup,
  type DraftStartupPreference,
} from '../../draft-startup';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

type DraftChoice = DraftTarget & {name: string};

const SCOPE_LABELS: Record<DraftScope['kind'], string> = {
  single: '单张',
  seriesGlobal: '系列全局',
  seriesShot: '系列单镜',
  localEdit: '局部修改',
};

export interface NextDraftsModalProps {
  state: AppState;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onResetCurrentDraft: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextDraftsModal({
  state,
  onClose,
  onRefresh,
  onResetCurrentDraft,
  onNotify,
}: NextDraftsModalProps) {
  const [startupMode, setStartupMode] = useState<DraftStartupPreference>(draftStartupPreference);
  const [choices, setChoices] = useState<DraftChoice[]>([]);
  const [selectedView, setSelectedView] = useState<DraftView>();
  const [newName, setNewName] = useState('');
  const [emptySource, setEmptySource] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingList, setLoadingList] = useState(true);

  const callTarget = useCallback(
    <T,>(op: string, args: Record<string, unknown> = {}) =>
      getTransport().rpc<T>('draft.target', {request: {op, ...args}}),
    [],
  );

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const rows = await callTarget<DraftChoice[]>('list');
      setChoices(Array.isArray(rows) ? rows : []);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '读取草稿目录失败', true);
    } finally {
      setLoadingList(false);
    }
  }, [callTarget, onNotify]);

  useEffect(() => {
    void loadList();
    return () => {
      void callTarget('close').catch(() => {});
    };
  }, [loadList, callTarget]);

  const handleSetStartup = (next: DraftStartupPreference) => {
    setStartupMode(next);
    storeDraftStartup(next);
    onNotify(
      next === 'blank'
        ? '下次打开工作台将从空白草稿开始'
        : next === 'choose'
          ? '下次打开工作台将先选择草稿'
          : '下次打开工作台将恢复上次打开的草稿',
    );
  };

  const handleSelectDraft = async (choice: DraftChoice) => {
    if (busy) return;
    setBusy(true);
    try {
      const target: DraftTarget = {draftId: choice.draftId, scope: choice.scope};
      const view = await callTarget<DraftView>('read', {target});
      setSelectedView(view);
      rememberDraftSelection({draftId: view.draftId, scope: view.scope});
      onNotify(`已切换到草稿「${view.name}」（修订 ${view.draftRevision}）`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '切换草稿失败', true);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDraft = async () => {
    const title = newName.trim();
    if (!title || busy) return;
    setBusy(true);
    try {
      const operationId = crypto.randomUUID();
      const scope: DraftScope = {kind: 'single'};
      const receipt = await callTarget<DraftReceipt>('create', {
        operationId,
        name: title,
        scope,
        sourceId: emptySource ? undefined : state.draft.sourceId,
      });
      setNewName('');
      const rows = await callTarget<DraftChoice[]>('list');
      setChoices(Array.isArray(rows) ? rows : []);
      const view = await callTarget<DraftView>('read', {
        target: {draftId: receipt.draftId, scope: receipt.scope},
      });
      setSelectedView(view);
      rememberDraftSelection({draftId: view.draftId, scope: view.scope});
      onNotify(`已新建草稿「${view.name}」（修订 ${view.draftRevision}）`);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '新建草稿失败', true);
    } finally {
      setBusy(false);
    }
  };

  const sourceAsset = state.assets.find(a => a.id === state.draft.sourceId && !a.deletedAt);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="多草稿管理"
        className="w-[min(1080px,94vw)] h-[84dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">多草稿管理</h2>
              <p className="text-[11px] text-secondary">
                查看与切换独立草稿目录、新建独立草稿、管理启动偏好
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              label="刷新目录"
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              isDisabled={busy || loadingList}
              onClick={() => void loadList()}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭多草稿管理"
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] overflow-hidden">
          {/* Left: Directory + Create New Draft */}
          <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-4 space-y-4 bg-surface">
            {/* Create Independent Draft */}
            <div className="p-3.5 rounded-xl bg-card border border-[var(--color-border)] space-y-2.5">
              <div className="text-xs font-semibold text-primary flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-accent" />
                新建独立草稿
              </div>
              <input
                value={newName}
                maxLength={80}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && newName.trim()) void handleCreateDraft();
                }}
                placeholder="输入新草稿名称（如：冬日外景人像）"
                className="w-full h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
              />
              <label className="inline-flex items-center gap-2 text-xs text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={emptySource}
                  onChange={e => setEmptySource(e.target.checked)}
                />
                新稿从空白开始（不带当前样片）
              </label>
              <Button
                variant="primary"
                size="sm"
                label="新建草稿"
                icon={<Plus className="w-3.5 h-3.5" />}
                isDisabled={busy || !newName.trim()}
                onClick={() => void handleCreateDraft()}
              />
            </div>

            {/* Existing Draft Directory */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-primary flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-accent" />
                  已有草稿目录 ({choices.length})
                </span>
              </div>
              {loadingList ? (
                <div className="p-4 text-xs text-secondary text-center">正在读取草稿目录…</div>
              ) : choices.length === 0 ? (
                <div className="p-4 rounded-xl bg-muted/40 border border-dashed border-[var(--color-border)] text-xs text-secondary text-center">
                  暂无已保存的独立草稿，可在上方新建。
                </div>
              ) : (
                <div className="space-y-1.5">
                  {choices.map(choice => {
                    const active = selectedView?.draftId === choice.draftId;
                    return (
                      <button
                        key={choice.draftId}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSelectDraft(choice)}
                        className={`w-full p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-accent-muted border-[var(--color-accent)] text-accent'
                            : 'bg-card border-[var(--color-border)] text-primary hover:border-[var(--color-border-emphasized)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{choice.name}</div>
                          <div className="text-[10px] opacity-75 truncate">{choice.draftId}</div>
                        </div>
                        <Badge variant={active ? 'info' : 'neutral'} label={SCOPE_LABELS[choice.scope.kind]} />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Selected Draft Readback + Active Workbench Snapshot + Startup Pref */}
          <div className="h-full overflow-y-auto yz-scroll p-5 space-y-4 bg-body">
            {selectedView && (
              <div className="p-4 rounded-2xl bg-card border border-[var(--color-accent)]/40 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-accent shrink-0" />
                    <span className="text-xs font-semibold text-primary truncate">{selectedView.name}</span>
                    <Badge variant="info" label={`${SCOPE_LABELS[selectedView.scope.kind]} · 修订 ${selectedView.draftRevision}`} />
                  </div>
                  {selectedView.locked && <Badge variant="warning" label="已锁定自动覆盖" />}
                </div>
                <div className="p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary whitespace-pre-wrap break-words min-h-[72px]">
                  {selectedView.text || '（该草稿暂无正文）'}
                </div>
              </div>
            )}

            {/* Startup Preference */}
            <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
              <div className="text-xs font-semibold text-primary">打开工作台时的草稿行为</div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {id: 'restore', title: '恢复上次草稿', hint: '自动续接上次编辑'},
                    {id: 'blank', title: '准备空白草稿', hint: '每次从空工作台开始'},
                    {id: 'choose', title: '先选择草稿', hint: '打开时提示选择草稿'},
                  ] as const
                ).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSetStartup(item.id)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      startupMode === item.id
                        ? 'bg-accent-muted border-[var(--color-accent)] text-accent'
                        : 'bg-muted/40 border-[var(--color-border)] text-primary hover:border-[var(--color-border-emphasized)]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{item.title}</div>
                    <div className="text-[10px] opacity-75 mt-0.5">{item.hint}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Active Workbench Draft Snapshot */}
            <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-accent" />
                  当前工作台活动草稿
                </span>
                <Badge variant="neutral" label={state.draft.storyboard ? '系列分镜模式' : '单图模式'} />
              </div>

              <div className="flex items-start gap-3">
                {sourceAsset && (
                  <div className="w-16 h-20 rounded-xl overflow-hidden bg-muted border border-[var(--color-border)] shrink-0">
                    <AssetThumb assetId={sourceAsset.id} alt={sourceAsset.name} fit="contain" className="w-full h-full" />
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-xs text-primary font-medium truncate">
                    样片：{sourceAsset ? sourceAsset.name : '未选择样片'}
                  </div>
                  <div className="text-xs text-secondary line-clamp-3 whitespace-pre-wrap break-words">
                    {state.draft.prompt?.trim() || '（正文为空）'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--color-border)]">
                <Button
                  variant="secondary"
                  size="sm"
                  label="刷新状态"
                  icon={<RefreshCw className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={() => void onRefresh().then(() => onNotify('已刷新工作台状态'))}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  label="清空重置当前草稿"
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                  isDisabled={busy}
                  onClick={() => {
                    if (!window.confirm('确认清空当前草稿的正文、样片和分镜设定，重新从空白开始？')) return;
                    setBusy(true);
                    void onResetCurrentDraft()
                      .then(() => onNotify('已重置为空白草稿'))
                      .finally(() => setBusy(false));
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
