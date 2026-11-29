import {draftSignature} from '../shared/draft-comparison';
import type {
  DirectorConversation, DirectorConversationView, DirectorMessage, DirectorPreference,
  DirectorPreferenceView, DirectorProject, DirectorProjectScope, DirectorWorkspaceReceipt,
  DirectorWorkspaceRequest, DirectorWorkspaceView,
} from '../shared/director-workspace';
import type {Store} from './store';

const storageKey = 'director:workspace:v1';
const emptyPreferences = (): DirectorPreferenceView => ({revision: 0, items: []});
interface ConversationRecord {
  conversation: DirectorConversation;
  messages: DirectorMessage[];
}
interface Workspace {
  schema: 1;
  projects: DirectorProject[];
  conversations: ConversationRecord[];
  preferences: {projectId: DirectorProjectScope; value: DirectorPreferenceView}[];
  receipts: {signature: string; receipt: DirectorWorkspaceReceipt}[];
}

type Mutation = Exclude<DirectorWorkspaceRequest, {op: 'list' | 'read' | 'check'}>;
type Result = DirectorWorkspaceView | DirectorConversationView | DirectorWorkspaceReceipt | null;
function fail(code: string, message: string): never {
  throw Object.assign(new Error(message), {code});
}
function invalid(): never {
  return fail('DIRECTOR_WORKSPACE_INVALID', '导演项目或会话请求格式无效');
}
function unavailable(): never {
  return fail('DIRECTOR_SCOPE_NOT_FOUND', '当前项目中没有这份导演记录');
}
function stale(): never {
  return fail('DIRECTOR_WORKSPACE_STALE', '导演记录已在其他窗口更改，请重新核对');
}
function readWorkspace(row: {value: unknown} | undefined): Workspace {
  if (!row) return {schema: 1, projects: [], conversations: [], preferences: [], receipts: []};
  const data = row.value as Workspace | null;
  if (data?.schema !== 1) return fail('DIRECTOR_WORKSPACE_VERSION', '无法读取此版本的导演项目资料');
  return data;
}
function readId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(value)) return invalid();
  return value;
}
function readScope(value: unknown): DirectorProjectScope {
  return value === null ? null : readId(value);
}
function readText(value: unknown, limit: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) return invalid();
  return value.trim();
}
function readRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return invalid();
  return value;
}
function readPreference(value: unknown): DirectorPreference {
  const item = value as DirectorPreference;
  if (!item || Object.keys(item).length !== 2) return invalid();
  if (item.key === 'detail' && (item.value === 'concise' || item.value === 'detailed')) return item;
  if (item.key === 'explainChoices' && typeof item.value === 'boolean') return item;
  return invalid();
}
const allowedKeys = {
  list: ['projectId'],
  read: ['projectId', 'conversationId'],
  check: ['projectId', 'operationId'],
  'create-project': ['operationId', 'name'],
  'create-conversation': ['operationId', 'projectId', 'title'],
  'delete-conversation': ['operationId', 'projectId', 'conversationId', 'expectedRevision'],
  append: ['operationId', 'projectId', 'conversationId', 'expectedRevision', 'role', 'text'],
  'set-preference': ['operationId', 'projectId', 'expectedRevision', 'preference', 'confirmed'],
  'clear-preference': ['operationId', 'projectId', 'expectedRevision', 'key', 'confirmed'],
} satisfies Record<DirectorWorkspaceRequest['op'], string[]>;

function parse(input: unknown): DirectorWorkspaceRequest {
  const data = input as Record<string, unknown> | null;
  if (!data || typeof data.op !== 'string' || !Object.hasOwn(allowedKeys, data.op)) return invalid();
  const op = data.op as DirectorWorkspaceRequest['op'];
  const keys = allowedKeys[op];
  if (Object.keys(data).length !== keys.length + 1 || !keys.every(key => Object.hasOwn(data, key))) return invalid();
  if (op === 'create-project') return {op, operationId: readId(data.operationId), name: readText(data.name, 80)};
  const projectId = readScope(data.projectId);
  if (op === 'list') return {op, projectId};
  if (op === 'read') return {op, projectId, conversationId: readId(data.conversationId)};
  const operationId = readId(data.operationId);
  if (op === 'check') return {op, projectId, operationId};
  if (op === 'create-conversation') return {op, projectId, operationId, title: readText(data.title, 100)};
  const expectedRevision = readRevision(data.expectedRevision);
  if (op === 'delete-conversation') return {op, projectId, operationId, expectedRevision, conversationId: readId(data.conversationId)};
  if (op === 'append') {
    if (data.role !== 'user' && data.role !== 'assistant') return invalid();
    return {op, projectId, operationId, expectedRevision, conversationId: readId(data.conversationId),
      role: data.role, text: readText(data.text, 12_000)};
  }
  if (data.confirmed !== true) return invalid();
  if (op === 'set-preference') return {op, projectId, operationId, expectedRevision, preference: readPreference(data.preference), confirmed: true};
  if (data.key !== 'detail' && data.key !== 'explainChoices') return invalid();
  return {op, projectId, operationId, expectedRevision, key: data.key, confirmed: true};
}

function validateScope(data: Workspace, projectId: DirectorProjectScope) {
  if (projectId !== null && !data.projects.some(project => project.id === projectId)) unavailable();
}
function lookup(data: Workspace, scope: DirectorProjectScope, id: string) {
  const record = data.conversations.find(item => item.conversation.id === id && item.conversation.projectId === scope);
  return record ?? unavailable();
}
function lookupPreferences(data: Workspace, scope: DirectorProjectScope) {
  return data.preferences.find(item => item.projectId === scope)?.value ?? emptyPreferences();
}
function update(data: Workspace, request: Mutation): DirectorWorkspaceReceipt {
  const {op, operationId} = request;
  const projectId = request.op === 'create-project' ? null : request.projectId;
  const make = (entityId?: string, revision?: number) => ({operationId, projectId, action: op, entityId, revision});
  validateScope(data, projectId);

  if (request.op === 'create-project') {
    const id = crypto.randomUUID();
    data.projects.push({id, name: request.name});
    return make(id);
  }
  if (request.op === 'create-conversation') {
    const id = crypto.randomUUID();
    data.conversations.push({conversation: {id, projectId, title: request.title, revision: 0}, messages: []});
    return make(id, 0);
  }
  if (request.op === 'append' || request.op === 'delete-conversation') {
    const existing = lookup(data, projectId, request.conversationId);
    if (existing.conversation.revision !== request.expectedRevision) return stale();
    const revision = existing.conversation.revision + 1;
    if (request.op === 'delete-conversation') {
      data.conversations = data.conversations.filter(item => item !== existing);
    } else {
      existing.messages.push({id: operationId, role: request.role, text: request.text});
      existing.conversation.revision = revision;
    }
    return make(existing.conversation.id, revision);
  }
  const value = lookupPreferences(data, projectId);
  if (value.revision !== request.expectedRevision) return stale();
  const key = request.op === 'set-preference' ? request.preference.key : request.key;
  const items = value.items.filter(item => item.key !== key);
  if (request.op === 'set-preference') items.push(request.preference);
  const revision = value.revision + 1;
  data.preferences = data.preferences.filter(item => item.projectId !== projectId);
  data.preferences.push({projectId, value: {revision, items}});
  return make(undefined, revision);
}

/** Registered only from the trusted standalone workbench. This service never dispatches an Agent or writes a draft. */
export async function directorWorkspaceRequest(store: Store, input: unknown): Promise<Result> {
  const request = parse(input);
  if (request.op === 'list' || request.op === 'read' || request.op === 'check') {
    const data = readWorkspace(await store.get('meta', storageKey));
    validateScope(data, request.projectId);
    if (request.op === 'list') return {
      projectId: request.projectId, projects: data.projects,
      conversations: data.conversations.filter(item => item.conversation.projectId === request.projectId).map(item => item.conversation),
      preferences: lookupPreferences(data, request.projectId),
    };
    if (request.op === 'read') return lookup(data, request.projectId, request.conversationId);
    return data.receipts.find(item => item.receipt.operationId === request.operationId &&
      item.receipt.projectId === request.projectId)?.receipt ?? null;
  }
  let receipt: DirectorWorkspaceReceipt | undefined;
  // Keep only a digest in the replay index so deleting a conversation removes its text.
  const bytes = new TextEncoder().encode(draftSignature(request));
  const signature = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  await store.write([{table: 'meta', id: storageKey, update: row => {
    const data = readWorkspace(row);
    const prior = data.receipts.find(item => item.receipt.operationId === request.operationId);
    if (prior) {
      if (prior.signature !== signature) return fail('DIRECTOR_OPERATION_USED', '该导演操作号已经用于不同请求');
      receipt = prior.receipt;
      return;
    }
    receipt = update(data, request);
    data.receipts.push({signature, receipt});
    return {id: storageKey, value: data};
  }}], true);
  return receipt ?? fail('DIRECTOR_WORKSPACE_RECEIPT', '无法确认导演操作结果，请按原号核对');
}
