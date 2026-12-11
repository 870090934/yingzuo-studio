// Paragraph identity is scoped by the parent draft and target. Array order is display order.
export type ParagraphSource =
 | {kind:'manual'|'unknown'}
 | {kind:'reverse'|'professional'|'recipe';objectId:string;version:string;contributionKey:string;generation?:number};
export interface ParagraphMapping {
 status:'mapped'|'opaque'|'omitted';reason?:string;libraryVersion?:string;
 fields:{key:string;value:string;kind:string;optionIds?:string[];instanceId?:string;locked?:boolean;
  decision:string;contributors:{kind:string;owner:string;objectId:string;version:string|number;contributionKey:string;receiptId?:string;value:string}[]}[];
}
export interface DraftParagraph {
 mapping?:ParagraphMapping;latestMapping?:ParagraphMapping;
 paragraphId:string; paragraphRevision:number; source:ParagraphSource;
 originalText:string; currentText:string; manuallyEdited:boolean; locked:boolean; participates:boolean;
 state:'active'|'removed'|'detached'; latestText?:string; latestVersion?:string; latestGeneration?:number; sourcePresent?:boolean;
}
export interface ParagraphEditor {
 paragraphs:DraftParagraph[]; clearIntent:boolean; participates:boolean;
 fullText?:{text:string;baseRevision:number}; mode:'structured'|'fullText';
}
export type ParagraphAction =
 | {action:'insert';text:string}
 | {action:'edit';paragraphId:string;expectedRevision:number;text:string}
 | {action:'lock'|'participate';paragraphId:string;expectedRevision:number;value:boolean}
 | {action:'remove'|'restore'|'restoreAuto';paragraphId:string;expectedRevision:number}
 | {action:'adoptReverse';jobId:string}
 | {action:'reorder';order:string[]}
 | {action:'clear'|'restoreStructured'|'sync'|'syncProfessional'|'syncRecipe'}
 | {action:'panel';value:boolean};
export function structuredText(doc:ParagraphEditor,participating=false){
 return doc.paragraphs.filter(p=>p.state!=='removed'&&(!participating||p.participates)).map(p=>p.currentText).join('\n\n');
}
export function editorText(doc:ParagraphEditor){
 return doc.clearIntent?'':doc.mode==='fullText'?doc.fullText!.text:structuredText(doc);
}
export function effectiveText(doc:ParagraphEditor){
 if(!doc.participates||doc.clearIntent)return '';
 if(doc.mode==='fullText'){
  if(doc.paragraphs.some(p=>p.locked||!p.participates||p.state!=='active'))throw Error('UNMAPPED_FULL_TEXT');
  return doc.fullText!.text;
 }
 return structuredText(doc,true);
}
