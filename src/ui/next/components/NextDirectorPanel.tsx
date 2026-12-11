import {useEffect,useRef,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  AtSign,
  Brain,
  Check,
  ChevronLeft,
  Copy,
  FilePenLine,
  History,
  ImagePlus,
  MessageSquarePlus,
  Send,
  Settings,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {downloadAsset,rpc,upload} from '../../api';
import {useImagePreview} from '../../ImagePreview';
import {directorImageIntent,directorReferenceIntent} from '../../../shared/director-image';
import {
  directorChatEfforts,
  directorChatImageLimit,
  directorChatOperation,
  directorPromptTransferIntent,
  type DirectorChatRead,
  type DirectorChatReference,
  type DirectorChatRequest,
  type DirectorChatSettings,
  type DirectorChatStart,
} from '../../../shared/director-chat';
import {directorReasoningModels,directorReasoningModelLabels} from '../../../shared/director-models';
import {
  directorWorkspaceOperation,
  type DirectorWorkspaceReceipt,
  type DirectorWorkspaceView,
} from '../../../shared/director-workspace';
import {useDirectorWorkspace} from '../../global-creative-agent/DirectorWorkspaceControls';
import {DirectorBusinessCard,DirectorToolLog} from '../../global-creative-agent/DirectorBusinessCard';
import {AssetThumb} from './AssetThumb';

const call = <T,>(request: DirectorChatRequest) => rpc<T>(directorChatOperation, {request});
const selectionKey = 'yingzuo.director.current-chat';
const refKey = (item: DirectorChatReference) => `${item.kind}:${item.id}`;
const binding = ({kind, id, revision}: DirectorChatReference) => ({kind, id, revision});
const errorText = (error: unknown) => (error instanceof Error ? error.message : '无法完成导演对话操作');

const QUICK_PROMPTS = [
  '分析当前样片的光影、构图和氛围，给我一套高质量的摄影提示词',
  '帮我润色当前草稿里的提示词，保留人物特征并增强画面质感',
  '结合当前已选参考图，给出 3 组不同镜头景别的系列拍摄建议',
];

function initialSelection() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(selectionKey) ?? 'null');
    if (
      parsed &&
      (parsed.projectId === null || typeof parsed.projectId === 'string') &&
      (parsed.conversationId === undefined || typeof parsed.conversationId === 'string')
    ) {
      return {
        projectId: parsed.projectId as string | null,
        conversationId: parsed.conversationId as string | undefined,
      };
    }
  } catch {
    // Ignore older session format.
  }
  return {projectId: null};
}

export interface NextDirectorPanelProps {
  contextKey: string;
  reviewRequest?: {assetId: string; assetName: string; revision: string; seq: number};
  configRevision?: number;
  onOpenConfig?: () => void;
  onPrepare: () => Promise<void>;
  onOpenAsset: (assetId: string) => void;
  onOpenRelations?: (assetId: string) => void;
  onCollapse: () => void;
}

export function NextDirectorPanel({
  contextKey,
  reviewRequest,
  configRevision,
  onOpenConfig,
  onPrepare,
  onOpenAsset,
  onOpenRelations,
  onCollapse,
}: NextDirectorPanelProps) {
  const workspace = useDirectorWorkspace(() => {}, initialSelection);
  const {selection} = workspace;
  const openImage = useImagePreview();

  const [read, setRead] = useState<DirectorChatRead>();
  const [text, setText] = useState('');
  const [refs, setRefs] = useState<DirectorChatReference[]>([]);
  const [images, setImages] = useState<DirectorChatReference[]>([]);
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [subview, setSubview] = useState<'chat' | 'history' | 'settings'>('chat');
  const [historyQuery, setHistoryQuery] = useState('');
  const [searchResults, setSearchResults] = useState<DirectorWorkspaceView>();
  const [settings, setSettings] = useState<DirectorChatSettings>();
  const [settingsDraft, setSettingsDraft] = useState<DirectorChatSettings>();
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [appliedMsgId, setAppliedMsgId] = useState<string | null>(null);
  const [distilling, setDistilling] = useState(false);
  const [referenceQuery, setReferenceQuery] = useState<string>();
  const [matches, setMatches] = useState<DirectorChatReference[]>([]);

  const historyRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sendLock = useRef(false);
  const fileLock = useRef(false);
  const keepAtEnd = useRef(true);

  const current = read?.conversation.id === selection.conversationId ? read : undefined;
  const active = current?.active;
  const blocked = pending || workspace.busy || !!workspace.pending;
  const locked = blocked || !!active;

  useEffect(() => {
    workspace.enable();
    void call<DirectorChatSettings>({op: 'settings'})
      .then(setSettings)
      .catch(e => setNotice(errorText(e)));
  }, [configRevision]);

  const lastReviewSeq = useRef(0);
  useEffect(() => {
    if (!reviewRequest || reviewRequest.seq === lastReviewSeq.current) return;
    lastReviewSeq.current = reviewRequest.seq;
    const item: DirectorChatReference = {
      kind: 'asset',
      id: reviewRequest.assetId,
      name: reviewRequest.assetName,
      description: '作品复盘参考图',
      canAttach: true,
      revision: reviewRequest.revision,
    };
    setImages(prev => (prev.some(x => x.id === item.id) ? prev : [...prev.slice(-(directorChatImageLimit - 1)), item]));
    setText(
      `请帮我复盘作品「${reviewRequest.assetName}」的光影、构图、肤质与人物还原度，结合它的创作记录指出可优化点，并给出一套专业参数微调或局部修改建议。`,
    );
    setSubview('chat');
    window.setTimeout(() => composerRef.current?.focus(), 60);
  }, [reviewRequest]);

  useEffect(() => {
    sessionStorage.setItem(selectionKey, JSON.stringify(selection));
    if (!selection.conversationId) {
      setRead(undefined);
      return;
    }
    let alive = true;
    let timer: number | undefined;
    let reading = false;
    let refreshPending = false;
    let activeId: string | undefined;
    const target = {projectId: selection.projectId, conversationId: selection.conversationId};

    function schedule(delay: number) {
      if (!alive || document.visibilityState === 'hidden') return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void poll(), delay);
    }

    async function poll(force = false) {
      if (!alive || document.visibilityState === 'hidden') return;
      window.clearTimeout(timer);
      if (reading) {
        refreshPending ||= force;
        return;
      }
      reading = true;
      try {
        if (activeId && !force) {
          const activity = await call<DirectorChatRead['active'] | null>({
            op: 'poll',
            ...target,
            turnId: activeId,
          });
          if (!alive) return;
          if (activity) {
            setRead(prev =>
              prev?.conversation.id === target.conversationId ? {...prev, active: activity} : prev,
            );
            schedule(280);
            return;
          }
        }
        const next = await call<DirectorChatRead>({op: 'read', ...target});
        if (!alive) return;
        activeId = next.active?.id;
        setRead(prev => {
          if (prev?.conversation.id !== next.conversation.id) return next;
          if (prev.conversation.revision > next.conversation.revision) return prev;
          return prev.conversation.revision === next.conversation.revision
            ? {...next, messages: prev.messages}
            : next;
        });
        const imageRunning = Object.values(next.imageJobs ?? {}).some(job =>
          ['queued', 'loading', 'generating'].includes(job.status),
        );
        if (activeId || imageRunning) schedule(activeId ? 280 : 700);
      } catch (error) {
        if (alive) {
          setNotice(errorText(error));
          schedule(5000);
        }
      } finally {
        reading = false;
        if (refreshPending) {
          refreshPending = false;
          void poll(true);
        }
      }
    }

    const onChanged = (message: {portraitStudio?: number; event?: string; id?: string}) => {
      if (
        message?.portraitStudio === 1 &&
        message.event === 'director-chat-changed' &&
        (!message.id || message.id === target.conversationId)
      ) {
        void poll(true);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') window.clearTimeout(timer);
      else void poll(true);
    };
    const events = globalThis.chrome?.runtime?.onMessage;
    events?.addListener(onChanged);
    document.addEventListener('visibilitychange', onVisibility);
    void poll();
    return () => {
      alive = false;
      window.clearTimeout(timer);
      events?.removeListener(onChanged);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [selection]);

  useEffect(() => {
    if (subview !== 'history' || !historyQuery.trim()) {
      setSearchResults(undefined);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      void rpc<DirectorWorkspaceView>(directorWorkspaceOperation, {
        request: {op: 'list', projectId: selection.projectId, query: historyQuery.trim()},
      })
        .then(v => {
          if (live) setSearchResults(v);
        })
        .catch(e => {
          if (live) setNotice(errorText(e));
        });
    }, 160);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [subview, selection.projectId, historyQuery]);

  useEffect(() => {
    if (referenceQuery === undefined) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void call<{current: DirectorChatReference[]; matches: DirectorChatReference[]}>({
        op: 'context',
        query: referenceQuery,
      })
        .then(ctx => {
          if (live) setMatches(ctx.matches);
        })
        .catch(e => {
          if (live) setNotice(errorText(e));
        });
    }, 140);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [referenceQuery, contextKey]);

  useEffect(() => {
    if (!historyRef.current || !keepAtEnd.current) return;
    historyRef.current.scrollTop = historyRef.current.scrollHeight;
  }, [current?.messages.length, active?.text, selection]);

  const clearComposer = () => {
    setText('');
    setImages([]);
    setRefs([]);
    setConsent(false);
    setReferenceQuery(undefined);
  };

  const switchConversation = (conversationId?: string, projectId = selection.projectId) => {
    setRead(undefined);
    workspace.select({projectId, conversationId});
    setSubview('chat');
    setNotice('');
    clearComposer();
    keepAtEnd.current = true;
  };

  const newConversation = () => {
    if (blocked) return;
    void workspace.act(
      {
        op: 'create-conversation',
        projectId: selection.projectId,
        title: '新对话',
        operationId: crypto.randomUUID(),
      },
      receipt => switchConversation(receipt.entityId),
    );
  };

  const attachFiles = async (files: File[]) => {
    if (fileLock.current || locked || !files.length) return;
    if (files.length + images.length > directorChatImageLimit) {
      setNotice(`每轮最多附 ${directorChatImageLimit} 张图片`);
      return;
    }
    if (files.some(f => !/^image\/(?:png|jpeg|webp)$/.test(f.type) || f.size > 20 * 1024 * 1024)) {
      setNotice('请选择 20 MiB 以内的 PNG、JPEG 或 WebP 图片');
      return;
    }
    const visit = workspace.selected.current;
    fileLock.current = true;
    setUploading(true);
    setNotice('');
    try {
      for (const file of files) {
        const id = await upload(file, '导演对话图片', false);
        const {reference} = await call<{reference: DirectorChatReference}>({op: 'asset', id});
        if (visit !== workspace.selected.current) return;
        setImages(prev => (prev.some(i => refKey(i) === refKey(reference)) ? prev : [...prev, reference]));
      }
      setConsent(false);
    } catch (e) {
      setNotice(errorText(e));
    } finally {
      fileLock.current = false;
      setUploading(false);
    }
  };

  const pickReference = (item: DirectorChatReference, asImage: boolean) => {
    if (asImage) {
      if (!item.canAttach || images.length >= directorChatImageLimit) return;
      if (!images.some(img => refKey(img) === refKey(item))) setImages([...images, item]);
      setConsent(false);
    } else {
      if (refs.length >= 12) return;
      if (!refs.some(r => refKey(r) === refKey(item))) setRefs([...refs, item]);
    }
    setText(v => v.replace(/@[^@\n]*$/, ''));
    setReferenceQuery(undefined);
    composerRef.current?.focus();
  };

  const localImagePlacement = !directorPromptTransferIntent(text) && directorReferenceIntent(text)?.place === true;
  const needsImageConsent = images.length > 0 && !consent && !localImagePlacement;

  const handleSend = async (overrideText?: string) => {
    const body = overrideText ?? text;
    if (sendLock.current || locked || fileLock.current) return;
    if (!overrideText && needsImageConsent) return;
    if (!body.trim() && !images.length) return;
    if (selection.conversationId && !current) {
      setNotice('请先等当前对话读取完成');
      return;
    }
    const visit = workspace.selected.current;
    const request: DirectorChatStart = {
      op: 'send',
      operationId: crypto.randomUUID(),
      text: body,
      references: refs.map(binding),
      images: images.map(binding),
      sendImages: consent,
      ...(current
        ? {
            target: {
              projectId: current.conversation.projectId,
              conversationId: current.conversation.id,
              expectedRevision: current.conversation.revision,
            },
          }
        : {projectId: selection.projectId}),
    };
    sendLock.current = true;
    setPending(true);
    setNotice('');
    const accept = (result: DirectorChatRead) => {
      if (visit !== workspace.selected.current) return;
      if (result.conversation.id !== selection.conversationId) {
        workspace.select({projectId: result.conversation.projectId, conversationId: result.conversation.id});
      }
      setRead(result);
      keepAtEnd.current = true;
      clearComposer();
      void workspace.reload().catch(e => setNotice(errorText(e)));
    };
    try {
      if (directorPromptTransferIntent(body) || !directorImageIntent(body)) await onPrepare();
      if (visit !== workspace.selected.current) return;
      try {
        accept(await call<DirectorChatRead>(request));
      } catch (error) {
        const projectId = request.target?.projectId ?? request.projectId ?? null;
        const receipt = await rpc<DirectorWorkspaceReceipt | null>(directorWorkspaceOperation, {
          request: {op: 'check', projectId, operationId: request.operationId},
        }).catch(() => null);
        if (!receipt?.entityId) throw error;
        accept(await call<DirectorChatRead>({op: 'read', projectId, conversationId: receipt.entityId}));
      }
    } catch (error) {
      if (visit === workspace.selected.current) setNotice(errorText(error));
    } finally {
      sendLock.current = false;
      setPending(false);
    }
  };

  const handleStop = async () => {
    if (!active || !current) return;
    const visit = workspace.selected.current;
    const {id, projectId} = current.conversation;
    try {
      const result = await call<DirectorChatRead>({op: 'stop', conversationId: id, projectId, turnId: active.id});
      if (visit === workspace.selected.current) setRead(result);
    } catch (e) {
      if (visit === workspace.selected.current) setNotice(errorText(e));
    }
  };

  const handleSaveSettings = () => {
    if (!settingsDraft || blocked) return;
    setPending(true);
    void call<DirectorChatSettings>({op: 'save-settings', settings: settingsDraft})
      .then(saved => {
        setSettings(saved);
        setSubview('chat');
        setNotice('导演设置已保存');
      })
      .catch(e => setNotice(errorText(e)))
      .finally(() => setPending(false));
  };

  const conversations = (historyQuery.trim() ? searchResults : workspace.view)?.conversations ?? [];
  const messages = current?.messages ?? [];

  return (
    <div
      className="h-full flex flex-col bg-surface min-w-0 overflow-hidden"
      onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={event => {
        if (event.dataTransfer.files.length) {
          event.preventDefault();
          void attachFiles(Array.from(event.dataTransfer.files));
        }
      }}
    >
      {/* Single Unified Header */}
      <div className="h-11 shrink-0 px-3 border-b border-[var(--color-border)] flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-accent shrink-0" />
          <span
            title={current?.conversation.title ?? '导演助手'}
            className="text-xs font-semibold text-primary truncate"
          >
            {current?.conversation.title ?? '导演助手'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            label="新建对话"
            isDisabled={blocked}
            icon={<MessageSquarePlus className="w-3.5 h-3.5" />}
            onClick={newConversation}
          />
          <Button
            variant={subview === 'history' ? 'secondary' : 'ghost'}
            size="sm"
            isIconOnly
            label="历史对话"
            icon={<History className="w-3.5 h-3.5" />}
            onClick={() => setSubview(prev => (prev === 'history' ? 'chat' : 'history'))}
          />
          <Button
            variant={subview === 'settings' ? 'secondary' : 'ghost'}
            size="sm"
            isIconOnly
            label="导演设置"
            icon={<Settings className="w-3.5 h-3.5" />}
            onClick={() => {
              setSettingsDraft(settings);
              setSubview(prev => (prev === 'settings' ? 'chat' : 'settings'));
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            label="收起导演栏"
            icon={<ChevronLeft className="w-4 h-4" />}
            onClick={onCollapse}
          />
        </div>
      </div>

      {/* Quick Brain Switcher + Config Center Strip */}
      <div className="px-3 py-1.5 border-b border-[var(--color-border)] bg-surface/80 flex items-center justify-between gap-2 shrink-0">
        <select
          aria-label="切换导演推理大脑"
          value={settings?.model ?? ''}
          onChange={e => {
            if (!settings) return;
            const nextModel = (e.target.value || null) as DirectorChatSettings['model'];
            const nextSettings: DirectorChatSettings = {...settings, model: nextModel};
            setSettings(nextSettings);
            setSettingsDraft(nextSettings);
            void call<DirectorChatSettings>({op: 'save-settings', settings: nextSettings})
              .then(saved => {
                setSettings(saved);
                setSettingsDraft(saved);
              })
              .catch(err => setNotice(errorText(err)));
          }}
          className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-muted border border-[var(--color-border)] text-[11px] text-primary outline-none focus:border-[var(--color-accent)]"
        >
          <option value="">大脑：Codex 默认</option>
          {directorReasoningModels.map(m => (
            <option key={m} value={m}>
              {directorReasoningModelLabels[m] ?? m}
            </option>
          ))}
        </select>
        {selection.conversationId && (
          <button
            type="button"
            disabled={distilling || locked}
            title="立即提炼当前对话的关键信息，存入本 Agent 专属跨对话记忆"
            onClick={() => {
              if (!selection.conversationId || distilling) return;
              setDistilling(true);
              setNotice('');
              void call<{added: number; total: number; skipped?: string}>({
                op: 'distill-memory',
                projectId: selection.projectId,
                conversationId: selection.conversationId,
              })
                .then(res => {
                  if (res.skipped) setNotice(res.skipped);
                  else if (res.added > 0) setNotice(`已为当前 Agent 沉淀 ${res.added} 条跨对话记忆`);
                  else setNotice('当前对话暂无新增可沉淀记忆');
                })
                .catch(err => setNotice(errorText(err)))
                .finally(() => setDistilling(false));
            }}
            className="h-7 px-2 rounded-lg bg-muted hover:bg-accent-muted text-secondary hover:text-accent border border-[var(--color-border)] text-[11px] shrink-0 cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Brain className="w-3 h-3" />
            {distilling ? '沉淀中…' : '记入记忆'}
          </button>
        )}
        {onOpenConfig && (
          <button
            type="button"
            onClick={onOpenConfig}
            className="h-7 px-2.5 rounded-lg bg-accent-muted hover:opacity-90 text-accent border border-[var(--color-border-emphasized)] text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            配置中心
          </button>
        )}
      </div>
      {settings && (() => {
        const personaKey = settings.model ?? 'default';
        const activePersona = settings.modelPersonas?.[personaKey]?.trim();
        if (!activePersona) return null;
        return (
          <div className="px-3 py-1 border-b border-[var(--color-border)] bg-accent-muted/40 flex items-center justify-between gap-2 text-[10px] shrink-0">
            <span className="truncate text-accent font-medium inline-flex items-center gap-1.5 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
              <span className="truncate">专属人设：{activePersona}</span>
            </span>
            {onOpenConfig && (
              <button
                type="button"
                onClick={onOpenConfig}
                className="text-secondary hover:text-accent shrink-0 cursor-pointer"
              >
                编辑
              </button>
            )}
          </div>
        );
      })()}

      {/* Subview: History */}
      {subview === 'history' && (
        <div className="flex-1 min-h-0 flex flex-col p-3 gap-2.5 overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-primary">历史对话 ({conversations.length})</span>
            <button
              type="button"
              onClick={() => setSubview('chat')}
              className="text-xs text-accent hover:underline cursor-pointer"
            >
              返回对话
            </button>
          </div>
          <input
            type="text"
            value={historyQuery}
            onChange={e => setHistoryQuery(e.target.value)}
            placeholder="搜索历史对话标题…"
            className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-primary outline-none focus:border-[var(--color-accent)]"
          />
          <div className="flex-1 min-h-0 overflow-y-auto yz-scroll space-y-1.5">
            {conversations.length === 0 ? (
              <div className="text-xs text-secondary text-center py-8">暂无历史对话</div>
            ) : (
              conversations.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchConversation(item.id, item.projectId)}
                  className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition cursor-pointer ${
                    item.id === selection.conversationId
                      ? 'bg-accent-muted border-[var(--color-border-emphasized)] text-accent font-semibold'
                      : 'bg-card border-[var(--color-border)] text-primary hover:bg-muted'
                  }`}
                >
                  <div className="truncate">{item.title || '未命名对话'}</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Subview: Settings */}
      {subview === 'settings' && (
        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-primary">导演模型与感知设置</span>
            <button
              type="button"
              onClick={() => setSubview('chat')}
              className="text-xs text-accent hover:underline cursor-pointer"
            >
              返回
            </button>
          </div>
          {settingsDraft ? (
            <div className="space-y-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="text-secondary">推理模型</span>
                <select
                  value={settingsDraft.model ?? ''}
                  onChange={e =>
                    setSettingsDraft({
                      ...settingsDraft,
                      model: (e.target.value || null) as DirectorChatSettings['model'],
                    })
                  }
                  className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-primary"
                >
                  <option value="">Codex 默认模型</option>
                  {directorReasoningModels.map(m => (
                    <option key={m} value={m}>
                      {directorReasoningModelLabels[m] ?? m}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-secondary">思考深度</span>
                <select
                  value={settingsDraft.effort}
                  onChange={e =>
                    setSettingsDraft({
                      ...settingsDraft,
                      effort: e.target.value as DirectorChatSettings['effort'],
                    })
                  }
                  className="h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-primary"
                >
                  {directorChatEfforts.map((item, idx) => (
                    <option key={item} value={item}>
                      {['低', '中', '高'][idx] ?? item}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center justify-between p-2.5 rounded-xl bg-muted border border-[var(--color-border)] cursor-pointer">
                <span>感知工作台资料</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.includeWorkbench}
                  onChange={e => setSettingsDraft({...settingsDraft, includeWorkbench: e.target.checked})}
                  className="accent-[var(--color-accent)]"
                />
              </label>

              {settingsDraft.includeWorkbench && (
                <label className="flex flex-col gap-1">
                  <span className="text-secondary">工作台读取策略</span>
                  <select
                    value={settingsDraft.workbenchContextMode ?? 'on-demand'}
                    onChange={e =>
                      setSettingsDraft({
                        ...settingsDraft,
                        workbenchContextMode: e.target.value as 'on-demand' | 'always',
                      })
                    }
                    className="h-9 px-2.5 rounded-xl bg-muted border border-[var(--color-border)] text-primary outline-none"
                  >
                    <option value="on-demand">按需读取（提到再读，省 Token · 适合付费 API）</option>
                    <option value="always">始终自动读取（每轮同步工作台 · 适合本地 Codex）</option>
                  </select>
                </label>
              )}

              <label className="flex items-center justify-between p-2.5 rounded-xl bg-muted border border-[var(--color-border)] cursor-pointer">
                <span>按需自动读取工作台图片</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.autoImages !== false}
                  onChange={e => setSettingsDraft({...settingsDraft, autoImages: e.target.checked})}
                  className="accent-[var(--color-accent)]"
                />
              </label>

              <Button variant="primary" size="md" label="保存设置" onClick={handleSaveSettings} />
            </div>
          ) : (
            <div className="text-xs text-secondary">正在读取导演配置…</div>
          )}
        </div>
      )}

      {/* Main Chat Area */}
      {subview === 'chat' && (
        <>
          <div
            ref={historyRef}
            onScroll={e => {
              const el = e.currentTarget;
              keepAtEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            }}
            className="flex-1 min-h-0 overflow-y-auto yz-scroll p-3 space-y-3"
          >
            {messages.length === 0 && !active ? (
              <div className="h-full flex flex-col justify-center gap-3 py-4">
                <div className="p-3.5 rounded-2xl bg-muted border border-[var(--color-border)] space-y-1.5 text-center">
                  <Sparkles className="w-5 h-5 text-accent mx-auto" />
                  <div className="text-xs font-semibold text-primary">映作导演助手</div>
                  <p className="text-[11px] text-secondary leading-relaxed">
                    可以直接感知当前草稿、样片与人物卡；拖入图片或点击下方快捷指令开始对话。
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-secondary px-1">快捷指令</div>
                  {QUICK_PROMPTS.map(prompt => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSend(prompt)}
                      className="w-full text-left p-2.5 rounded-xl bg-card hover:bg-accent-muted border border-[var(--color-border)] hover:border-[var(--color-border-emphasized)] text-xs text-primary hover:text-accent transition cursor-pointer leading-relaxed"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {(() => {
                  const allActions = current?.actions ?? [];
                  const actionsByMsgId = new Map<string, typeof allActions>();
                  const trailingActions: typeof allActions = [];
                  const assistantMsgs = messages.filter(m => m.role === 'assistant');
                  const assistantById = new Map(assistantMsgs.map(m => [m.id, m]));
                  const toolMsgs = assistantMsgs.filter(m => (m.tools?.length ?? 0) > 0);
                  let toolCursor = 0;
                  for (const card of allActions) {
                    // Exact turnId binding first: never mis-attach an active/multi-card turn to an earlier message.
                    if (card.turnId) {
                      const exact = assistantById.get(card.turnId);
                      if (exact) {
                        const list = actionsByMsgId.get(exact.id) ?? [];
                        list.push(card);
                        actionsByMsgId.set(exact.id, list);
                      } else {
                        trailingActions.push(card);
                      }
                      continue;
                    }
                    // Legacy fallback for historical cards created before turnId was recorded.
                    const cardTime = card.createdAt ?? card.expiresAt - 10 * 60_000;
                    let anchor = assistantMsgs.find(
                      m => typeof (m as {createdAt?: number}).createdAt === 'number' && (m as {createdAt?: number}).createdAt! >= cardTime - 2000,
                    );
                    if (!anchor && !active && toolMsgs.length > 0) {
                      anchor = toolMsgs[Math.min(toolCursor, toolMsgs.length - 1)];
                      toolCursor++;
                    }
                    if (!anchor && !active && assistantMsgs.length > 0) {
                      anchor = assistantMsgs[assistantMsgs.length - 1];
                    }
                    if (anchor) {
                      const list = actionsByMsgId.get(anchor.id) ?? [];
                      list.push(card);
                      actionsByMsgId.set(anchor.id, list);
                    } else {
                      trailingActions.push(card);
                    }
                  }
                  const renderActionCards = (cards: typeof allActions) => (
                    <div className="w-full space-y-2 yz-director-host">
                      {cards.map(card => {
                        const target = {
                          projectId: current!.conversation.projectId,
                          conversationId: current!.conversation.id,
                          actionId: card.id,
                        };
                        return (
                          <DirectorBusinessCard
                            key={card.id}
                            card={card}
                            disabled={locked}
                            onApply={async (sel, maxCost) => {
                              setRead(await call({op: 'approve-action', ...target, selection: sel, maxCost}));
                            }}
                            onApplyLatestPrompt={async promptText => {
                              const liveState = await rpc<{
                                draft?: Record<string, unknown>;
                                prefs?: {quick?: {inputs?: Record<string, unknown>}};
                              }>('state');
                              const expectedDraft = liveState?.draft ?? {};
                              const baseInputs =
                                (expectedDraft.inputs as Record<string, unknown> | undefined) ??
                                liveState?.prefs?.quick?.inputs ??
                                {};
                              const res = await rpc<{saved?: boolean}>('draft.save', {
                                ...expectedDraft,
                                prompt: promptText.trim(),
                                promptEdited: true,
                                inputs: {...baseInputs, recipe: true},
                                expectedDraft,
                              });
                              if (!res?.saved) throw new Error('草稿刚刚在另一窗口被修改，请再点一次重试');
                              setNotice('已按当前最新草稿填入创作提示词');
                            }}
                            onUndo={async () => {
                              setRead(await call({op: 'undo-action', ...target}));
                            }}
                            onTasks={() => call({op: 'list-tasks', ...target})}
                            onOpenAsset={onOpenAsset}
                            onRelations={onOpenRelations ? id => onOpenRelations(id) : undefined}
                            onTaskControl={(taskId, operation) =>
                              call({op: 'task-control', ...target, taskId, operation})
                            }
                          />
                        );
                      })}
                    </div>
                  );
                  return (
                    <>
                {messages.map(msg => {
                  const isUser = msg.role === 'user';
                  const media = msg.imageJobId ? current?.imageJobs?.[msg.imageJobId] : undefined;
                  const copied = copiedMsgId === msg.id;
                  const handleCopyMsg = () => {
                    void navigator.clipboard
                      .writeText(msg.text || '')
                      .then(() => {
                        setCopiedMsgId(msg.id);
                        setTimeout(() => setCopiedMsgId(cur => (cur === msg.id ? null : cur)), 1600);
                      })
                      .catch(e => setNotice(errorText(e)));
                  };
                  if (isUser) {
                    return (
                      <div key={msg.id} className="group flex flex-col items-end gap-1">
                        <div className="max-w-[88%] min-w-[56px] rounded-2xl rounded-br-sm px-3.5 py-2 bg-accent text-white text-[12.5px] leading-[1.6] shadow-xs">
                          {msg.images && msg.images.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mb-2">
                              {msg.images.map(img => (
                                <button
                                  key={refKey(img)}
                                  type="button"
                                  onClick={() => openImage?.({id: img.id, alt: img.name})}
                                  className="w-14 h-14 rounded-lg overflow-hidden border border-white/30 bg-white/10 cursor-pointer"
                                >
                                  <AssetThumb assetId={img.id} alt={img.name} className="w-full h-full !object-contain" />
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="whitespace-pre-wrap break-words">{msg.text}</div>
                        </div>
                        {msg.text && (
                          <button
                            type="button"
                            onClick={handleCopyMsg}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-secondary hover:text-primary cursor-pointer"
                          >
                            {copied ? <Check className="w-3 h-3 text-accent" /> : <Copy className="w-3 h-3" />}
                            {copied ? '已复制' : '复制'}
                          </button>
                        )}
                      </div>
                    );
                  }
                  const usage = msg.budget?.providerUsage;
                  const applied = appliedMsgId === msg.id;
                  const handleApplyToDraft = async () => {
                    const content = (msg.text || '').trim();
                    if (!content) return;
                    try {
                      const state = await rpc<{draft?: Record<string, unknown>; prefs?: {quick?: {inputs?: Record<string, unknown>}}}>('state');
                      const expectedDraft = state?.draft ?? {};
                      const curInputs =
                        (expectedDraft.inputs as Record<string, unknown> | undefined) ??
                        state?.prefs?.quick?.inputs ??
                        {};
                      const nextDraft = {
                        ...expectedDraft,
                        prompt: content,
                        promptEdited: true,
                        inputs: {...curInputs, recipe: true},
                      };
                      const res = await rpc<{saved?: boolean}>('draft.save', {...nextDraft, expectedDraft});
                      if (!res?.saved) {
                        setNotice('草稿已在其他窗口更新，未覆盖较新版本，请重试');
                        return;
                      }
                      setAppliedMsgId(msg.id);
                      setTimeout(() => setAppliedMsgId(cur => (cur === msg.id ? null : cur)), 1800);
                    } catch (e) {
                      setNotice(errorText(e));
                    }
                  };
                  return (
                    <div key={msg.id} className="group flex flex-col items-start gap-1">
                      <div className="w-full max-w-[98%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 bg-card border border-[var(--color-border)] shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="w-4 h-4 rounded-full bg-accent-muted text-accent inline-flex items-center justify-center shrink-0">
                              <Sparkles className="w-2.5 h-2.5" />
                            </span>
                            <span className="text-[11px] font-semibold text-primary">导演</span>
                            {msg.outcome && msg.outcome !== 'completed' && (
                              <Badge
                                variant={msg.outcome === 'stopped' ? 'neutral' : 'warning'}
                                label={
                                  msg.outcome === 'stopped'
                                    ? '已停止'
                                    : msg.outcome === 'interrupted'
                                      ? '已中断'
                                      : '失败'
                                }
                              />
                            )}
                          </div>
                          {msg.text && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleApplyToDraft()}
                                title="一键将这条内容填入中间创作提示词框"
                                className="opacity-70 group-hover:opacity-100 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-accent-muted text-[10px] text-secondary hover:text-accent transition cursor-pointer"
                              >
                                {applied ? <Check className="w-3 h-3 text-accent" /> : <FilePenLine className="w-3 h-3" />}
                                {applied ? '已填入草稿' : '填入草稿'}
                              </button>
                              <button
                                type="button"
                                onClick={handleCopyMsg}
                                className="opacity-70 group-hover:opacity-100 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-muted text-[10px] text-secondary hover:text-primary transition cursor-pointer"
                              >
                                {copied ? <Check className="w-3 h-3 text-accent" /> : <Copy className="w-3 h-3" />}
                                {copied ? '已复制' : '复制'}
                              </button>
                            </div>
                          )}
                        </div>

                        {msg.images && msg.images.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {msg.images.map(img => (
                              <button
                                key={refKey(img)}
                                type="button"
                                onClick={() => openImage?.({id: img.id, alt: img.name})}
                                className="w-14 h-14 rounded-lg overflow-hidden border border-[var(--color-border)] cursor-pointer"
                              >
                                <AssetThumb assetId={img.id} alt={img.name} className="w-full h-full !object-contain" />
                              </button>
                            ))}
                          </div>
                        )}

                        {msg.text && (
                          <div className="text-[12.5px] leading-[1.65] text-primary whitespace-pre-wrap break-words">
                            {msg.text}
                          </div>
                        )}

                        {msg.error && (
                          <div className="px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-[11px] text-red-600 break-words">
                            {msg.error}
                          </div>
                        )}

                        {msg.tools && msg.tools.length > 0 && (
                          <div className="yz-director-host">
                            <DirectorToolLog tools={msg.tools} />
                          </div>
                        )}

                        {media?.assetId && (
                          <div className="rounded-xl overflow-hidden border border-[var(--color-border-emphasized)] bg-muted/40 p-1.5 space-y-1 inline-block">
                            <button
                              type="button"
                              onClick={() => onOpenAsset(media.assetId!)}
                              onDoubleClick={() => openImage?.({id: media.assetId!, alt: '导演成片'})}
                              className="block w-40 rounded-lg overflow-hidden cursor-pointer"
                            >
                              <AssetThumb assetId={media.assetId} alt="导演成片" className="w-full h-auto !object-contain" />
                            </button>
                            <div className="flex items-center justify-between gap-2 text-[10px] px-0.5">
                              <button
                                type="button"
                                onClick={() => onOpenAsset(media.assetId!)}
                                className="text-accent hover:underline cursor-pointer"
                              >
                                查看详情
                              </button>
                              <button
                                type="button"
                                onClick={() => void downloadAsset(media.assetId!, '导演成片.png')}
                                className="text-secondary hover:text-primary cursor-pointer"
                              >
                                下载原图
                              </button>
                            </div>
                          </div>
                        )}

                        {(usage || (msg.context?.images?.length ?? 0) > 0) && (
                          <div className="pt-1 border-t border-[var(--color-border)]/60 flex flex-wrap items-center justify-between gap-2 text-[10px] text-tertiary">
                            {usage ? (
                              <span>
                                用量 {usage.inputTokens.toLocaleString()} 输入
                                {typeof usage.cachedInputTokens === 'number' ? ` (缓存 ${usage.cachedInputTokens.toLocaleString()})` : ''}
                                {' / '}
                                {usage.outputTokens.toLocaleString()} 输出 Token
                              </span>
                            ) : <span />}
                            {(msg.context?.images?.length ?? 0) > 0 && (
                              <span className="text-accent font-medium">
                                已看图：{msg.context!.images.length} 张
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      {actionsByMsgId.get(msg.id)?.length ? renderActionCards(actionsByMsgId.get(msg.id)!) : null}
                    </div>
                  );
                })}

                {active && (
                  <div className="max-w-[92%] rounded-2xl rounded-bl-sm px-3 py-2 text-xs leading-relaxed bg-muted border border-[var(--color-border-emphasized)] space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-accent font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-accent-bg animate-pulse" />
                      <span>{active.stopping ? '正在停止…' : '导演思考中…'}</span>
                    </div>
                    {active.text && <p className="whitespace-pre-wrap text-primary">{active.text}</p>}
                    {active.tools && <DirectorToolLog tools={active.tools} />}
                  </div>
                )}

                {trailingActions.length > 0 && renderActionCards(trailingActions)}
                    </>
                  );
                })()}
              </>
            )}
          </div>

          {/* Integrated Modern Rose-White Composer */}
          <div className="p-2.5 border-t border-[var(--color-border)] bg-surface shrink-0 relative">
            {/* @ Reference Picker Popover */}
            {referenceQuery !== undefined && (
              <div className="absolute left-2.5 right-2.5 bottom-full mb-1.5 z-20 max-h-56 overflow-y-auto yz-scroll rounded-xl bg-popover border border-[var(--color-border-emphasized)] shadow-lg p-1.5 space-y-1">
                <div className="flex items-center justify-between px-2 py-1 text-[11px] text-secondary">
                  <span>选择引用素材（输入关键词筛选）</span>
                  <button
                    type="button"
                    onClick={() => setReferenceQuery(undefined)}
                    className="cursor-pointer hover:text-primary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {matches.length === 0 ? (
                  <div className="px-2 py-3 text-xs text-secondary text-center">没有匹配的素材或方案</div>
                ) : (
                  matches.slice(0, 12).map(item => (
                    <div key={refKey(item)} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => pickReference(item, false)}
                        className="flex-1 min-w-0 text-left px-2 py-1.5 rounded-lg hover:bg-muted text-xs text-primary truncate cursor-pointer"
                      >
                        {item.name}
                      </button>
                      {item.canAttach && (
                        <button
                          type="button"
                          onClick={() => pickReference(item, true)}
                          className="px-2 py-1 rounded-md bg-accent-muted text-accent text-[11px] font-medium cursor-pointer shrink-0"
                        >
                          附原图
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {notice && (
              <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-accent-muted text-accent text-[11px] flex items-center justify-between gap-2">
                <span className="truncate">{notice}</span>
                <button type="button" onClick={() => setNotice('')} className="cursor-pointer shrink-0">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-muted border border-[var(--color-border-emphasized)] p-2 space-y-2 focus-within:border-[var(--color-accent)] transition">
              {/* Attached images & refs */}
              {(images.length > 0 || refs.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {images.map(img => (
                    <div
                      key={refKey(img)}
                      className="relative w-11 h-11 rounded-lg overflow-hidden border border-[var(--color-border-emphasized)] bg-surface"
                    >
                      <AssetThumb assetId={img.id} alt={img.name} className="w-full h-full !object-contain" />
                      <button
                        type="button"
                        onClick={() => setImages(prev => prev.filter(i => refKey(i) !== refKey(img)))}
                        className="absolute top-0 right-0 w-4 h-4 bg-black/65 text-white inline-flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                  {refs.map(r => (
                    <span
                      key={refKey(r)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-[var(--color-border)] text-[11px] text-primary"
                    >
                      @{r.name}
                      <button
                        type="button"
                        onClick={() => setRefs(prev => prev.filter(i => refKey(i) !== refKey(r)))}
                        className="cursor-pointer text-secondary hover:text-accent"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {needsImageConsent && (
                <label className="flex items-start gap-1.5 px-1 text-[11px] text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={e => setConsent(e.target.checked)}
                    className="mt-0.5 accent-[var(--color-accent)]"
                  />
                  <span>确认将以上 {images.length} 张附件图片发送给导演模型分析</span>
                </label>
              )}

              <textarea
                ref={composerRef}
                value={text}
                rows={3}
                disabled={locked}
                placeholder="问问导演怎么拍、润色提示词，或粘贴/拖入图片…（Enter 发送，Shift+Enter 换行）"
                onChange={e => {
                  const val = e.target.value;
                  setText(val);
                  const match = /@([^@\n]*)$/.exec(val);
                  setReferenceQuery(match ? match[1] : undefined);
                }}
                onPaste={e => {
                  const files = Array.from(e.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
                  if (files.length) {
                    e.preventDefault();
                    void attachFiles(files);
                  }
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                className="w-full bg-transparent border-0 outline-none resize-none text-xs leading-relaxed text-primary placeholder:text-disabled px-1"
              />

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--color-border)]">
                <div className="flex items-center gap-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    hidden
                    onChange={e => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      if (files.length) void attachFiles(files);
                    }}
                  />
                  <button
                    type="button"
                    disabled={locked || uploading}
                    onClick={() => fileInputRef.current?.click()}
                    title="添加图片"
                    className="h-7 px-2 rounded-lg text-xs text-secondary hover:text-accent hover:bg-surface inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>图片</span>
                  </button>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => setReferenceQuery(prev => (prev === undefined ? '' : undefined))}
                    title="引用素材或方案"
                    className="h-7 px-2 rounded-lg text-xs text-secondary hover:text-accent hover:bg-surface inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <AtSign className="w-3.5 h-3.5" />
                    <span>引用</span>
                  </button>
                  {settings?.includeWorkbench && (
                    <Badge
                      variant="info"
                      label={settings.workbenchContextMode === 'always' ? '始终感知' : '按需感知'}
                    />
                  )}
                </div>

                {active ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="停止"
                    icon={<Square className="w-3 h-3" />}
                    onClick={() => void handleStop()}
                  />
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    label="发送"
                    icon={<Send className="w-3 h-3" />}
                    isDisabled={locked || uploading || needsImageConsent || (!text.trim() && !images.length)}
                    onClick={() => void handleSend()}
                  />
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
