import type {ClassifiedAdapter,ClassifiedReturn} from '../../src/background/category-reverse-adapter';
import {categoryReverseAdapter as standard} from './independent-b-default';
const control = {
  mode: 'ordinary',
  quoteMode: 'ordinary',
  events: [] as {kind: string; attemptId?: string; categoryId?: string; track?: string; ordinal?: number; bytes?: number}[],
  final: new Map<string, ClassifiedReturn>(),
  holds: new Map<string, () => void>(),
};
Object.assign(globalThis, {independentB: control});
export const categoryReverseAdapter: ClassifiedAdapter = {
  ...standard,
  quote(call) {
    if (control.quoteMode === 'missing') return null;
    if (control.quoteMode === 'infinite') return Infinity;
    if (control.quoteMode === 'higher') return 2;
    return standard.quote(call);
  },
  async execute(call, source, ordinal, attemptId) {
    control.events.push({kind:'execute', attemptId, categoryId:call.categoryId, track:call.track, ordinal, bytes:source.size});
    if (call.categoryId === 'overall' && ordinal === 1 && control.mode === 'overall-fails') return {state:'failed', charged:1, error:'本地合成整体首轮失败'};
    if (call.categoryId === 'wardrobe' && call.track === 'text' && ordinal > 1 && control.mode === 'retry-fails') return {state:'failed', charged:1, error:'离线合成文字再次明确失败'};
    if (call.categoryId === 'wardrobe' && call.track === 'text' && ordinal === 1) {
      if (control.mode === 'hold') await new Promise<void>(resolve => control.holds.set(attemptId, resolve));
      if (control.mode === 'pending') return {state:'pendingCheck', charged:null, error:'合成回执待核对'};
      if (control.mode === 'no-charge-field') {
        const result = await standard.execute(call, source, ordinal, attemptId);
        const {charged, ...withoutCharge} = result;
        return withoutCharge as ClassifiedReturn;
      }
    }
    return standard.execute(call, source, ordinal, attemptId);
  },
  async lookup(attemptId) {
    control.events.push({kind:'lookup', attemptId});
    return control.final.get(attemptId);
  },
};


