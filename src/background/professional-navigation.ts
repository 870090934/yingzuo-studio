import {workspaceParameterLibraries, validateSavedParameters, type SavedParameters} from '../shared/parameter-catalog';
import {workbenchConfigOwners, type ProfessionalLibraryDefinition, type ProfessionalLibraryDirectoryEntry, type ProfessionalLibraryIdentity, type ProfessionalNavigationTarget, type ProfessionalNavigationView} from '../shared/professional-navigation';
import {customPresetGroups,defaultCustomPresetGroup,initialConfig,validCustomPresetGroup,type ConfigState,type Library} from '../shared/configurator';
import type {Store} from './store';
const favoriteOwnersKey='professional-directory:favorites';

function stale(): never {
  throw new Error('专业库或方案版本已变化，请返回目录重新选择');
}

function presetFavorites(config:ConfigState,library:Library):Set<string>{
  return new Set(config.savedFavoritesInitialized?config.favorites:
    [...config.favorites,...library.presets.filter(preset=>preset.custom).map(preset=>preset.id)]);
}

async function readLibraryDefinition(store: Pick<Store, 'get'>, owner: string):
  Promise<ProfessionalLibraryDefinition & {favorites: readonly string[];presetGroups: string[]}> {
  if (!Object.hasOwn(workspaceParameterLibraries, owner)) return stale();
  const base = workspaceParameterLibraries[owner];
  const value = (await store.get('meta', 'parameter-library:' + owner))?.value as SavedParameters | undefined;
  if (value !== undefined) {
    if (value.id !== owner) return stale();
    validateSavedParameters(value);
  }
  const library = value?.config.library ?? base;
  if (library.library_id !== owner) return stale();
  return {identity: {owner, libraryVersion: library.version, ownerRevision: value?.version ?? 0},
    definition: library, favorites: value?[...presetFavorites(value.config,library)]:[],
    presetGroups:customPresetGroups(value?.config??{},library)};
}

async function requireLibraryDefinition(store: Pick<Store, 'get'>, raw: unknown): Promise<ProfessionalLibraryDefinition> {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length !== 3) return stale();
  const identity = raw as ProfessionalLibraryIdentity;
  if (typeof identity.owner !== 'string' || typeof identity.libraryVersion !== 'string' ||
      !Number.isSafeInteger(identity.ownerRevision) || identity.ownerRevision < 0) return stale();
  const current = await readLibraryDefinition(store, identity.owner);
  if (current.identity.libraryVersion !== identity.libraryVersion ||
      current.identity.ownerRevision !== identity.ownerRevision) return stale();
  return {identity:current.identity,definition:current.definition};
}

function directoryEntry({identity, definition: library, favorites=[],presetGroups=[]}: ProfessionalLibraryDefinition & {favorites?:readonly string[];presetGroups?:string[]},favoriteOwner=false): ProfessionalLibraryDirectoryEntry {
  return {
    library: identity,
    name: library.name,
    ...(favoriteOwner?{favorite:true as const}:{}),
    fields: library.variables.map(row => ({id: row.id, name: row.name,
      layer: !!library.repeat && row.scope === library.repeat.scope})),
    ...(presetGroups.length?{presetGroups}:{}),
    presets: library.presets.map(({id, name,category,custom}) => ({id, name,
      ...(custom&&category&&category!==defaultCustomPresetGroup?{group:category}:{}),
      ...(custom?{custom:true as const}:{}),...(favorites.includes(id)?{favorite:true as const}:{})})),
  };
}

async function workbenchConfiguration(store:Pick<Store,'get'>,id:string):Promise<SavedParameters>{
  const row=await store.get('meta','parameter-library:'+id);
  const library=workspaceParameterLibraries[id];
  if(!row)return {id,version:0,config:{...initialConfig(library),library}};
  const record=row.value as SavedParameters;
  if(record?.id!==id)return stale();
  validateSavedParameters(record);
  return record;
}

export async function professionalNavigationRequest(store: Pick<Store, 'get'>, raw: unknown):
  Promise<ProfessionalLibraryDirectoryEntry[] | ProfessionalNavigationView | ProfessionalLibraryDefinition | SavedParameters[]> {
  const request = raw as {op?: unknown; target?: ProfessionalNavigationTarget; library?: unknown} | null;
  if(request?.op==='configurations'&&Object.keys(request).length===1)return Promise.all(workbenchConfigOwners.map(id=>workbenchConfiguration(store,id)));
  if (request?.op === 'list' && Object.keys(request).length === 1) {
    const owners=readFavoriteOwners((await store.get('meta',favoriteOwnersKey))?.value);
    return Promise.all(Object.keys(workspaceParameterLibraries).map(async owner=>
      directoryEntry(await readLibraryDefinition(store, owner),owners.has(owner))));
  }
  if (request?.op === 'definition' && Object.keys(request).length === 2) {
    return structuredClone(await requireLibraryDefinition(store, request.library));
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
  if (target.kind !== 'library' ||
      Object.keys(target).some(key => !['kind', 'library', 'fieldId', 'presetId'].includes(key))) return stale();
  const current = directoryEntry(await requireLibraryDefinition(store, library));
  if (target.fieldId !== undefined && target.presetId !== undefined) return stale();
  const field = target.fieldId === undefined ? undefined : current.fields.find(row => row.id === target.fieldId && !row.layer);
  const preset = target.presetId === undefined ? undefined : current.presets.find(row => row.id === target.presetId);
  if (target.fieldId !== undefined && !field || target.presetId !== undefined && !preset) return stale();
  return {target, name: current.name, detail: field?.name ?? preset?.name};
}

function readFavoriteOwners(value:unknown):Set<string>{
  return new Set(Array.isArray(value)?value.filter(id=>typeof id==='string'&&Object.hasOwn(workspaceParameterLibraries,id)):[]);
}

export async function professionalFavoriteRequest(store:Pick<Store,'get'|'write'>,raw:unknown){
  const request=raw as {op:unknown;library:unknown;presetId?:unknown;favorite:unknown}|null;
  if(request?.op!=='favorite'||typeof request.favorite!=='boolean'||
     Object.keys(request).some(key=>!['op','library','presetId','favorite'].includes(key))||
     (request.presetId!==undefined&&typeof request.presetId!=='string'))return stale();
  const {identity,definition}=await requireLibraryDefinition(store,request.library);
  const {owner,ownerRevision}=identity;
  const presetId=request.presetId as string|undefined;
  if(presetId!==undefined&&!definition.presets.some(item=>item.id===presetId))return stale();
  const key='parameter-library:'+owner;
  const writes:Parameters<Store['write']>[0]=[{table:'meta',id:key,update:(current:{value:SavedParameters}|undefined)=>{
    const saved=current?.value;
    if(saved)validateSavedParameters(saved);
    if((saved&&saved.id!==owner)||(saved?.version??0)!==ownerRevision||
       (saved?.config.library??workspaceParameterLibraries[owner]).version!==identity.libraryVersion)
      return stale();
    if(presetId===undefined)return;
    const config=saved?.config??initialConfig(definition);
    const favorites=presetFavorites(config,definition);
    if(favorites.has(presetId)===request.favorite)return;
    if(request.favorite)favorites.add(presetId);
    else favorites.delete(presetId);
    return {id:key,value:{id:owner,version:ownerRevision+1,config:{...config,savedFavoritesInitialized:true,favorites:[...favorites]}}};
  }}];
  if(presetId===undefined)writes.push({table:'meta',id:favoriteOwnersKey,update:(current:{value:unknown}|undefined)=>{
    const owners=readFavoriteOwners(current?.value);
    if(owners.has(owner)===request.favorite)return;
    if(request.favorite)owners.add(owner);
    else owners.delete(owner);
    return {id:favoriteOwnersKey,value:[...owners]};
  }});
  await store.write(writes);
  return true;
}

export async function professionalPresetGroupRequest(store:Pick<Store,'get'|'write'>,raw:unknown){
  const request=raw as {op?:unknown;library?:unknown;group?:unknown;presetId?:unknown}|null;
  const create=request?.op==='preset-group.create';
  if(!request||(create?Object.keys(request).length!==3||!validCustomPresetGroup(request.group):
     request.op!=='preset-group.assign'||Object.keys(request).length!==4||typeof request.presetId!=='string'||
     typeof request.group!=='string'))throw Error('预设子栏目无效');
  const group=request.group as string;
  const {identity,definition}=await requireLibraryDefinition(store,request.library);
  const {owner,ownerRevision}=identity;
  const key='parameter-library:'+owner;
  await store.write([{table:'meta',id:key,update:(current:{value:SavedParameters}|undefined)=>{
    const saved=current?.value;
    if(saved)validateSavedParameters(saved);
    if((saved&&saved.id!==owner)||(saved?.version??0)!==ownerRevision||
       (saved?.config.library??workspaceParameterLibraries[owner]).version!==identity.libraryVersion)return stale();
    const config=saved?.config??initialConfig(definition);
    const groups=customPresetGroups(config,definition);
    let updated:ConfigState;
    if(create){
      if(groups.includes(group))throw Error('同名子栏目已存在');
      if((config.presetGroups?.length??0)>=100)throw Error('此专业库已有 100 个自建子栏目');
      updated={...config,presetGroups:[...(config.presetGroups??[]),group]};
    }else{
      const preset=definition.presets.find(item=>item.id===request.presetId&&item.custom);
      if(!preset||group!==''&&!groups.includes(group))throw Error('预设或目标子栏目已变化，请重新选择');
      const category=group||defaultCustomPresetGroup;
      if(preset.category===category)return;
      updated={...config,library:{...definition,presets:definition.presets.map(item=>
        item.id===preset.id?{...item,category}:item)}};
    }
    const next={id:owner,version:ownerRevision+1,config:updated};
    validateSavedParameters(next);
    return {id:key,value:next};
  }}]);
  return true;
}
