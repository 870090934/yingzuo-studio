// Common to the offline Ledger and the isolated research-fixture runner.
export const targetFields = Object.freeze([
  'draftId', 'draftRevision', 'draftEpoch', 'shotId', 'shotRevision', 'personInstance',
  'personInstanceRevision', 'characterCardId', 'characterRevision', 'wardrobeRevision',
  'leafRegionId', 'leafRegionRevision'
]);
export const requestFields = Object.freeze(['operation', 'owner', 'semanticProperty', 'optionId', 'channel']);
export const coordinateFields = Object.freeze([...targetFields, ...requestFields]);

const concrete = value => (typeof value === 'string' && value.trim().length > 0 && !value.includes('*'))
  || (Number.isSafeInteger(value) && value > 0);
const matches = (a, b, fields) => fields.every(key => Object.hasOwn(a,key) && concrete(a[key])
  && Object.hasOwn(b,key) && a[key] === b[key]);

export function exactGrant(request, currentTargets, grants) {
  if (!matches(request, request, coordinateFields)) return {reason:'malformed-key'};
  if (!currentTargets.some(t => matches(request, t, targetFields))) return {reason:'stale-request-target'};
  const active = grants.filter(g => matches(g, g, coordinateFields));
  if (grants.length && !active.length) return {reason:'malformed-key'};
  const exact = active.filter(g => matches(request, g, coordinateFields));
  if (exact.length === 1) return {grant:exact[0]};
  if (exact.length > 1) return {reason:'ambiguous-grant'};
  const otherRevision = coordinateFields.filter(key => key !== 'characterRevision');
  if (active.some(g => matches(request, g, otherRevision))) return {reason:'stale-grant-character-revision'};
  if (!active.some(g => g.shotId === request.shotId)) return {reason:'no-exact-grant-for-shot'};
  const scoped = active.filter(g => matches(request, g, [...targetFields, 'owner', 'operation', 'channel']));
  if (!scoped.length) return {reason:'no-exact-grant-for-target'};
  if (!scoped.some(g => g.semanticProperty === request.semanticProperty)) return {reason:'semantic-property-not-approved'};
  return {reason:'option-not-approved'};
}

export function ledgerCoordinates(a) {
  return {
    draftId:a.draft, draftRevision:a.draftRevision, draftEpoch:a.epoch, shotId:a.shot, shotRevision:a.shotRev,
    personInstance:a.instance, personInstanceRevision:a.instanceRev, characterCardId:a.card,
    characterRevision:a.cardRev, wardrobeRevision:a.wardrobeRev, leafRegionId:a.leaf, leafRegionRevision:a.leafRev,
    operation:a.operation, owner:a.owner, semanticProperty:a.property, optionId:a.option, channel:a.channel
  };
}
