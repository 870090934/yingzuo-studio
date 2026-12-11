// Display data only. The host owns intent, permissions, revisions, and write eligibility.
export type PlanRow = {
  id: string;
  owner: string;
  label: string;
  before: string;
  after: string;
  status?: string;
  target?: string;
  source?: string;
};
export type PlanView = {
  id: string;
  title: string;
  rows: PlanRow[];
  notes: string[];
};
export type AssetView = {
  key: string;
  name: string;
  type: string;
  revision: string;
  detail?: string;
  ref?: import('../../shared/global-agent').VersionRef;
};
export type CapabilityView = {
  id: string;
  name: string;
  availability: string;
};
export type CreativeAgentReply = {
  text: string;
  state: 'discussion' | 'configuration' | 'needs-authorization';
  plan?: PlanView;
  planRef?: {id:string;revision:number};
};
export type ConversationEntry =
  | {id: string; role: 'user'; text: string}
  | {id: string; role: 'agent'; reply: CreativeAgentReply};
import type {Page,ReadResult,Status} from '../../shared/global-agent';


export type Scope = Pick<ReadResult<unknown>,'sessionId'|'scopeRevision'>;
export type AgentSessionView = Scope & {connected:boolean; scopeLabel:string;connectionLabel?:string;stale?:boolean};
export type AssetSearchTarget = 'images'|'cards';
export type AgentConversationPort = {
  discuss(text:string,localReference?:string):Promise<ReadResult<CreativeAgentReply>>;
  readCapabilities():Promise<ReadResult<CapabilityView[]>>;
  searchAssets(target:AssetSearchTarget,query:string,page?:number):Promise<ReadResult<Page<AssetView>>>;
};

export const statusText:Record<Status,string>={
  DENIED:'当前会话无权读取这部分数据。',
  STALE:'结果对应旧的范围或版本，请按当前范围重新读取。',
  BLOCKED_MAPPING:'当前功能缺少已核实的宿主映射。',
  UNKNOWN:'当前范围无法核实这项信息。',
};
