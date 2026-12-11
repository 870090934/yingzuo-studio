import {ACTIVE_STATUSES} from '../shared/domain';
import type {AppState} from '../shared/types';

/** View of the state already loaded by the workbench. Reading it does not open a session or save a draft. */
export function selectWorkbenchView(state: AppState, favoritesOnly: boolean) {
  const currentCard = state.cards.find(card => card.id === state.prefs.quick.characterId && !card.deletedAt);
  const source = state.assets.find(asset => asset.id === state.draft.sourceId);
  const gallery = state.assets
    .filter(asset => !asset.deletedAt && asset.kind !== 'source' && (!favoritesOnly || asset.favorite))
    .sort((left, right) => right.createdAt - left.createdAt);
  const activeCount = state.jobs.filter(job => ACTIVE_STATUSES.has(job.status)).length;
  const latestReverse = state.jobs
    .filter(job => !job.draftTarget && !job.snapshot.structureAnalysis && job.reversePrompt && job.snapshot.sourceId === source?.id)
    .sort((left, right) => right.updatedAt - left.updatedAt)[0];

  return {currentCard, source, gallery, activeCount, latestReverse};
}
