import {useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {
  FolderKanban,
  Layers,
  Moon,
  Palette,
  PanelLeft,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  Wrench,
} from 'lucide-react';
import type {Batch} from '../../../shared/types';
import type {NextThemeMode,NextTopPage} from '../state/useWorkspaceLayout';

export interface TopBarProps {
  page: NextTopPage;
  onPageChange: (page: NextTopPage) => void;
  batch: Batch;
  onBatchChange: (batch: Batch) => void;
  directorOpen: boolean;
  onToggleDirector: () => void;
  activeTaskCount: number;
  attentionTaskCount: number;
  bridgeConnected?: boolean;
  theme: NextThemeMode;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenQueue: () => void;
  onOpenSettings: () => void;
  onOpenTool: (tool: string) => void;
  onSwitchLegacy: () => void;
}

const NAV_ITEMS: {id: NextTopPage; label: string}[] = [
  {id: 'workbench', label: '工作台'},
  {id: 'library', label: '专业库'},
  {id: 'people', label: '人物卡'},
  {id: 'assets', label: '我的资产'},
];

const EXTRA_TOOLS: {id: string; label: string; desc: string}[] = [
  {id: 'recipes', label: '配方与方案库', desc: '生图正文、反推方案、继续创作模板'},
  {id: 'category-reverse', label: '分类反推', desc: '按类目拆解并收录参考素材'},
  {id: 'color-studio', label: '色彩工作室', desc: '独立色卡提取与摄影色彩管理'},
  {id: 'structure', label: '画面结构分析', desc: '提取构图、景别与主体结构'},
  {id: 'series', label: '系列分镜策划', desc: '多镜头系列分镜与导出'},
  {id: 'budget', label: '执行预览与预算', desc: '查看最终发送提示词与 Token 预算'},
  {id: 'draft', label: '多草稿管理', desc: '切换或新建独立工作草稿'},
];

export function TopBar({
  page,
  onPageChange,
  batch,
  onBatchChange,
  directorOpen,
  onToggleDirector,
  activeTaskCount,
  attentionTaskCount,
  bridgeConnected,
  theme,
  onToggleTheme,
  onOpenSearch,
  onOpenQueue,
  onOpenSettings,
  onOpenTool,
  onSwitchLegacy,
}: TopBarProps) {
  const [toolsOpen, setToolsOpen] = useState(false);

  return (
    <header className="h-12 shrink-0 px-3 bg-surface border-b border-[var(--color-border)] flex items-center justify-between gap-3 select-none">
      {/* Left: Brand + Director Toggle + Primary Nav */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onToggleDirector}
          title={directorOpen ? '收起左侧导演栏' : '展开左侧导演栏'}
          aria-pressed={directorOpen}
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
            directorOpen
              ? 'bg-accent-muted text-accent border-[var(--color-border-emphasized)]'
              : 'bg-surface text-secondary border-[var(--color-border)] hover:bg-muted hover:text-primary'
          }`}
        >
          <PanelLeft className="w-3.5 h-3.5" />
          <span>导演</span>
        </button>

        <div className="flex items-center gap-2 pl-1 pr-2">
          <span className="w-6 h-6 rounded-lg bg-accent-bg text-on-accent inline-flex items-center justify-center text-xs font-bold shadow-xs">
            映
          </span>
          <span className="font-bold text-sm tracking-tight text-primary whitespace-nowrap">映作</span>
        </div>

        <nav className="flex items-center gap-1" aria-label="主导航">
          {NAV_ITEMS.map(item => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onPageChange(item.id)}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-accent-muted text-accent font-semibold'
                    : 'text-secondary hover:bg-muted hover:text-primary'
                }`}
              >
                {item.id === 'workbench' && <Sparkles className="w-3.5 h-3.5" />}
                {item.id === 'library' && <Layers className="w-3.5 h-3.5" />}
                {item.id === 'people' && <Users className="w-3.5 h-3.5" />}
                {item.id === 'assets' && <FolderKanban className="w-3.5 h-3.5" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Center: Single / Series switcher on Workbench */}
      {page === 'workbench' && (
        <div
          className="hidden xl:inline-flex items-center p-0.5 rounded-lg bg-muted border border-[var(--color-border)]"
          role="group"
          aria-label="创作模式"
        >
          <button
            type="button"
            onClick={() => onBatchChange('variants')}
            className={`h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer ${
              batch === 'variants'
                ? 'bg-surface text-accent shadow-xs font-semibold'
                : 'text-secondary hover:text-primary'
            }`}
          >
            单张
          </button>
          <button
            type="button"
            onClick={() => onBatchChange('series')}
            className={`h-7 px-3 rounded-md text-xs font-medium transition cursor-pointer ${
              batch === 'series'
                ? 'bg-surface text-accent shadow-xs font-semibold'
                : 'text-secondary hover:text-primary'
            }`}
          >
            系列分镜
          </button>
        </div>
      )}

      {/* Right: Search, Tasks, Tools, Theme, Settings, Legacy Fallback */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          className="hidden md:inline-flex items-center gap-2 h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)] text-xs text-secondary hover:text-primary hover:border-[var(--color-border-emphasized)] transition cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" />
          <span>搜索素材、方案、人物…</span>
          <kbd className="text-[11px] opacity-70 font-mono pl-1">Ctrl K</kbd>
        </button>

        <button
          type="button"
          onClick={onOpenQueue}
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs font-medium text-primary hover:bg-muted transition cursor-pointer"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              attentionTaskCount > 0
                ? 'bg-amber-500'
                : activeTaskCount > 0
                  ? 'bg-accent-bg animate-pulse'
                  : bridgeConnected
                    ? 'bg-emerald-500'
                    : 'bg-zinc-400'
            }`}
          />
          <span>任务</span>
          <Badge
            variant={attentionTaskCount > 0 ? 'warning' : activeTaskCount > 0 ? 'info' : 'neutral'}
            label={String(activeTaskCount + attentionTaskCount)}
          />
        </button>

        {/* More tools dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setToolsOpen(prev => !prev)}
            aria-expanded={toolsOpen}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-surface border border-[var(--color-border)] text-xs font-medium text-secondary hover:text-primary hover:bg-muted transition cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>工具</span>
          </button>
          {toolsOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setToolsOpen(false)} />
              <div className="absolute right-0 top-10 z-40 w-64 p-1.5 rounded-xl bg-popover border border-[var(--color-border-emphasized)] shadow-lg">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-secondary">专业与管理工具</div>
                {EXTRA_TOOLS.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenTool(item.id);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-muted transition cursor-pointer flex flex-col gap-0.5"
                  >
                    <span className="text-xs font-medium text-primary flex items-center gap-1.5">
                      {item.id === 'color-studio' && <Palette className="w-3.5 h-3.5 text-accent" />}
                      {item.label}
                    </span>
                    <span className="text-[11px] text-secondary">{item.desc}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          label={theme === 'light' ? '切换深色模式' : '切换粉白浅色模式'}
          icon={theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          onClick={onToggleTheme}
        />

        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          label="工作台设置"
          icon={<Settings className="w-4 h-4" />}
          onClick={onOpenSettings}
        />

        <button
          type="button"
          onClick={onSwitchLegacy}
          title="临时切回旧版五栏工作台对照"
          className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-[11px] text-secondary hover:text-primary hover:bg-muted transition cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span>旧版</span>
        </button>
      </div>
    </header>
  );
}
