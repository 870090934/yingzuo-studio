import type {Operation, Outcome} from '../../shared/portrait-look';

export type OriginalRequest = Pick<Operation,'creationKey'|'requestId'|'action'>;
const prefix = 'yingzuo.portrait-look.pending-v2:';

export const requestKey = (request: OriginalRequest) => JSON.stringify([request.creationKey,request.requestId]);

/** A UI recovery index holds query keys only. Approval, payload and receipts stay with their owners. */
export function readRecoveryKeys() {
  const requests:OriginalRequest[]=[];
  try {
    const storage=globalThis.localStorage;
    for(let index=0;index<storage.length;index++){
      const key=storage.key(index);
      if(!key?.startsWith(prefix))continue;
      const stored=storage.getItem(key);
      if(!stored)continue;
      try {
        const {creationKey,requestId,action}=JSON.parse(stored);
        if(typeof creationKey==='string'&&creationKey&&typeof requestId==='string'&&requestId&&
           (action==='apply'||action==='undo')&&key===prefix+requestKey({creationKey,requestId,action})){
          requests.push({creationKey,requestId,action});
        }
      } catch { /* A damaged entry cannot start a query or a write. */ }
    }
  } catch { /* An unavailable UI index still permits recovery from the host's open response. */ }
  return requests;
}

export function rememberRecoveryKey({creationKey,requestId,action}:OriginalRequest) {
  try {
    globalThis.localStorage.setItem(prefix+requestKey({creationKey,requestId,action}),JSON.stringify({creationKey,requestId,action}));
  } catch { /* The active panel and backend still retain their in-flight request. */ }
}

export function forgetRecoveryKey(request:OriginalRequest) {
  try { globalThis.localStorage.removeItem(prefix+requestKey(request)); }
  catch { /* Failure to remove this key can only cause a read of the same request. */ }
}

export function belongsToRequest(request:OriginalRequest, outcome:Outcome|null): outcome is Outcome {
  if(!outcome||outcome.creationKey!==request.creationKey||outcome.requestId!==request.requestId)return false;
  if(outcome.state==='applied'||outcome.state==='undone'){
    return outcome.state===(request.action==='apply'?'applied':'undone')&&!!outcome.receiptId&&!!outcome.draftRevision;
  }
  return ['blocked','expired','unknown'].includes(outcome.state)&&'reason' in outcome&&!!outcome.reason?.code;
}
