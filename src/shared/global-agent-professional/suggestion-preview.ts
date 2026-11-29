import {draftSignature} from '../draft-comparison';
import type {DraftBinding} from '../draft-target';
import type {DirectorAdvice} from '../installed-agent';
import type {AdviceChange,AdviceDelta} from '../p06-advisory';
import {assertProfessionalMixPreview,type BoundProfessionalMixHandoff} from '../professional-mix';
import type {TransactionPreview} from '../global-agent-g2';
import {describeDirectorSuggestionArea} from './suggestion-areas';

type Suggestion=DirectorAdvice['suggestions'][number];
type TextChange=Extract<AdviceChange,{kind:'paragraphText'|'freeText'}>;
type AdviceIdentity={candidateId:string;revision:number;suggestionIndex:number};
export type ReviewedSuggestion=AdviceIdentity & {suggestion:Suggestion};

/** Built by the caller from the user's explicit selection and a fresh response from the original owner.
 * It is not an RPC payload. The model supplies only its text, never the selected coordinate or a preview. */
export type SuggestionReviewInput=
  | {kind:'professional'; selection:ReviewedSuggestion; handoff:BoundProfessionalMixHandoff; preview:TransactionPreview}
  | {kind:'draft'; selection:ReviewedSuggestion; binding:DraftBinding; requested:TextChange;
     preview:DraftBinding & {status:'preview';capability:'trustedConfirm'|'previewOnly';deltas:AdviceDelta[]}};

interface SuggestionDifference {
  key:string; before:string|readonly string[]; after:string|readonly string[];
  editorBefore?:readonly string[]; ratio?:{before:string;after:string};
}

export function reviewDirectorSuggestion(candidate:ReviewedSuggestion,input?:SuggestionReviewInput) {
  const suggestion=candidate.suggestion;
  const area=describeDirectorSuggestionArea(suggestion.target);
  const advice=(reason:string)=>({state:'advice' as const,suggestion,reason,differences:[] as SuggestionDifference[]});
  if(!area)return advice('目标尚无映射，保留原建议。');
  if(!input)return advice(area.guidance);
  if(!candidate.candidateId.trim()||!Number.isSafeInteger(candidate.revision)||candidate.revision<0||
    !Number.isSafeInteger(candidate.suggestionIndex)||candidate.suggestionIndex<0||
    draftSignature(candidate)!==draftSignature(input.selection))return advice('所选建议或候选修订已变化。');
  if(input.kind==='professional'&&(suggestion.target==='profession'||suggestion.target==='plan')){
    // The template host may only return a selected subset. Never advertise adoption of the whole plan.
    try{assertProfessionalMixPreview(input.handoff,input.preview);}catch{return advice('专业方案、草稿或所选字段已变化。');}
    if(!input.preview.rows.length)return advice('未选择专业字段。');
    const differences:SuggestionDifference[]=input.preview.rows.map(r=>({key:r.id,before:[...r.before],after:[...r.after],
      editorBefore:[...r.editorBefore],...(r.ratio?{ratio:{...r.ratio}}:{})}));
    return {state:'owner-preview' as const,suggestion,differences,owner:'professional' as const,
      scope:'仅当前已选专业字段',source:{id:input.preview.planId,revision:input.preview.planRevision}};
  }
  if(input.kind==='draft'&&(suggestion.target==='editor'||suggestion.target==='local_edit')){
    const {binding,preview,requested}=input;
    if((binding.scope.kind==='localEdit')!==(suggestion.target==='local_edit')||
       preview.draftId!==binding.draftId||preview.draftRevision!==binding.draftRevision||
       draftSignature(preview.scope)!==draftSignature(binding.scope)||preview.status!=='preview'||
       preview.capability!=='trustedConfirm'||requested.text!==suggestion.change)
      return advice('当前稿域、文字或可采用权限与本次选择不符。');
    const rows=preview.deltas.filter(d=>d.selectable&&draftSignature(d.change)===draftSignature(requested));
    if(rows.length!==1||typeof rows[0].previousValue!=='string'||rows[0].nextValue!==requested.text)
      return advice('原草稿未返回这一项可采用的文字差异。');
    return {state:'owner-preview' as const,suggestion,owner:'draft' as const,scope:'仅当前选择的正文',source:{draftId:binding.draftId,draftRevision:binding.draftRevision,scope:binding.scope},
      differences:[{key:rows[0].changeId,before:rows[0].previousValue,after:requested.text}]};
  }
  return advice(area.guidance);
}
