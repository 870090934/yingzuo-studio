export type DraftStartupPreference = 'restore' | 'blank' | 'choose';
const startupKey = 'yingzuo.draft.startup-mode';
const lastKey = 'yingzuo.draft.last-selection';

export function draftStartupPreference(storage?: Pick<Storage, 'getItem'>): DraftStartupPreference {
  try {
    const current = (storage ?? localStorage).getItem(startupKey);
    return current === 'blank' || current === 'choose' ? current : 'restore';
  } catch { return 'restore'; }
}

export function storeDraftStartup(preference: DraftStartupPreference) {
  try { localStorage.setItem(startupKey, preference); }
  catch { /* The current window keeps the preference if its display storage is unavailable. */ }
}

export function lastDraftSelection(): unknown {
  try { return JSON.parse(localStorage.getItem(lastKey) ?? 'null'); }
  catch { return undefined; }
}

export function rememberDraftSelection(selection: unknown) {
  try { localStorage.setItem(lastKey, JSON.stringify(selection)); }
  catch { /* Per-window selections continue to live in sessionStorage. */ }
}
