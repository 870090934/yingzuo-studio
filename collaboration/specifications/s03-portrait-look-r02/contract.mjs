import {randomUUID} from 'node:crypto';
import {compile,recoverBlock,resolve,must,ref,hash,revision} from './owners.mjs';

const clone=structuredClone;
const same=(a,b)=>hash(a)===hash(b);
const intersect=(a,b)=>a.scope.some(t=>t==='*'||b.scope.includes('*')||b.scope.includes(t)) &&
  a.claims.some(c=>b.claims.includes(c));

function inspectText(ctx,rows){
  const edits=rows.flatMap(r=>r.claims);
  for(const text of [ctx.handwritten].filter(Boolean)){
    if(/中性(?:色彩|色调)|不要冷青|不(?:要|加).*调色/u.test(text))
      must(!edits.includes('output.hue'),'handwritten-or-block-hue');
    // For arbitrary prose the host must have reviewed these exact bytes, never the Look author.
    const review=ctx.reviewedText[hash(text)];
    must(Array.isArray(review),'text-needs-review');
    must(!review.some(c=>edits.includes(c)),'existing-text-conflict');
  }
}
function validate(ctx,values){
  must(['full','short'].includes(ctx.mode)&&ref(ctx.look?.id)&&revision(ctx.look.revision),'plan-header');
  const rows=Object.keys(values).sort().map(key=>{
    const ticket=values[key];
    const r=resolve(ctx,ticket.option,ticket.target);
    must(same(ticket,r.ticket),'stale-authority');
    if(!ctx.initial.some(t=>same(t,ticket)))editAllowed(ctx,ticket);
    return r;
  });
  for(const [i,r] of rows.entries())for(const other of rows.slice(i+1))must(!intersect(r,other),'semantic-conflict');
  const existing=[];
  for(const b of ctx.blocks){
    // A content-reviewed neutral constraint is also checked against the final hue.
    if(/^(?:全图|画面)?(?:保持|保留|采用)中性(?:色调|色彩)(?:[，,]\s*(?:不要|避免)(?:冷青|偏色|调色))?[。！]?$/u.test(b.text)){
      must(!rows.some(r=>r.claims.includes('output.hue')),'handwritten-or-block-hue');
      existing.push({scope:['*'],claims:['output.hue']});
      continue;
    }
    existing.push(...recoverBlock(ctx,b));
  }
  inspectText(ctx,[...rows,...existing.filter(row=>row.ticket)]);
  for(const [i,row] of existing.entries()){
    for(const other of [...existing.slice(i+1),...rows])
      must(!intersect(row,other),'semantic-conflict:existing-block');
  }
  return compile(ctx,rows);
}
function editAllowed(ctx,ticket){
  if(!ticket)return;
  const row=resolve(ctx,ticket.option,ticket.target);
  must(!ctx.locks.some(l=>intersect(l,row)),'locked-effect');
}
function diff(before,after){
  return [...new Set([...Object.keys(before),...Object.keys(after)])].sort()
    .filter(k=>!same(before[k]??null,after[k]??null))
    .map(key=>({key,before:before[key]??null,after:after[key]??null}));
}
function derived(ctx,view){return {'task.ratio':view.full.ratio,...view.full.derived};}

// Only the host constructs this instance. Incoming messages are tickets or confirmation IDs.
// Original owner state and later owner writes participate in the same monotonic generations.
export class Ledger{
  #values={};#generations={};#serial=0;#footprints=new Map();#lastDerived;#acceptedProfile;#plans=new Map();#requests=new Map();#confirmed;
  constructor(ctx){this.ctx=ctx;
    for(const t of ctx.initial){
      const r=resolve(ctx,t.option,t.target);
      must(same(r.ticket,t)&&!Object.hasOwn(this.#values,r.key),'owner-state');
      this.#values[r.key]=clone(t);this.#footprints.set(r.key,{claims:r.claims,scope:r.scope});
    }
    if(ctx.initial.length)this.#lastDerived=derived(ctx,validate(ctx,this.#values));
  }
  #oldEdit(key,ticket){
    if(!ticket)return;
    const a=ticket.address;
    must(a.project===this.ctx.project&&a.draft===this.ctx.draft&&a.shot===this.ctx.shot,'old-context');
    const footprint=this.#footprints.get(key);
    must(footprint&&!this.ctx.locks.some(lock=>intersect(lock,footprint)),'locked-effect');
  }
  occupied(){return clone(this.#values);}
  get revision(){return this.#serial;}
  ticket(option,target){return clone(resolve(this.ctx,option,target).ticket);}
  basis(){return hash([this.ctx,this.#serial,this.#values]);}
  #receipt(id,payload,fn){
    must(ref(id),'request-id');
    const prior=this.#requests.get(id);
    if(prior){must(prior.digest===hash(payload),'request-reuse');return clone(prior.receipt);}
    const receipt=fn();this.#requests.set(id,{digest:hash(payload),receipt:clone(receipt)});return clone(receipt);
  }
  preview(tickets=[],removeKeys=[]){
    const before=this.#values,next=clone(before),seen=new Set();
    for(const key of removeKeys){
      must(Object.hasOwn(next,key),'unknown-removal');this.#oldEdit(key,before[key]);delete next[key];
    }
    for(const t of tickets){
      const r=resolve(this.ctx,t.option,t.target);
      must(same(t,r.ticket),'forged-or-stale-ticket');must(!seen.has(r.key),'choose-one');seen.add(r.key);
      editAllowed(this.ctx,t);next[r.key]=clone(r.ticket);
    }
    const render=validate(this.ctx,next);
    // Keep old occupied addresses and previously accepted derived values available
    // for CAS even if that authority can no longer compile a send plan.
    const prior=this.#lastDerived??derived(this.ctx,validate(this.ctx,before));
    const changes=diff(before,next).map(d=>({...d,action:d.before?(d.after?'replace':'remove'):'add'}));
    for(const d of changes)this.#oldEdit(d.key,d.before);
    const impacts=diff(prior,derived(this.ctx,render));
    const confirmations=[...changes,...impacts].map(d=>hash(d));
    if(this.ctx.protection.revision>1&&this.#acceptedProfile!==hash(this.ctx.protection))
      confirmations.push(hash(['confirm-wardrobe',this.ctx.protection]));
    const reconfirm=!changes.length&&(this.#confirmed!==undefined||this.ctx.protection.revision>1||this.ctx.cardSelections?.length)&&this.#confirmed!==this.#stamp(render);
    if(reconfirm)confirmations.push(hash(['reconfirm',this.#stamp(render)]));
    const plan={id:randomUUID(),basis:this.basis(),existing:clone(before),changes,impacts,confirmations,reconfirm,
      selectedMode:this.ctx.mode,render,previous:prior};
    this.#plans.set(plan.id,clone(plan));return clone(plan);
  }
  #commit(next,changes,render){
    for(const d of changes){
      if(d.after){
        const r=resolve(this.ctx,d.after.option,d.after.target);
        this.#footprints.set(d.key,{claims:r.claims,scope:r.scope});
      }else this.#footprints.delete(d.key);
    }
    this.#lastDerived=clone(derived(this.ctx,render));
    this.#values=next;this.#serial++;
    return changes.map(d=>({...d,generation:this.#generations[d.key]=(this.#generations[d.key]??0)+1}));
  }
  #stamp(render){return hash([this.ctx,render]);}
  apply(id,confirmations,request){
    return this.#receipt(request,['apply',id,confirmations],()=>{
      const p=this.#plans.get(id);must(p&&p.basis===this.basis(),'stale-preview');
      must((p.changes.length||p.reconfirm)&&same(confirmations,p.confirmations),'confirm-every-difference');
      const next=clone(this.#values);
      for(const d of p.changes){
        this.#oldEdit(d.key,d.before);editAllowed(this.ctx,d.after);
        if(d.after)next[d.key]=d.after;else delete next[d.key];
      }
      const checked=validate(this.ctx,next);must(same(checked,p.render),'render-drift');
      const changes=this.#commit(next,p.changes,checked);
      this.#acceptedProfile=hash(this.ctx.protection);
      this.#confirmed=this.#stamp(checked);
      return {op:'apply',look:clone(this.ctx.look),epoch:this.ctx.epoch,shot:this.ctx.shot,changes,impacts:p.impacts,
        revision:this.revision,selectedMode:p.selectedMode,bodyDigest:hash(checked[p.selectedMode].text)};
    });
  }
  undo(original,request){
    return this.#receipt(request,['undo',original],()=>{
      const r=this.#requests.get(original)?.receipt;
      must(r?.op==='apply'&&r.shot===this.ctx.shot&&r.epoch===this.ctx.epoch,'undo-context');
      const next=clone(this.#values);
      for(const c of r.changes){
        must(this.#generations[c.key]===c.generation,'undo-generation');
        editAllowed(this.ctx,c.after);editAllowed(this.ctx,c.before);
        if(c.before)next[c.key]=c.before;else delete next[c.key];
      }
      const before=validate(this.ctx,this.#values),after=validate(this.ctx,next);
      const sameContext=this.#confirmed===this.#stamp(before);
      const reverse=diff(derived(this.ctx,before),derived(this.ctx,after));
      must(same(reverse,r.impacts.map(d=>({key:d.key,before:d.after,after:d.before}))),'undo-derived-conflict');
      const changes=this.#commit(next,diff(this.#values,next),after);
      this.#confirmed=sameContext?this.#stamp(after):'awaiting-reconfirmation';
      return {op:'undo',original,revision:this.revision,changes,impacts:reverse};
    });
  }
  freeze(){
    must(['full','short'].includes(this.ctx.mode)&&revision(this.ctx.shotRev),'freeze-mode');
    const render=validate(this.ctx,this.#values);
    must((this.#confirmed===undefined&&this.ctx.protection.revision===1&&!(this.ctx.cardSelections?.length))||this.#confirmed===this.#stamp(render),'reconfirm-final-plan');
    const sent=render[this.ctx.mode];
    return clone({schema:3,required:['portrait-look.r03'],look:this.ctx.look,project:this.ctx.project,
      draft:this.ctx.draft,draftBasis:this.basis(),revision:this.revision,epoch:this.ctx.epoch,shot:this.ctx.shot,shotRev:this.ctx.shotRev,
      channel:this.ctx.channel,selectedMode:this.ctx.mode,handwritten:this.ctx.handwritten,existingBlocks:this.ctx.blocks,
      accepted:Object.values(this.#values),authorizations:Object.values(this.#values).map(t=>resolve(this.ctx,t.option,t.target).authorization).filter(Boolean),
      render,send:{text:sent.text,bodyDigest:hash(sent.text),attachments:sent.attachments,ratio:sent.ratio}});
  }
}

export function readHistory(r,capabilities){
  if(!Object.hasOwn(r,'schema')&&!Object.hasOwn(r,'required'))return 'legacy-reader';
  const id={2:'portrait-look.r02',3:'portrait-look.r03'}[r.schema];
  return id&&Array.isArray(r.required)&&r.required.includes(id)&&r.required.every(x=>capabilities.includes(x))?'frozen-readonly':'opaque-readonly';
}
