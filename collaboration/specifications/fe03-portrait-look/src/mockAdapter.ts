import {catalog, contexts, seedEntries, suggestions, type DemoEntry, type DemoOption} from './scenarios';
import type {BodyMode, Difference, InspectChoice, Inspection, Operation, Outcome, PortraitLookAdapter, Receipt} from './view';

export type DemoReply = 'success'|'expired'|'blocked'|'lost-applied'|'lost-rejected';

interface VersionedEntry { value?:DemoEntry; changedAt:number; confirmed?:boolean; }
interface Write {option:DemoOption; row:Difference; value?:DemoEntry;}
interface RecordedReceipt {
  view:Omit<Receipt,'canUndo'|'undoHint'>;
  reverse:readonly {field:string; before?:DemoEntry; beforeConfirmed?:boolean; expected:number}[];
}
interface MockCreation {
  version:number;
  entries:Map<string,VersionedEntry>;
  receipts:RecordedReceipt[];
}
interface Plan {
  choice:InspectChoice;
  atVersion:number;
  writes:readonly Write[];
}
interface Attempt {
  final:Outcome;
  checked:number;
  lost:boolean;
}

function difference(option:DemoOption, current?:VersionedEntry):Write {
  const prior=current?.value;
  const value=option.action==='reconfirm'?prior:option.example;
  const before=option.id==='warm'?'灰蓝':option.id==='sleeves'?'双层袖口':prior?.label??null;
  const kind=option.action==='reconfirm'?'reconfirm':option.action==='remove'?'remove':before?'replace':'add';
  const alreadyCurrent=option.action==='remove'?!prior:
    option.action==='reconfirm'?!prior||!!current?.confirmed:prior?.label===value?.label;
  return {option,value,row:{
    id:option.id,owner:option.owner,name:option.label,target:option.target,
    kind,before,after:value?.label??null,
    state:option.state??(alreadyCurrent?'adopted':'available'),
    reason:option.state||!alreadyCurrent?option.reason:'当前模拟草稿已反映此项。'
  }};
}

export function createMockAdapter(replyDelay = 260) {
  const drafts=new Map<string,MockCreation>(
    Object.keys(contexts).map(key=>[key,{
      version:0,
      entries:new Map(Object.entries(seedEntries).map(([field,value])=>[
        field,{value:key==='costume'&&field==='composition'?
          {label:'仅使用抬腕',full:'动作样片仅用于抬腕。',short:'只取抬腕。'}:value,changedAt:0}
      ])),
      receipts:[]
    }])
  );
  const plans=new Map<string,Plan>();
  const attempts=new Map<string,Attempt>();
  let nextReply:DemoReply='success';
  let receiptSequence=0;
  const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,replyDelay));
  const attemptKey=(creationKey:string,requestId:string)=>JSON.stringify([creationKey,requestId]);

  const requireDraft=(creationKey:string)=>{
    const draft=drafts.get(creationKey);
    if(!draft)throw new Error('找不到该模拟创作。');
    return draft;
  };

  const canUndo=(draft:MockCreation, receipt:RecordedReceipt)=>
    receipt.view.action==='apply'&&receipt.reverse.every(item=>draft.entries.get(item.field)?.changedAt===item.expected);

  const outcome=(operation:Pick<Operation,'creationKey'|'requestId'>,state:Outcome['state'],message:string,receiptId?:string):Outcome=>
    ({creationKey:operation.creationKey,requestId:operation.requestId,state,message,receiptId});

  const adapter:PortraitLookAdapter={
    async inspect(choice){
      const draft=requireDraft(choice.creationKey);
      const context=contexts[choice.creationKey];
      const look=catalog.find(card=>card.id===choice.lookId);
      if(!look)throw new Error('找不到该模拟风格。');
      const options=suggestions[look.id].map(option=>difference(option,draft.entries.get(option.field)));
      const picked=options.filter(({row})=>choice.picked.includes(row.id));
      const available=picked.filter(({row})=>row.state==='available');
      const chosenAll=available.length===choice.picked.length;
      const candidate=new Map([...draft.entries].map(([field,entry])=>[field,entry.value]));
      // Preview prose and state transitions are scripted data for the demo.
      for(const write of available)candidate.set(write.option.field,write.value);
      const body=(mode:BodyMode)=>[
        context.shot+'。',context.protection,...[...candidate.values()].flatMap(entry=>entry?[entry[mode]]:[])
      ];
      const view:Inspection={
        creationKey:choice.creationKey,lookId:choice.lookId,context,
        differences:options.map(({row})=>row),picked:picked.map(({row})=>row),
        preview:{full:body('full'),short:body('short')},
        receipts:draft.receipts.map(receipt=>{
          const supported=canUndo(draft,receipt);
          return {...receipt.view,canUndo:supported,undoHint:receipt.view.action==='apply'&&!supported?
            '相关值已变更或这份回执已撤销。':undefined};
        }),
        stopReason:chosenAll?undefined:'有勾选项已失效，请取消该项或刷新差异。'
      };
      // Only one inspection is active for a creation. Older views cannot be applied.
      for(const [key,plan] of plans){
        if(plan.choice.creationKey===choice.creationKey)plans.delete(key);
      }
      if(available.length&&chosenAll){
        const approval=crypto.randomUUID();
        plans.set(approval,{choice,atVersion:draft.version,writes:available});
        view.approval=approval;
      }
      return view;
    },

    async dispatch(operation){
      const key=attemptKey(operation.creationKey,operation.requestId);
      const existing=attempts.get(key);
      if(existing)return existing.lost&&existing.checked<2?
        outcome(operation,'unknown','正在等待原操作的核对结果。'):existing.final;
      const script=nextReply;
      nextReply='success';
      const draft=requireDraft(operation.creationKey);
      const rejected=script==='blocked'||script==='lost-rejected';
      const final=script==='expired'?outcome(operation,'expired','预览已过期，请刷新后重新确认。'):
        rejected?outcome(operation,'blocked','模拟服务拒绝了这次操作；草稿未变更。'):
          operation.action==='apply'?apply(draft,operation):undo(draft,operation);
      const lost=script==='lost-applied'||script==='lost-rejected';
      attempts.set(key,{final,checked:0,lost});
      await pause();
      return lost?outcome(operation,'unknown','未收到原操作的最终响应。请核对原操作。'):final;
    },

    async check(creationKey,requestId){
      const operation={creationKey,requestId};
      const entry=attempts.get(attemptKey(creationKey,requestId));
      await pause();
      if(!entry||entry.lost&&++entry.checked<2)return outcome(operation,'unknown','原操作尚无确定结果，可继续核对。');
      return entry.final;
    }
  };

  function addReceipt(draft:MockCreation,operation:Operation,details:Omit<RecordedReceipt['view'],'id'|'creationKey'|'requestId'|'subject'|'action'>,reverse:RecordedReceipt['reverse']){
    const id='回执 '+String(++receiptSequence).padStart(3,'0');
    draft.receipts.unshift({view:{
      ...details,id,creationKey:operation.creationKey,requestId:operation.requestId,
      subject:contexts[operation.creationKey].shot,action:operation.action
    },reverse});
    return id;
  }

  function apply(draft:MockCreation,operation:Extract<Operation,{action:'apply'}>){
    const plan=plans.get(operation.approval);
    if(!plan||plan.choice.creationKey!==operation.creationKey||plan.atVersion!==draft.version){
      return outcome(operation,'expired','当前预览已失效，请刷新后重新确认。');
    }
    plans.delete(operation.approval);
    const current=++draft.version;
    const reverse=plan.writes.map(({option,value})=>{
      const before=draft.entries.get(option.field);
      draft.entries.set(option.field,{value,changedAt:current,confirmed:option.action==='reconfirm'});
      return {field:option.field,before:before?.value,beforeConfirmed:before?.confirmed,expected:current};
    });
    const id=addReceipt(draft,operation,{
      lookTitle:catalog.find(card=>card.id===plan.choice.lookId)!.title,
      mode:plan.choice.mode,
      changes:plan.writes.map(({row})=>row)
    },reverse);
    return outcome(operation,'applied','模拟采用完成，回执已记录。',id);
  }

  function undo(draft:MockCreation,operation:Extract<Operation,{action:'undo'}>){
    const original=draft.receipts.find(({view})=>view.id===operation.receiptId);
    if(!original||!canUndo(draft,original)){
      return outcome(operation,'blocked','相关值已变更，原回执无法撤销。');
    }
    const current=++draft.version;
    for(const {field,before,beforeConfirmed} of original.reverse){
      draft.entries.set(field,{value:before,changedAt:current,confirmed:beforeConfirmed});
    }
    const id=addReceipt(draft,operation,{
      lookTitle:original.view.lookTitle,mode:original.view.mode,reverses:original.view.id,
      changes:original.view.changes.map(row=>({...row,
        before:row.after,after:row.before,kind:row.kind==='add'?'remove':row.kind==='remove'?'add':row.kind
      }))
    },[]);
    return outcome(operation,'undone','模拟撤销完成，已生成独立回执。',id);
  }

  return {adapter, next(reply:DemoReply){nextReply=reply;}};
}
