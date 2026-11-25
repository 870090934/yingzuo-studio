// FE03 presentation seam. These types are private to this isolated UI.
export type BodyMode = 'full' | 'short';
export type ChangeKind = 'add' | 'replace' | 'remove' | 'reconfirm';
export type RowState = 'available' | 'locked' | 'conflict' | 'permission' | 'unsupported' | 'adopted';

export const changeNames: Record<ChangeKind,string> = {
  add:'新增', replace:'替换', remove:'移除', reconfirm:'重新确认'
};
export const stateNames: Record<RowState,string> = {
  available:'可采用', locked:'已锁定', conflict:'有冲突',
  permission:'需授权', unsupported:'缺少能力', adopted:'已采用'
};

export interface LookCard {
  id:string;
  title:string;
  category:string;
  visual?:'night'|'costume'|'oil'|'album';
  reference?:{url:string; alt:string};
  description:string;
  referenceCaption:string;
  referenceNotes:readonly string[];
}
export interface CreationView {
  name:string;
  person:string;
  identityScope:string;
  shot:string;
  references:readonly {name:string; use:string}[];
  protection:string;
}
export interface Difference {
  id:string;
  owner:string;
  name:string;
  target:string;
  kind:ChangeKind;
  before:string|null;
  after:string|null;
  state:RowState;
  reason:string;
}
export interface Receipt {
  id:string;
  creationKey:string;
  requestId:string;
  lookTitle:string;
  subject:string;
  action:'apply'|'undo';
  mode:BodyMode;
  changes:readonly Difference[];
  reverses?:string;
  canUndo:boolean;
  undoHint?:string;
}
export interface Inspection {
  creationKey:string;
  lookId:string;
  context:CreationView;
  differences:readonly Difference[];
  picked:readonly Difference[];
  preview:Record<BodyMode,readonly string[]>;
  receipts:readonly Receipt[];
  approval?:string;
  stopReason?:string;
}
export interface InspectChoice {
  creationKey:string;
  lookId:string;
  picked:readonly string[];
  mode:BodyMode;
}
export type Operation = {
  creationKey:string; requestId:string;
} & ({action:'apply'; approval:string} | {action:'undo'; receiptId:string});

export interface Outcome {
  creationKey:string;
  requestId:string;
  state:'applied'|'undone'|'blocked'|'expired'|'unknown';
  message:string;
  receiptId?:string;
}

export interface PortraitLookAdapter {
  inspect(choice:InspectChoice):Promise<Inspection>;
  dispatch(operation:Operation):Promise<Outcome>;
  check(creationKey:string, requestId:string):Promise<Outcome>;
}
