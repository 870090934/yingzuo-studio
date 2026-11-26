import type {Ref} from '../shared/portrait-look';
import {same,type Entry,type Ledger} from './look-draft';
import type {LookHost} from './look-context';
import {digest,owners} from './look-owners';
import {inspectLook} from './portrait-look';

// The two qualified revisions in #107 share these six library digests in the host owner order.
const signedLibraries = [
 '7fbd3b7072687d1d35de24cea76fa3c3265a567e0d345fa54e12e0fde16a2d0a',
 '5de7798c2533b8852530e53f4429514b885cd2fcf97b4da8a9ed0b5f6ea5e776',
 '15431d62d1e83b4cb15c9b569f6c5537719326113b4b40acd8ed7302765f5448',
 '31e066aa824777bedfc3162a6bcfe71402901c6ff040e3144b63f32996ab97aa',
 '32f06716c9722d06457b90c0b9d71ca96881535878f4a8f2aa8ff86f42141be4',
 '27d6cade52e5f2c2f6ba3cf6912b9c5f467230b4323b92b3157e7614fb80b452',
];

// Digests of the complete module choices shared by the signed r1 and r2 card definitions.
// They include unselected modules and the optional body-preservation choices.
const equivalentModules:ReadonlyMap<string,string>=new Map([
 ['PL-F07-01','2cb6b49e443170f89bbe2fccf82dc97f67932345040f3e5936814981d5b92f10'],
 ['PL-F07-02','1fea5ad91ec436345dccd71111b9199bc452299eb5a1f1364d7a6e9a5bdc3ead'],
 ['PS25','0108a2b21c0b36a85f17048dbc6eb085d925f1344a52765c405f66bfdff9c714'],
 ['PS37','13ec00746a552a8ec6ade193dd39449e800ac9b8d046c11deb098a18c1b977e0'],
 ['PS43','34be486ee97a9e92926500dee19fde53fefc9924389c5a3a9937f3fbe35b1e86'],
]);

/** Private to already-committed draft operations. Never use for a new preview or approval.
 * The returned ref selects the equivalent compiler inputs only; provenance always uses receipt.look. */
export async function committedCompilerRef(s:Ledger,h:LookHost,e:Entry,operation:'generate'|'undo'):Promise<Ref|undefined>{
 const r=e.receipt,match=h.entries.find(item=>item.summary.id===r.look.id);
 if(!match)return;
 if(match.summary.revision===r.look.revision)return r.look;
 const expected=equivalentModules.get(r.look.id),refs=h.context.owners;
 if(!expected||!e.confirmed||refs.length!==owners.length||!same(e.confirmed.ownerRefs,refs)||
    !refs.every((ref,i)=>ref.owner===owners[i]&&ref.libraryDigest===signedLibraries[i]))return;
 const suffix=refs.map(ref=>ref.libraryDigest).join('.');
 if(r.look.revision!=='1.'+suffix||match.summary.revision!=='2.'+suffix||await digest(match.modules)!==expected)return;
 if(!h.context.person||!same(r.card,h.context.person.card)||r.shot.id!==h.context.shot.id||
    s.creationKey!==r.creationKey||e.contextEpoch!==s.epoch||!same(e.confirmed.attachments,h.context.references))return;
 if(r.action!=='apply'||s.journal.filter(item=>item.receipt.id===r.id).length!==1||
    s.journal.some(item=>item.receipt.action==='undo'&&item.receipt.reverses===r.id)||
    !s.results.some(({outcome:o})=>o.state==='applied'&&o.receiptId===r.id&&o.creationKey===r.creationKey&&o.requestId===r.requestId&&o.draftRevision===r.atRevision))return;
 const origin={kind:'look',look:r.look,receiptId:r.id};
 const keys=Object.keys(s.keys).filter(key=>{
  const o=s.keys[key].origin;return o?.kind==='look'&&o.receiptId===r.id;
 });
 if(!keys.length||operation==='undo'&&keys.length!==r.writes.length)return;
 const compilerRef={id:r.look.id,revision:match.summary.revision};
 const view=await inspectLook(h,{creationKey:r.creationKey,look:compilerRef,mode:r.mode,picked:[]});
 if(view.stopReason||view.bodyState!=='current')return;
 for(const key of keys){
  const k=s.keys[key],writes=r.writes.filter(w=>w.difference.effectiveKey===key);
  if(writes.length!==1)return;
  const {difference:d,generation}=writes[0],proposal=view.differences.find(row=>row.effectiveKey===key);
  const value=view.effective.find(row=>row.effectiveKey===key)?.value;
  if(!proposal||proposal.reason||!d.after||!same(value,d.after)||!same(proposal.after,d.after)||
     k.generation!==generation||generation!==r.atRevision||k.owner!==d.owner||proposal.owner!==d.owner||
     proposal.source!==d.source||!same(k.origin,origin)||!same(d.afterOrigin,origin))return;
 }
 return compilerRef;
}
