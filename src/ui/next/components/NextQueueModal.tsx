import {useMemo,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  ListChecks,
  RefreshCw,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import type {AppState,Job,Provider} from '../../../shared/types';
import {ACTIVE_STATUSES} from '../../../shared/domain';
import {dateLabel} from '../../api';
import {getTransport} from '../state/transport';
import {AssetThumb} from './AssetThumb';

type QueueFilter = 'all' | 'active' | 'attention' | 'done' | 'hidden';

const STATUS_META: Record<
  Job['status'],
  {label: string; variant: 'info' | 'warning' | 'neutral'}
> = {
  queued: {label: '排队中', variant: 'info'},
  loading: {label: '准备中', variant: 'info'},
  reversing: {label: '反推中', variant: 'info'},
  generating: {label: '生成中', variant: 'info'},
  interrupted: {label: '待核对', variant: 'warning'},
  done: {label: '已完成', variant: 'neutral'},
  failed: {label: '失败', variant: 'warning'},
  cancelled: {label: '已取消', variant: 'neutral'},
};

const PROVIDER_LABELS: Record<Provider, string> = {
  evolink: 'EvoLink API',
  codex: 'Codex 本机',
  chatgpt: 'ChatGPT 网页',
};

export interface NextQueueModalProps {
  state: AppState;
  initialJobId?: string;
  onClose: () => void;
  onOpenAsset: (assetId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, error?: boolean) => void;
}

export function NextQueueModal({
  state,
  initialJobId,
  onClose,
  onOpenAsset,
  onRefresh,
  onNotify,
}: NextQueueModalProps) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [selectedId, setSelectedId] = useState<string | undefined>(initialJobId ?? state.jobs[0]?.id);
  const [pendingIds, setPendingIds] = useState<string[]>([]);

  const sortedJobs = useMemo(
    () =>
      [...state.jobs].sort((a, b) => {
        const aScore = ACTIVE_STATUSES.has(a.status) ? 2 : a.status === 'interrupted' ? 1 : 0;
        const bScore = ACTIVE_STATUSES.has(b.status) ? 2 : b.status === 'interrupted' ? 1 : 0;
        if (aScore !== bScore) return bScore - aScore;
        return b.createdAt - a.createdAt;
      }),
    [state.jobs],
  );

  const filteredJobs = useMemo(() => {
    return sortedJobs.filter(job => {
      if (filter === 'active') return ACTIVE_STATUSES.has(job.status);
      if (filter === 'attention') return job.status === 'interrupted' || job.status === 'failed';
      if (filter === 'done') return job.status === 'done';
      if (filter === 'hidden') return Boolean(job.hidden);
      return true;
    });
  }, [sortedJobs, filter]);

  const activeJob = useMemo(
    () => state.jobs.find(j => j.id === selectedId) ?? filteredJobs[0],
    [state.jobs, selectedId, filteredJobs],
  );

  const counts = useMemo(
    () => ({
      all: state.jobs.length,
      active: state.jobs.filter(j => ACTIVE_STATUSES.has(j.status)).length,
      attention: state.jobs.filter(j => j.status === 'interrupted' || j.status === 'failed').length,
      done: state.jobs.filter(j => j.status === 'done').length,
      hidden: state.jobs.filter(j => Boolean(j.hidden)).length,
    }),
    [state.jobs],
  );

  const runJobOp = async (
    job: Job,
    op: 'job.cancel' | 'job.reconcile' | 'job.retry' | 'job.hide' | 'job.openWeb' | 'job.switchProvider',
    provider?: Provider,
  ) => {
    if (pendingIds.includes(job.id)) return;
    setPendingIds(prev => [...prev, job.id]);
    try {
      const args: Record<string, unknown> = {id: job.id};
      if (op === 'job.cancel' || op === 'job.reconcile') {
        args.expectedAttempt = job.nativeId ?? job.nativeReverseId;
      } else if (op === 'job.switchProvider') {
        args.expectedAttempt = job.nativeId ?? job.nativeReverseId ?? null;
        args.provider = provider ?? (job.snapshot.provider === 'chatgpt' ? 'codex' : 'evolink');
      }
      await getTransport().rpc(op, args);
      await onRefresh();
      if (op === 'job.cancel') onNotify('已发送取消请求，等待通道回执');
      else if (op === 'job.reconcile') onNotify('已核对原任务状态');
      else if (op === 'job.retry') onNotify('已创建重试任务');
      else if (op === 'job.hide') onNotify(job.hidden ? '已恢复显示' : '已隐藏该记录');
      else if (op === 'job.switchProvider') onNotify('已切换到新通道');
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '任务操作失败', true);
    } finally {
      setPendingIds(prev => prev.filter(id => id !== job.id));
    }
  };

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
        aria-label="任务中心"
        className="w-[min(1260px,94vw)] h-[88dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-accent-muted text-accent inline-flex items-center justify-center">
              <ListChecks className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-primary">任务中心</h2>
              <p className="text-[11px] text-secondary">
                进行中 {counts.active} · 待核对/失败 {counts.attention} · 共 {counts.all} 条记录（进度均为估算，成片落盘才 100%）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              label="刷新状态"
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void onRefresh()}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭任务中心"
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Filter Bar */}
        <div className="px-5 py-2.5 border-b border-[var(--color-border)] bg-surface flex flex-wrap items-center gap-1.5 shrink-0">
          {(
            [
              {id: 'all', label: `全部 (${counts.all})`},
              {id: 'active', label: `进行中 (${counts.active})`},
              {id: 'attention', label: `需处理 (${counts.attention})`},
              {id: 'done', label: `已完成 (${counts.done})`},
              {id: 'hidden', label: `已隐藏 (${counts.hidden})`},
            ] as const
          ).map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`h-7 px-3 rounded-lg text-xs font-medium transition cursor-pointer ${
                filter === item.id
                  ? 'bg-accent-muted text-accent font-semibold'
                  : 'text-secondary hover:bg-muted hover:text-primary'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 2-Column Body: Left Job List + Right Detail Inspector */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)] overflow-hidden">
          <div className="h-full overflow-y-auto yz-scroll border-r border-[var(--color-border)] p-3 space-y-2 bg-surface">
            {filteredJobs.length === 0 ? (
              <div className="py-16 text-center text-xs text-secondary">当前筛选下没有任务记录</div>
            ) : (
              filteredJobs.map(job => {
                const selected = activeJob?.id === job.id;
                const statusInfo = STATUS_META[job.status];
                const isActive = ACTIVE_STATUSES.has(job.status);
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => setSelectedId(job.id)}
                    className={`w-full p-3 rounded-xl border text-left transition cursor-pointer space-y-1.5 ${
                      selected
                        ? 'bg-accent-muted/70 border-[var(--color-accent)] shadow-xs'
                        : 'bg-card border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isActive ? (
                          <Clock className="w-3.5 h-3.5 text-accent shrink-0 animate-pulse" />
                        ) : job.status === 'done' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : job.status === 'failed' || job.status === 'interrupted' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        ) : null}
                        <span className="text-xs font-semibold text-primary truncate">
                          {job.stage || job.kind}
                        </span>
                      </div>
                      <Badge variant={statusInfo.variant} label={statusInfo.label} />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-secondary">
                      <span>
                        {PROVIDER_LABELS[job.snapshot.provider ?? 'codex'] ?? job.snapshot.provider ?? 'codex'} · {job.snapshot.ratio}
                      </span>
                      <span className="tabular-nums">{dateLabel(job.createdAt)}</span>
                    </div>

                    {job.error && (
                      <div className="text-[11px] text-rose-600 line-clamp-1">{job.error}</div>
                    )}
                    {job.hidden && (
                      <div className="text-[10px] text-secondary">已隐藏</div>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Right Job Detail */}
          <div className="h-full overflow-y-auto yz-scroll p-5 bg-body">
            {!activeJob ? (
              <div className="h-full flex items-center justify-center text-xs text-secondary">
                在左侧选择一条任务查看详情
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-primary">{activeJob.stage || activeJob.kind}</h3>
                      <Badge
                        variant={STATUS_META[activeJob.status].variant}
                        label={STATUS_META[activeJob.status].label}
                      />
                    </div>
                    <span className="text-xs text-secondary tabular-nums">ID: {activeJob.id.slice(0, 12)}</span>
                  </div>

                  {/* Action Buttons per B5 contract */}
                  <div className="flex flex-wrap gap-2">
                    {(ACTIVE_STATUSES.has(activeJob.status) || activeJob.status === 'interrupted') && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          label="核对原任务"
                          icon={<RefreshCw className="w-3.5 h-3.5" />}
                          isDisabled={pendingIds.includes(activeJob.id)}
                          onClick={() => void runJobOp(activeJob, 'job.reconcile')}
                        />
                        <Button
                          variant="destructive"
                          size="sm"
                          label="取消任务"
                          icon={<Square className="w-3.5 h-3.5" />}
                          isDisabled={pendingIds.includes(activeJob.id)}
                          onClick={() => void runJobOp(activeJob, 'job.cancel')}
                        />
                      </>
                    )}
                    {(activeJob.status === 'failed' || activeJob.status === 'cancelled') && (
                      <Button
                        variant="primary"
                        size="sm"
                        label="重新生成"
                        icon={<RotateCcw className="w-3.5 h-3.5" />}
                        isDisabled={pendingIds.includes(activeJob.id)}
                        onClick={() => void runJobOp(activeJob, 'job.retry')}
                      />
                    )}
                    {(activeJob.status === 'failed' || activeJob.status === 'interrupted') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        label={activeJob.snapshot.provider === 'evolink' ? '改用 Codex 通道' : '改用 EvoLink 通道'}
                        icon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                        isDisabled={pendingIds.includes(activeJob.id)}
                        onClick={() =>
                          void runJobOp(
                            activeJob,
                            'job.switchProvider',
                            activeJob.snapshot.provider === 'evolink' ? 'codex' : 'evolink',
                          )
                        }
                      />
                    )}
                    {activeJob.snapshot.provider === 'chatgpt' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        label="打开 ChatGPT 原页"
                        icon={<ExternalLink className="w-3.5 h-3.5" />}
                        isDisabled={pendingIds.includes(activeJob.id)}
                        onClick={() => void runJobOp(activeJob, 'job.openWeb')}
                      />
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      label={activeJob.hidden ? '恢复显示' : '隐藏记录'}
                      icon={activeJob.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      isDisabled={pendingIds.includes(activeJob.id)}
                      onClick={() => void runJobOp(activeJob, 'job.hide')}
                    />
                  </div>

                  {activeJob.error && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                      {activeJob.error}
                    </div>
                  )}
                </div>

                {/* Output Results */}
                {activeJob.resultIds && activeJob.resultIds.length > 0 && (
                  <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
                    <div className="text-xs font-semibold text-primary">
                      生成结果 ({activeJob.resultIds.length} 张)
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {activeJob.resultIds.map(assetId => (
                        <button
                          key={assetId}
                          type="button"
                          onClick={() => onOpenAsset(assetId)}
                          className="aspect-[3/4] rounded-xl overflow-hidden bg-muted border border-[var(--color-border)] hover:border-[var(--color-accent)] transition cursor-pointer"
                        >
                          <AssetThumb assetId={assetId} alt="任务成片" fit="contain" className="w-full h-full" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Snapshot Details */}
                <div className="p-4 rounded-2xl bg-card border border-[var(--color-border)] space-y-2.5">
                  <div className="text-xs font-semibold text-primary">冻结快照参数</div>
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-[11px] text-secondary">执行通道</dt>
                      <dd className="text-primary font-medium">
                        {PROVIDER_LABELS[activeJob.snapshot.provider ?? 'codex'] ?? activeJob.snapshot.provider ?? 'codex'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-secondary">画幅 / 张数</dt>
                      <dd className="text-primary">
                        {activeJob.snapshot.ratio} · {activeJob.snapshot.count} 张
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-secondary">创建时间</dt>
                      <dd className="text-primary tabular-nums">{dateLabel(activeJob.createdAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-secondary">最后更新</dt>
                      <dd className="text-primary tabular-nums">{dateLabel(activeJob.updatedAt)}</dd>
                    </div>
                    {activeJob.evolinkReceipt?.taskId && (
                      <div className="col-span-2">
                        <dt className="text-[11px] text-secondary">EvoLink 回执</dt>
                        <dd className="text-primary font-mono text-[11px]">
                          {activeJob.evolinkReceipt.taskId}
                          {activeJob.evolinkReceipt.chargedCredits !== undefined
                            ? ` · 结算 ${activeJob.evolinkReceipt.chargedCredits} 积分`
                            : ''}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {(activeJob.reversePrompt || activeJob.snapshot.prompt) && (
                    <div className="pt-2 border-t border-[var(--color-border)] space-y-1">
                      <div className="text-[11px] font-semibold text-secondary">
                        {activeJob.reversePrompt ? '反推结果正文' : '任务提示词'}
                      </div>
                      <pre className="p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary whitespace-pre-wrap break-words max-h-52 overflow-y-auto yz-scroll font-sans">
                        {activeJob.reversePrompt || activeJob.snapshot.prompt}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
