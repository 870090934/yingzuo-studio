import {draftSignature} from '../shared/draft-comparison';
import {editorText,type DraftParagraph,type ParagraphAction,type ParagraphEditor,type ParagraphMapping,type ParagraphSource} from '../shared/draft-paragraphs';

export interface Contribution {source:Extract<ParagraphSource,{objectId:string}>;text:string;mapping?:ParagraphMapping}
const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
function fail(code:string):never{throw Error(code);}
function validText(text:unknown){if(typeof text!=='string'||text.length>48000)fail('INVALID_CHANGE');}
export function validateParagraph(a:ParagraphAction){
 if(!a||typeof a!=='object')fail('INVALID_CHANGE');
 const fields:Record<ParagraphAction['action'],string[]>={insert:['text'],edit:['paragraphId','expectedRevision','text'],lock:['paragraphId','expectedRevision','value'],participate:['paragraphId','expectedRevision','value'],remove:['paragraphId','expectedRevision'],restore:['paragraphId','expectedRevision'],restoreAuto:['paragraphId','expectedRevision'],adoptReverse:['jobId'],reorder:['order'],clear:[],restoreStructured:[],sync:[],syncProfessional:[],syncRecipe:[],panel:['value']};
 if(!Object.hasOwn(fields,a.action)||!same(Object.keys(a).sort(),['action',...fields[a.action]].sort()))fail('INVALID_CHANGE');
 if('text' in a)validText(a.text);
 if('jobId' in a&&(typeof a.jobId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(a.jobId)))fail('INVALID_CHANGE');
 if('paragraphId' in a&&(typeof a.paragraphId!=='string'||!a.paragraphId||!Number.isSafeInteger(a.expectedRevision)||a.expectedRevision<0))fail('INVALID_CHANGE');
 if('value' in a&&typeof a.value!=='boolean')fail('INVALID_CHANGE');
 if('order' in a&&(!Array.isArray(a.order)||!a.order.every(s=>typeof s==='string')))fail('INVALID_CHANGE');
}
function paragraph(paragraphId:string,rev:number,source:ParagraphSource,text:string):DraftParagraph{
 return {paragraphId,paragraphRevision:rev,source,originalText:text,currentText:text,manuallyEdited:source.kind==='manual',locked:false,participates:true,state:'active'};
}
export function fromLegacy(text:string|undefined,legacyId:string):ParagraphEditor{
 return {mode:'structured',clearIntent:false,participates:true,paragraphs:text===undefined?[]:[paragraph(legacyId,0,{kind:'unknown'},text)]};
}
export function asFullText(doc:ParagraphEditor,text:string,base:number):ParagraphEditor{
 if(doc.mode==='fullText'&&doc.fullText?.text===text&&doc.clearIntent===(text===''))return doc;
 return {...doc,mode:'fullText',clearIntent:text==='',fullText:{text,baseRevision:doc.mode==='fullText'?doc.fullText!.baseRevision:base}};
}
const sourceKey=(s:ParagraphSource)=>'objectId' in s?JSON.stringify([s.kind,s.objectId,s.contributionKey]):undefined;
export function updateSources(doc:ParagraphEditor,sources:Contribution[],family:'professional'|'reverse'|'recipe',rev:number,seed:string,onlyOwners?:readonly string[]){
 if(doc.mode==='fullText'||doc.clearIntent)fail('EDITOR_CONFLICT');
 let nextId=0;
 for(const p of doc.paragraphs){
  if(p.source.kind!==family||onlyOwners&&!onlyOwners.includes(p.source.contributionKey))continue;
  const src=sources.find(s=>sourceKey(s.source)===sourceKey(p.source));
  if(!src&&family==='reverse')continue;
  const before=structuredClone(p);
  if(src){
   if(p.latestVersion!==src.source.version||p.latestGeneration!==src.source.generation||p.latestText!==src.text||p.sourcePresent!==true||!same(p.latestMapping,src.mapping)){
    p.sourcePresent=true;p.latestText=src.text;p.latestVersion=src.source.version;p.latestGeneration=src.source.generation;
    if(src.mapping)p.latestMapping=src.mapping;
    if(p.state==='active'&&p.participates&&!p.locked&&!p.manuallyEdited){
     p.currentText=src.text;p.originalText=src.text;p.source=src.source;if(src.mapping)p.mapping=src.mapping;
    }
   }
  }else{
   p.sourcePresent=false;
   if(p.state==='active')p.state=p.locked||p.manuallyEdited?'detached':'removed';
  }
  if(!same(before,p))p.paragraphRevision=rev;
 }
 for(const s of sources){
  if(doc.paragraphs.some(p=>sourceKey(p.source)===sourceKey(s.source)))continue;
  const p=paragraph(seed+'-'+(++nextId),rev,s.source,s.text);
  p.latestText=s.text;p.latestVersion=s.source.version;p.latestGeneration=s.source.generation;p.sourcePresent=true;if(s.mapping){p.mapping=s.mapping;p.latestMapping=s.mapping;}doc.paragraphs.push(p);
 }
 return doc;
}
export function applyParagraph(doc:ParagraphEditor,a:ParagraphAction,rev:number,seed:string,sources?:Contribution[]){
 validateParagraph(a);
 if(a.action==='clear'){doc.clearIntent=true;return doc;}
 if(a.action==='panel'){doc.participates=a.value;return doc;}
 if(a.action==='restoreStructured'){doc.mode='structured';doc.clearIntent=false;return doc;}
 if(doc.mode==='fullText'||doc.clearIntent)fail('EDITOR_CONFLICT');
 if(a.action==='adoptReverse')return updateSources(doc,sources??fail('SOURCE_STALE'),'reverse',rev,seed);
 if(a.action==='syncRecipe')return updateSources(doc,sources??fail('SOURCE_STALE'),'recipe',rev,seed);
 if(a.action==='sync'||a.action==='syncProfessional')return updateSources(doc,sources??fail('SOURCE_STALE'),'professional',rev,seed,a.action==='sync'?['lighting','camera_variation']:undefined);
 if(a.action==='insert'){doc.paragraphs.push(paragraph(seed,rev,{kind:'manual'},a.text));return doc;}
 if(a.action==='reorder'){
  const byId=new Map(doc.paragraphs.map(p=>[p.paragraphId,p]));
  if(a.order.length!==byId.size||new Set(a.order).size!==byId.size||a.order.some(id=>!byId.has(id)))fail('SCOPE_MISMATCH');
  doc.paragraphs=a.order.map((id,i)=>{const p=byId.get(id)!;return id===doc.paragraphs[i].paragraphId?p:{...p,paragraphRevision:rev};});return doc;
 }
 if(!('paragraphId' in a))fail('INVALID_CHANGE');
 const p=doc.paragraphs.find(p=>p.paragraphId===a.paragraphId);
 if(!p)fail('SCOPE_MISMATCH');
 if(p.paragraphRevision!==a.expectedRevision)fail('STALE_PARAGRAPH');
 const before=structuredClone(p);
 if(a.action==='restore'){
  if(p.state!=='removed')fail('EDITOR_CONFLICT');
  const live=sources?.find(s=>sourceKey(s.source)===sourceKey(p.source));
  if(live){
   if(p.locked&&!same(live.source,p.source))fail('LOCKED');
   if(live.mapping){p.mapping=live.mapping;p.latestMapping=live.mapping;}
   p.source=live.source;p.originalText=live.text;p.latestText=live.text;
   p.latestVersion=live.source.version;p.latestGeneration=live.source.generation;p.sourcePresent=true;
  }
  p.state=p.sourcePresent===false?'detached':'active';
 }else{
  if(p.state==='removed')fail('PARAGRAPH_REMOVED');
  switch(a.action){
   case 'edit':p.currentText=a.text;p.manuallyEdited=true;break;
   case 'lock':p.locked=a.value;break;
   case 'participate':p.participates=a.value;break;
   case 'remove':p.state='removed';break;
   case 'restoreAuto':{
    const src=sources?.find(s=>sourceKey(s.source)===sourceKey(p.source));
    if(p.locked)fail('LOCKED');if(!src)fail('SOURCE_STALE');
    if(src.mapping){p.mapping=src.mapping;p.latestMapping=src.mapping;}
    p.state='active';p.manuallyEdited=false;p.sourcePresent=true;p.source=src.source;p.latestText=src.text;p.latestVersion=src.source.version;p.latestGeneration=src.source.generation;p.currentText=src.text;p.originalText=src.text;break;
   }
  }
 }
 if(!same(p,before))p.paragraphRevision=rev;
 return doc;
}
// Undo only rows written by the original operation. Even restoring identical bytes advances their revisions.
export function undoParagraph(before:ParagraphEditor,after:ParagraphEditor,current:ParagraphEditor,revision:number,latestWholeWrite:boolean){
 const changed=after.paragraphs.filter(row=>!same(before.paragraphs.find(p=>p.paragraphId===row.paragraphId),row));
 const oldOrder=before.paragraphs.map(p=>p.paragraphId);
 const sharedOrder=after.paragraphs.filter(p=>oldOrder.includes(p.paragraphId)).map(p=>p.paragraphId);
 const reordered=!same(oldOrder,sharedOrder);
 const metadata=(d:ParagraphEditor)=>({mode:d.mode,fullText:d.fullText,participates:d.participates,clearIntent:d.clearIntent});
 const metaChanged=!same(metadata(before),metadata(after));
 if((reordered||metaChanged)&&!latestWholeWrite)fail('SUCCESSOR');
 const doc=structuredClone(current);
 for(const row of changed){
  const i=doc.paragraphs.findIndex(p=>p.paragraphId===row.paragraphId);
  if(i<0||!same(doc.paragraphs[i],row))fail('SUCCESSOR');
  const old=before.paragraphs.find(p=>p.paragraphId===row.paragraphId);
  if(row.locked&&old?.locked!==false)fail('LOCKED');
  doc.paragraphs[i]={...(old??{...row,state:'removed'}),paragraphRevision:revision};
 }
 if(metaChanged){Object.assign(doc,metadata(before));if(!before.fullText)delete doc.fullText;}
 if(reordered)doc.paragraphs=oldOrder.map(id=>doc.paragraphs.find(p=>p.paragraphId===id)!);
 return doc;
}
export function validateSize(doc:ParagraphEditor){
 if(editorText(doc).length>48000||doc.paragraphs.length>1000)fail('INVALID_CHANGE');
}
