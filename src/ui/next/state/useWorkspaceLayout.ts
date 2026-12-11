import {useCallback,useEffect,useState} from 'react';

export type NextThemeMode = 'light' | 'dark';
export type NextTopPage = 'workbench' | 'library' | 'people' | 'assets';

export interface WorkspaceLayoutState {
  theme: NextThemeMode;
  directorOpen: boolean;
  directorWidth: number;
  materialsWidth: number;
  worksWidth: number;
  professionalPinned: boolean;
}

const STORAGE_KEY = 'yingzuo.next.layout.v2';

const DEFAULT_LAYOUT: WorkspaceLayoutState = {
  theme: 'light',
  directorOpen: false,
  directorWidth: 360,
  materialsWidth: 390,
  worksWidth: 580,
  professionalPinned: false,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function loadLayout(): WorkspaceLayoutState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<WorkspaceLayoutState>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      directorOpen: parsed.directorOpen === true,
      directorWidth: clamp(Number(parsed.directorWidth) || DEFAULT_LAYOUT.directorWidth, 280, 520),
      materialsWidth: clamp(Number(parsed.materialsWidth) || DEFAULT_LAYOUT.materialsWidth, 280, 520),
      worksWidth: clamp(Number(parsed.worksWidth) || DEFAULT_LAYOUT.worksWidth, 320, 680),
      professionalPinned: parsed.professionalPinned === true,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function applyDocumentTheme(theme: NextThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function useWorkspaceLayout() {
  const [layout, setLayout] = useState<WorkspaceLayoutState>(loadLayout);

  useEffect(() => {
    applyDocumentTheme(layout.theme);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Storage quota or restricted mode should not block layout updates.
    }
  }, [layout]);

  const toggleTheme = useCallback(() => {
    setLayout(prev => ({...prev, theme: prev.theme === 'light' ? 'dark' : 'light'}));
  }, []);

  const toggleDirector = useCallback(() => {
    setLayout(prev => ({...prev, directorOpen: !prev.directorOpen}));
  }, []);

  const setDirectorOpen = useCallback((open: boolean) => {
    setLayout(prev => (prev.directorOpen === open ? prev : {...prev, directorOpen: open}));
  }, []);

  const setColumnWidth = useCallback((key: 'directorWidth' | 'materialsWidth' | 'worksWidth', width: number) => {
    const bounds = key === 'worksWidth' ? [300, 720] : [260, 560];
    setLayout(prev => ({...prev, [key]: clamp(width, bounds[0], bounds[1])}));
  }, []);

  const setProfessionalPinned = useCallback((pinned: boolean) => {
    setLayout(prev => (prev.professionalPinned === pinned ? prev : {...prev, professionalPinned: pinned}));
  }, []);

  return {
    layout,
    toggleTheme,
    toggleDirector,
    setDirectorOpen,
    setColumnWidth,
    setProfessionalPinned,
  };
}
