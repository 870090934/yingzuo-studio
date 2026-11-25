import type {Inspection, Outcome} from '../../shared/portrait-look';
import {portraitLookWriteSchema, type LookWriteMessage, type PortraitLookWriteAPI, type WriteDirectory} from '../../shared/portrait-look-b';
import {rpc} from '../api';
import {portraitLookReads, type LookReadService} from './read-only';

export type LookWrites = Pick<PortraitLookWriteAPI, 'dispatch'|'check'>;

function readWriteRPC<T>(message: LookWriteMessage) {
  const {op, ...args}=message;
  return rpc<T>(op,args);
}

export const portraitLookWorkspace: LookReadService = {
  async open() {
    try {
      return await readWriteRPC<WriteDirectory>({schema:portraitLookWriteSchema,op:'portraitLook.open'});
    } catch (error) {
      // Older workers support only the FE04 read protocol. Keep other service errors visible.
      if (!(error instanceof Error) || !['不支持的人像风格接口版本','不支持的操作'].includes(error.message)) throw error;
      return portraitLookReads.open();
    }
  },
  inspect(choice, schema) {
    return schema===portraitLookWriteSchema?
      readWriteRPC<Inspection>({schema,op:'portraitLook.inspect',choice}):portraitLookReads.inspect(choice);
  },
};

export const portraitLookWrites: LookWrites = {
  dispatch: operation=>readWriteRPC<Outcome>({schema:portraitLookWriteSchema,op:'portraitLook.dispatch',operation}),
  check: (creationKey,requestId)=>readWriteRPC<Outcome>({schema:portraitLookWriteSchema,op:'portraitLook.check',creationKey,requestId}),
};
