import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const research = '48b35e5a461bb25b3c923275eb97cd26aa0981dd';
const evidencePath = 'collaboration/research/prompt-budget-01/visual-semantics/evidence/逐项证据.json';
function jsonAt(commit, path) {
  return JSON.parse(execFileSync('git', ['show', commit + ':' + path], { encoding: 'utf8' }));
}
const { rows, sourceAR } = jsonAt(research, evidencePath);
const arPath = 'collaboration/research/night-20261126/AR/四例.json';
const ar = jsonAt(sourceAR, arPath).find(c => c.caseId === 'AR02');
const camera = rows.PB06.owners.find(o => o.owner === 'camera_variation');
const historical = {
  source: { research, evidencePath, sourceAR, arPath },
  PS01: camera,
  briefs: rows.PB06.briefs.filter(c => ['PS13', 'PS43'].includes(c.id)),
  PB07: rows.PB07.original,
  AR02: { name: ar.name, intent: ar.intent, scene: ar.scene, locks: ar.locks, shots: ar.shots },
  shotExpectations: rows.PB09.map(({ shotId, revision, visible, full }) => ({ shotId, revision, visible, full })),
};
writeFileSync(new URL('./fixed-input.json', import.meta.url), JSON.stringify(historical, null, 2) + '\n');

