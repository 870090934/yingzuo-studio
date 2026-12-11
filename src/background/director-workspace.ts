import {draftSignature} from '../shared/draft-comparison';
import type {
  DirectorConversation, DirectorConversationView, DirectorMessage, DirectorPreference,
  DirectorPreferenceView, DirectorProject, DirectorProjectScope, DirectorWorkspaceReceipt,
  DirectorWorkspaceRequest, DirectorWorkspaceView,
} from '../shared/director-workspace';
import type {Store} from './store';
import type {DirectorChatBudget,DirectorChatStart,DirectorChatTarget} from '../shared/director-chat';

const storageKey = 'director:workspace:v1';
const emptyPreferences = (): DirectorPreferenceView => ({revision: 0, items: []});
interface ConversationRecord {
  conversation: DirectorConversation;
  messages: DirectorMessage[];
  turn?:{id:string;worker:string;budget:DirectorChatBudget};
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
  rename:['operationId','projectId','conversationId','expectedRevision','title'],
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
  if (Object.keys(data).length !== keys.length + 1 + Number(op==='list'&&Object.hasOwn(data,'query')) || !keys.every(key => Object.hasOwn(data, key))) return invalid();
  if (op === 'create-project') return {op, operationId: readId(data.operationId), name: readText(data.name, 80)};
  const projectId = readScope(data.projectId);
  if (op === 'list') return {op, projectId,...(data.query!==undefined?{query:readText(data.query,120)}:{})};
  if (op === 'read') return {op, projectId, conversationId: readId(data.conversationId)};
  const operationId = readId(data.operationId);
  if (op === 'check') return {op, projectId, operationId};
  if (op === 'create-conversation') return {op, projectId, operationId, title: readText(data.title, 100)};
  const expectedRevision = readRevision(data.expectedRevision);
  if(op==='rename')return {op,projectId,operationId,expectedRevision,conversationId:readId(data.conversationId),title:readText(data.title,100)};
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
  if (request.op === 'append' || request.op === 'delete-conversation'||request.op==='rename') {
    const existing = lookup(data, projectId, request.conversationId);
    if (existing.conversation.revision !== request.expectedRevision) return stale();
    if(existing.turn)return fail('DIRECTOR_CHAT_BUSY','请先结束当前回复');
    const revision = existing.conversation.revision + 1;
    if (request.op === 'delete-conversation') {
      data.conversations = data.conversations.filter(item => item !== existing);
    } else if(request.op==='append'){
      existing.messages.push({id: operationId, role: request.role, text: request.text});
      existing.conversation.revision = revision;
    } else {
      existing.conversation={...existing.conversation,title:request.title,revision};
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
      conversations: data.conversations.filter(item => item.conversation.projectId === request.projectId&&
       (!request.query||[item.conversation.title,...item.messages.map(message=>message.text)]
        .some(text=>text.toLocaleLowerCase().includes(request.query!.toLocaleLowerCase())))).map(item => item.conversation),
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

export async function readDirectorChatRecord(store:Store,target:Pick<DirectorChatTarget,'projectId'|'conversationId'>){
 const data=readWorkspace(await store.get('meta',storageKey));
 return lookup(data,readScope(target.projectId),readId(target.conversationId));
}

export async function beginDirectorChat(store:Store,request:DirectorChatStart,turn:NonNullable<ConversationRecord['turn']>,
  user:DirectorMessage,history:DirectorMessage[]){
 const operationId=readId(request.operationId);
 const projectId=request.target?readScope(request.target.projectId):readScope(request.projectId??null);
 const id=request.target?readId(request.target.conversationId):undefined;
 const revision=request.target?readRevision(request.target.expectedRevision):undefined;
 const bytes=new TextEncoder().encode(draftSignature(request));
 const signature=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
 let receipt:DirectorWorkspaceReceipt|undefined,reused=false;
 await store.write([{table:'meta',id:storageKey,update:row=>{
  const data=readWorkspace(row),prior=data.receipts.find(item=>item.receipt.operationId===operationId);
  if(prior){
   if(prior.signature!==signature)return fail('DIRECTOR_OPERATION_USED','该对话发送编号已用于其他消息');
   receipt=prior.receipt;reused=true;return;
  }
  validateScope(data,projectId);
  let record=id?lookup(data,projectId,id):undefined;
  if(record?.conversation.revision!==revision)return stale();
  if(record?.turn)return fail('DIRECTOR_CHAT_BUSY','请先结束当前回复');
  if(!record||request.op!=='send'){
   const title=record?(record.conversation.title.slice(0,88)+(request.op==='edit'?' · 编辑':' · 重试')):Array.from(user.text.split('\n')[0]).slice(0,28).join('')||'图片对话';
   record={conversation:{id:crypto.randomUUID(),projectId,title,revision:0},messages:[...history]};
   data.conversations.push(record);
  }
  record.messages.push(user);
  record.conversation.revision++;
  record.turn=turn;
  receipt={operationId,projectId,entityId:record.conversation.id,revision:record.conversation.revision,action:`chat-${request.op}`};
  data.receipts.push({signature,receipt});
  return {id:storageKey,value:data};
 }}],true);
 return {receipt:receipt!,reused};
}

export async function finishDirectorImagePlacement(store:Store,target:Pick<DirectorChatTarget,'projectId'|'conversationId'>,
 messageId:string,expected:DirectorMessage['imagePlacement'],text:string){
 await store.write([{table:'meta',id:storageKey,update:row=>{
  const data=readWorkspace(row),record=lookup(data,target.projectId,target.conversationId);
  const message=record.messages.find(item=>item.id===messageId&&item.role==='assistant');
  if(!message||!message.imagePlacement||draftSignature(message.imagePlacement)!==draftSignature(expected))
   return fail('DIRECTOR_IMAGE_PLACEMENT','参考替换已处理，请刷新会话');
  delete message.imagePlacement;
  message.text=text;
  record.conversation.revision++;
  return {id:storageKey,value:data};
 }}],true);
}

export async function finishDirectorChat(store:Store,target:Pick<DirectorChatTarget,'projectId'|'conversationId'>,turnId:string,message:DirectorMessage){
 await store.write([{table:'meta',id:storageKey,update:row=>{
  const data=readWorkspace(row);
  const record=data.conversations.find(item=>item.conversation.id===target.conversationId&&item.conversation.projectId===target.projectId);
  if(!record||record.turn?.id!==turnId)return;
  record.messages.push(message);
  delete record.turn;
  record.conversation.revision++;
  return {id:storageKey,value:data};
 }}],true);
}
