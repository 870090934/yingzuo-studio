import type {DirectorChatBudget,DirectorChatReference,DirectorChatState,DirectorContextReport,DirectorContextSnapshot,DirectorToolActivity} from './director-chat.ts';

export const directorWorkspaceOperation = 'director.workspace' as const;

export type DirectorProjectScope = string | null;
export interface DirectorProject {
  id: string;
  name: string;
}
export interface DirectorConversation {
  id: string;
  projectId: DirectorProjectScope;
  title: string;
  revision: number;
}
export interface DirectorMessage {
  imageJobId?:string;
  imagePlacement?:import('./director-image').DirectorImageReplacement;
  id: string;
  role: 'user' | 'assistant';
  model?: string;
  text: string;
  references?: DirectorChatReference[];
  images?: DirectorChatReference[];
  outcome?: Exclude<DirectorChatState,'generating'>;
  budget?: DirectorChatBudget;
  tools?: DirectorToolActivity[];
  error?: string;
  workbench?: DirectorContextSnapshot;
  context?: DirectorContextReport;
}
export type DirectorPreferenceKey = 'detail' | 'explainChoices';
export type DirectorPreference =
  | {key: 'detail'; value: 'concise' | 'detailed'}
  | {key: 'explainChoices'; value: boolean};
export interface DirectorPreferenceView {
  revision: number;
  items: DirectorPreference[];
}
export interface DirectorWorkspaceView {
  projectId: DirectorProjectScope;
  projects: DirectorProject[];
  conversations: DirectorConversation[];
  preferences: DirectorPreferenceView;
}
export interface DirectorConversationView {
  conversation: DirectorConversation;
  messages: DirectorMessage[];
}
export interface DirectorWorkspaceReceipt {
  operationId: string;
  projectId: DirectorProjectScope;
  action: DirectorWorkspaceMutation['op']|'chat-send'|'chat-edit'|'chat-regenerate';
  entityId?: string;
  revision?: number;
}
type DirectorWorkspaceMutation =
  | {op: 'create-project'; name: string}
  | {op: 'create-conversation'; projectId: DirectorProjectScope; title: string}
  | {op: 'rename'; projectId: DirectorProjectScope; conversationId: string; expectedRevision: number; title: string}
  | {op: 'delete-conversation'; projectId: DirectorProjectScope; conversationId: string; expectedRevision: number}
  | {op: 'append'; projectId: DirectorProjectScope; conversationId: string; expectedRevision: number; role: DirectorMessage['role']; text: string}
  | {op: 'set-preference'; projectId: DirectorProjectScope; expectedRevision: number; preference: DirectorPreference; confirmed: true}
  | {op: 'clear-preference'; projectId: DirectorProjectScope; expectedRevision: number; key: DirectorPreferenceKey; confirmed: true};

export type DirectorWorkspaceRequest =
  | {op: 'list'; projectId: DirectorProjectScope; query?: string}
  | {op: 'read'; projectId: DirectorProjectScope; conversationId: string}
  | {op: 'check'; projectId: DirectorProjectScope; operationId: string}
  | (DirectorWorkspaceMutation & {operationId: string});
