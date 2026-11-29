import {workspaceParameterLibraries, validateSavedParameters, type SavedParameters} from '../shared/parameter-catalog';
import type {ProfessionalLibraryDirectoryEntry, ProfessionalNavigationTarget, ProfessionalNavigationView} from '../shared/professional-navigation';
import type {Store} from './store';

function stale(): never {
  throw new Error('专业库或方案版本已变化，请返回目录重新选择');
}

async function libraryEntry(store: Pick<Store, 'get'>, owner: string): Promise<ProfessionalLibraryDirectoryEntry> {
  if (!Object.hasOwn(workspaceParameterLibraries, owner)) return stale();
  const base = workspaceParameterLibraries[owner];
  const value = (await store.get('meta', 'parameter-library:' + owner))?.value as SavedParameters | undefined;
  if (value !== undefined) {
    if (value.id !== owner) return stale();
    validateSavedParameters(value);
  }
  const library = value?.config.library ?? base;
  if (library.library_id !== owner) return stale();
  return {
    library: {owner, libraryVersion: library.version, ownerRevision: value?.version ?? 0},
    name: library.name,
    fields: library.variables.map(row => ({id: row.id, name: row.name,
      layer: !!library.repeat && row.scope === library.repeat.scope})),
    presets: library.presets.map(({id, name}) => ({id, name})),
  };
}

export async function professionalNavigationRequest(store: Pick<Store, 'get'>, raw: unknown):
  Promise<ProfessionalLibraryDirectoryEntry[] | ProfessionalNavigationView> {
  const request = raw as {op?: unknown; target?: ProfessionalNavigationTarget} | null;
  if (request?.op === 'list' && Object.keys(request).length === 1) {
    return Promise.all(Object.keys(workspaceParameterLibraries).map(owner => libraryEntry(store, owner)));
  }
  if (request?.op !== 'check' || !request.target || Object.keys(request).length !== 2) return stale();
  const target = request.target;
  if (target.kind === 'template') {
    if (Object.keys(target).length !== 4 || typeof target.id !== 'string' ||
        (target.templateKind !== 'generation' && target.templateKind !== 'body') ||
        !Number.isSafeInteger(target.version)) return stale();
    const template = await store.get('templates', target.id);
    if (!template || template.deletedAt !== undefined || template.kind !== target.templateKind ||
      template.version !== target.version) return stale();
    return {target, name: template.name, detail: template.description};
  }
  const {library} = target;
  if (target.kind !== 'library' || !library || typeof library.owner !== 'string' ||
      Object.keys(library).length !== 3 ||
      Object.keys(target).some(key => !['kind', 'library', 'fieldId', 'presetId'].includes(key))) return stale();
  const current = await libraryEntry(store, library.owner);
  if (current.library.libraryVersion !== library.libraryVersion || current.library.ownerRevision !== library.ownerRevision) return stale();
  if (target.fieldId !== undefined && target.presetId !== undefined) return stale();
  const field = target.fieldId === undefined ? undefined : current.fields.find(row => row.id === target.fieldId && !row.layer);
  const preset = target.presetId === undefined ? undefined : current.presets.find(row => row.id === target.presetId);
  if (target.fieldId !== undefined && !field || target.presetId !== undefined && !preset) return stale();
  return {target, name: current.name, detail: field?.name ?? preset?.name};
}
