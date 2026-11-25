import type { InspectChoice, Inspection, Operation, Outcome, PortraitLookAPI } from './portrait-look';

/** 版本 1 仍用于 FE04 的只读窗口。新客户端显式协商版本 2。 */
export const portraitLookWriteSchema = 2 as const;
type Directory = Awaited<ReturnType<PortraitLookAPI['open']>>;
export interface WriteDirectory extends Omit<Directory, 'schema'|'readOnly'> {
  schema: 2;
  readOnly: false;
  features: { persistentReceipts: true; undo: true; lookGeneration: false };
}
export interface PortraitLookWriteAPI {
  open(): Promise<WriteDirectory>;
  inspect(choice: InspectChoice): Promise<Inspection>;
  dispatch(operation: Operation): Promise<Outcome>;
  check(creationKey: string, requestId: string): Promise<Outcome>;
}
export type LookWriteMessage =
  | { schema: 2; op: 'portraitLook.open' }
  | { schema: 2; op: 'portraitLook.inspect'; choice: InspectChoice }
  | { schema: 2; op: 'portraitLook.dispatch'; operation: Operation }
  | { schema: 2; op: 'portraitLook.check'; creationKey: string; requestId: string };
