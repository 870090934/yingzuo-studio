import {assetSummary, type AgentReader} from '../../../src/background/global-agent';
import {digest} from '../../../src/background/look-owners';
import type {VersionRef} from '../../../src/shared/global-agent';
import type {Creation} from '../../../src/shared/types';

type ArchivedCreation = Pick<Creation, 'id' | 'assetId' | 'jobId' | 'createdAt'>
  & Partial<Pick<Creation, 'snapshot' | 'effectivePrompt' | 'prompt' | 'actualReferenceIds'>>;
type ReadScope = {workspaceId: string; sessionId: string; revision: number; creation: VersionRef; references: readonly VersionRef[]};
type DraftValue = string | readonly string[] | number | boolean | null;
type FrozenField = {state: 'known'; value: DraftValue} | {state: 'unknown'};
type ChannelRole = 'source' | 'identity';
type ReferenceEvidence = {position: number; assetId: string; uploaded?: boolean; role?: ChannelRole};
type RequestBinding = {creationId: string; jobId: string; attemptId: string};
type RequestEvidence = RequestBinding & {rows: readonly ReferenceEvidence[]};

const unknown = {state: 'unknown'} as const;
const known = (value: DraftValue): FrozenField => ({state: 'known', value});
const sameRef = (a: VersionRef, b: VersionRef) => a.id === b.id && a.revision === b.revision;

export async function frozenReviewRef(creation: ArchivedCreation): Promise<VersionRef> {
  const revision = await digest([
    creation.id, creation.jobId, creation.assetId, creation.createdAt, creation.snapshot,
    creation.prompt, creation.effectivePrompt, creation.actualReferenceIds,
  ]);
  return {id: creation.id, revision};
}

// The binding must come from a trusted record of this exact result.
// The current Creation/Job storage cannot supply an immutable attempt binding for this view.
export function matchAttemptEvidence(
  references: readonly string[],
  binding?: RequestBinding,
  evidence?: RequestEvidence,
) {
  const matched = binding && evidence
    && binding.creationId === evidence.creationId
    && binding.jobId === evidence.jobId
    && binding.attemptId === evidence.attemptId
    ? evidence.rows : [];
  return references.map((assetId, index) => {
    const position = index + 1;
    const matches = matched.filter(row => row.position === position);
    const row = matches.length === 1 && matches[0].assetId === assetId ? matches[0] : undefined;
    return {
      assetId, position,
      uploaded: row?.uploaded === undefined ? unknown : known(row.uploaded),
      role: row?.role === undefined ? unknown : known(row.role),
    };
  });
}

export async function readFrozenPreview(
  reader: Pick<AgentReader, 'creation' | 'job' | 'asset'>,
  getScope: () => ReadScope | undefined,
  requested: VersionRef,
) {
  const scope = getScope();
  if (!scope || !sameRef(scope.creation, requested)) throw Error('DENIED');
  const {workspaceId, sessionId, revision} = scope;
  const creation: ArchivedCreation | undefined = await reader.creation(requested.id);
  if (!creation || !sameRef(await frozenReviewRef(creation), requested)) throw Error('STALE');

  const relatedJob = await reader.job(creation.jobId);
  const allowed = new Map(scope.references.map(ref => [ref.id, ref]));
  const references = creation.actualReferenceIds
    ? await Promise.all(matchAttemptEvidence(creation.actualReferenceIds).map(async row => {
      const expected = allowed.get(row.assetId);
      const asset = expected ? await reader.asset(row.assetId) : undefined;
      if (!expected || !asset || asset.deletedAt !== undefined || !sameRef(await assetSummary(asset), expected)) {
        return {position: row.position, state: 'unavailable'} as const;
      }
      return {...row, state: 'archived_selection'} as const;
    }))
    : undefined;
  const latest = await reader.creation(requested.id);
  if (!latest || !sameRef(await frozenReviewRef(latest), requested)) throw Error('STALE');
  const current = getScope();
  if (!current || current.workspaceId !== workspaceId || current.sessionId !== sessionId
    || current.revision !== revision || !sameRef(current.creation, requested)) throw Error('STALE');

  const board = creation.snapshot?.storyboard;
  const shot = board?.shot;
  const blocks = creation.snapshot?.inputs?.parameters;
  return {
    source: {...requested},
    recordedPrompt: creation.effectivePrompt !== undefined
      ? {form: 'effective', text: creation.effectivePrompt}
      : creation.prompt !== undefined ? {form: 'legacy_recorded', text: creation.prompt} : unknown,
    ratio: creation.snapshot?.ratio ?? unknown,
    provider: creation.snapshot?.provider ?? unknown,
    blocks: blocks?.map(block => ({
      owner: block.id, version: block.libraryVersion ?? unknown, text: block.text,
    })) ?? unknown,
    relatedJob: relatedJob?.resultIds.includes(creation.assetId) ? {state: 'linked'} : unknown,
    shot: board?.planId && shot?.id && Number.isInteger(board.revision) && Number.isInteger(board.position)
      ? {planId: board.planId, revision: board.revision, shotId: shot.id, position: board.position}
      : unknown,
    references: references ?? unknown,
  };
}

type Key = {owner: string; field: string; instanceId?: string; planId?: string; shotId?: string};
type Field = {key: Key; value: FrozenField; locked?: boolean};
type Projection = {workspaceId: string; targetId: string; targetRevision: string; source: VersionRef; fields: readonly Field[]};
type View = 'all' | 'configured' | 'changes';

function summarizeField(fields: readonly Field[]) {
  if (!fields.length) return {value: unknown, conflict: false};
  const value = fields[0].value;
  const signature = JSON.stringify(value);
  const conflict = fields.some(field => JSON.stringify(field.value) !== signature);
  return {value: conflict ? unknown : value, conflict};
}

export function compareAuthorizedProjections(current: Projection, candidate: Projection, view: View) {
  if (current.workspaceId !== candidate.workspaceId || current.targetId !== candidate.targetId
    || current.targetRevision !== candidate.targetRevision) throw Error('STALE');
  type Comparison = {key: Key; existing: Field[]; proposed: Field[]};
  const fields = new Map<string, Comparison>();
  const add = (field: Field, side: 'existing' | 'proposed') => {
    const key = field.key;
    const id = JSON.stringify([key.planId, key.shotId, key.owner, key.instanceId, key.field]);
    const pair = fields.get(id) ?? {key, existing: [], proposed: []};
    pair[side].push(field);
    fields.set(id, pair);
  };
  current.fields.forEach(field => add(field, 'existing'));
  candidate.fields.forEach(field => add(field, 'proposed'));
  return [...fields.keys()].sort().flatMap(id => {
    const {key, existing, proposed} = fields.get(id)!;
    const observed = summarizeField(existing);
    const proposal = summarizeField(proposed);
    const {value: before} = observed;
    const {value: after} = proposal;
    const lock = existing.some(field => field.locked === true) ? 'locked'
      : existing.length > 0 && existing.every(field => field.locked === false) ? 'unlocked' : 'unknown';
    const configured = existing.concat(proposed).some(field => field.value.state === 'known');
    const status = observed.conflict || proposal.conflict ? 'conflict'
      : before.state === 'unknown' || after.state === 'unknown' ? 'unknown'
      : JSON.stringify(before.value) === JSON.stringify(after.value) ? 'same'
      : lock === 'locked' ? 'locked' : 'changed';
    if ((view === 'configured' && !configured) || (view === 'changes' && status === 'same')) return [];
    return [{key: {...key}, before: structuredClone(before), after: structuredClone(after), lock, status,
      sources: [{...current.source}, {...candidate.source}]}];
  });
}
