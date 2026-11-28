import schema from '../../collaboration/experience/packages/p06-draft/host/draft-data.schema.json';
import type {CreateRequest,PreparationKind} from './types';
import type {DraftScope} from './draft-target';
import {sha256} from './sha256';

export type ExecutionAction='prepare'|'generate'|'pipeline';
export type InputMasks=Record<'source'|'identity'|'recipe'|'includePanelPrompt'|'useExtraPrompt'|'decompose'|'white'|'sketch',boolean>;
export type FrozenAsset={assetId:string;role:string;ordinal:number;bytesSha256:string};
export interface ExecutionSelection {
 shotIds:string[];outputs:PreparationKind[];routes:{stageId:string;provider:string;model:string}[];
 count:number;masks:InputMasks;orderedAssets:FrozenAsset[];request:CreateRequest;
}
export interface ExecutionIntent {draftId:string;expectedRevision:number;scope:DraftScope;operationId:string;action:ExecutionAction;selection:ExecutionSelection}
export interface ExecutionKey {bindingId:string;bindingDigest:string}
export const maskNames=['source','identity','recipe','includePanelPrompt','useExtraPrompt','decompose','white','sketch'] as const;

// The approved wire format sorts Unicode scalar values and represents numbers independently of the JSON printer.
function unicodeOrder(left:string,right:string){
 const a=Array.from(left),b=Array.from(right);
 for(let i=0;i<Math.min(a.length,b.length);i++){
  const difference=a[i].codePointAt(0)!-b[i].codePointAt(0)!;if(difference)return difference;
 }
 return a.length-b.length;
}
function wireValue(value:unknown):unknown{
 if(value===null||typeof value==='boolean')return value;
 if(typeof value==='string'){
  if(/[\uD800-\uDFFF]/u.test(value))throw Error('INVALID_REQUEST');return value;
 }
 if(typeof value==='number'){
  if(!Number.isFinite(value)||Number.isInteger(value)&&!Number.isSafeInteger(value))throw Error('INVALID_REQUEST');
  const bytes=new DataView(new ArrayBuffer(8));bytes.setFloat64(0,value||0);
  return ['n',Array.from(new Uint8Array(bytes.buffer),byte=>byte.toString(16).padStart(2,'0')).join('')];
 }
 if(Array.isArray(value)){
  const rows=[];for(let i=0;i<value.length;i++){if(!Object.hasOwn(value,i))throw Error('INVALID_REQUEST');rows.push(wireValue(value[i]));}return ['a',rows];
 }
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)throw Error('INVALID_REQUEST');
 return ['o',Object.entries(value).sort(([a],[b])=>unicodeOrder(a,b)).map(([k,v])=>[wireValue(k),wireValue(v)])];
}
export function executionDigest(domain:string,value:unknown){return sha256(new TextEncoder().encode(domain+'\0'+JSON.stringify(wireValue(value))));}

type Rule={type?:string|string[];$ref?:string;enum?:unknown[];const?:unknown;oneOf?:Rule[];anyOf?:Rule[];allOf?:Rule[];
 if?:Rule;then?:Rule;else?:Rule;required?:string[];properties?:Record<string,Rule>;additionalProperties?:boolean|Rule;
 minimum?:number;maximum?:number;minLength?:number;maxLength?:number;pattern?:string;items?:Rule;minItems?:number;maxItems?:number;uniqueItems?:boolean};
const definitions:Record<string,Rule>=schema.$defs as unknown as Record<string,Rule>;
function matches(value:unknown,s:Rule):boolean{
 if(s.$ref){const key=s.$ref.split('/').at(-1)!;return Object.hasOwn(definitions,key)&&matches(value,definitions[key]);}
 if(Object.hasOwn(s,'const')&&s.const!==value||s.enum&&!s.enum.includes(value))return false;
 if(s.anyOf&&!s.anyOf.some(r=>matches(value,r))||s.oneOf&&s.oneOf.filter(r=>matches(value,r)).length!==1||s.allOf&&!s.allOf.every(r=>matches(value,r)))return false;
 if(s.if){const branch=matches(value,s.if)?s.then:s.else;if(branch&&!matches(value,branch))return false;}
 const type=value===null?'null':Array.isArray(value)?'array':typeof value;
 if(s.type){const types=Array.isArray(s.type)?s.type:[s.type];if(!types.includes(type)&&!(types.includes('integer')&&Number.isSafeInteger(value)))return false;}
 if(typeof value==='number')return Number.isFinite(value)&&value>=(s.minimum??-Infinity)&&value<=(s.maximum??Infinity);
 if(typeof value==='string'){const n=Array.from(value).length;return n>=(s.minLength??0)&&n<=(s.maxLength??Infinity)&&(!s.pattern||new RegExp(s.pattern,'u').test(value));}
 if(Array.isArray(value))return value.length>=(s.minItems??0)&&value.length<=(s.maxItems??Infinity)&&(!s.uniqueItems||new Set(value.map(v=>JSON.stringify(wireValue(v)))).size===value.length)&&(!s.items||value.every(v=>matches(v,s.items!)));
 if(value&&typeof value==='object'){
  if(s.required?.some(k=>!Object.hasOwn(value,k)))return false;
  return Object.entries(value).every(([key,v])=>s.properties&&Object.hasOwn(s.properties,key)?matches(v,s.properties[key]):
   typeof s.additionalProperties==='object'?matches(v,s.additionalProperties):s.additionalProperties!==false);
 }
 return true;
}
export function validateSelection(value:unknown):asserts value is ExecutionSelection{
 if(!matches(value,definitions.selection))throw Error('INVALID_REQUEST');
 wireValue(value);
}
export function validExecutionScope(scope:unknown){return matches(scope,definitions.scope);}
