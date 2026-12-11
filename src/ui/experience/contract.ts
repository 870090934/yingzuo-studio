import type {ReactNode} from 'react';

/** Hosted presentation with explicit action callbacks. */
export type ExperiencePage = 'workbench' | 'libraries' | 'characters' | 'assets';
export type WorkbenchRegion = 'director' | 'references' | 'config' | 'editor' | 'works';
export type ExperienceTheme = 'system' | 'light' | 'dark';
export type LayoutScope = 'standard' | 'series' | WorkbenchRegion;
export type ExecutionIntent = 'prepare' | 'pipeline' | 'generate';
export type ExperienceEntryIntent = 'browse' | 'pickForWorkbench';
export type GenerationShortcut = 'off' | 'KeyG' | 'KeyJ';

/** Layout scope stores only viewport preferences, no draft ID or approval. */
export interface ExperienceLayout {
  readonly weights: readonly number[];
  readonly collapsed: readonly WorkbenchRegion[];
  readonly leftVisible?: boolean;
  readonly rightVisible?: boolean;
}

export interface ExperienceSurfaceContext {
  readonly scope: ExperiencePage | WorkbenchRegion;
  readonly visible: boolean;
  readonly expanded: boolean;
  readonly entryIntent: ExperienceEntryIntent;
  /** The outer stable scroll root. Optional before mount. */
  getScrollHost(): HTMLElement | null;
  /** Focus original permitted anchor, then the related heading. */
  restoreFocus(opener?: HTMLElement | null): void;
  /** Return to the host workbench and focus its original page-entry trigger. */
  returnToWorkbench(): void;
}

export type ExperienceCommand =
  | {readonly available: true; readonly run: () => void}
  | {readonly available: false; readonly reason: string};

export type ExperienceRegionSlot = (context: ExperienceSurfaceContext) => {
  readonly content: ReactNode;
  readonly left?: ReactNode;
  readonly right?: ReactNode;
};

export interface ExperienceShellProps {
  readonly theme: {readonly value: ExperienceTheme; set(value: ExperienceTheme): void};
  readonly shortcuts?: {readonly generation: GenerationShortcut; setGeneration(value: GenerationShortcut): void};
  readonly surface: {
    readonly title: string;
    readonly mode: 'single' | 'series';
    readonly modeChange: (mode: 'single' | 'series') => void;
    readonly draftLabel: string;
    readonly toolbar?: ReactNode;
    readonly actions?: {readonly draft?: ExperienceCommand; readonly save?: ExperienceCommand; readonly history?: ExperienceCommand};
    readonly seriesTrack?: ReactNode;
  };
  readonly regions: Readonly<Record<WorkbenchRegion, ExperienceRegionSlot>>;
  readonly workspace?: {
    readonly id: string;
    readonly title: string;
    readonly content: ReactNode;
    close(): void;
  };
  readonly pages: Readonly<Record<Exclude<ExperiencePage, 'workbench'>, (context: ExperienceSurfaceContext) => ReactNode>>;
  /** App keeps the authoritative pick-flow meaning and records the original trigger. */
  readonly pageEntry?: {
    readonly page: 'characters' | 'assets' | 'libraries';
    readonly focusOnEntry?: HTMLElement | null;
    readonly focusKey?: string;
    readonly intent: ExperienceEntryIntent;
    readonly origin?: HTMLElement | null;
  };
  readonly dock: {
    readonly shooting?: ReactNode;
    readonly summary?: string;
    /** Original format, provider and preparation controls, with original actions. */
    readonly controls?: ReactNode;
    readonly scopeText: string;
    readonly generateLabel: string;
    readonly execution: Readonly<Record<ExecutionIntent, ExperienceCommand>>;
    readonly reverse: ExperienceCommand;
    readonly preview: ExperienceCommand;
    readonly tasks: ExperienceCommand;
  };
  readonly tools: {
    readonly tasks?: ExperienceCommand;
    readonly taskCount?: number;
    readonly settings: ExperienceCommand;
    readonly search?: ExperienceCommand;
    readonly notices?: ExperienceCommand;
    readonly accountStatus?: string;
    readonly minimize?: ReactNode;
  };
  readonly layoutPreferences?: {
    read(scope: LayoutScope): ExperienceLayout | undefined;
    save(scope: LayoutScope, layout: ExperienceLayout): void;
  };
  readonly onPageChange?: (page: ExperiencePage) => void;
}
