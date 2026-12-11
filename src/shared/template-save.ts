import {draftSignature} from './draft-comparison';
import {sha256} from './sha256';
import type {Template} from './types';

export type SavedTemplateIdentity = Pick<Template,'id'|'kind'|'version'>;
export type TemplateSaveSource = SavedTemplateIdentity & {digest:string};
export interface TemplateSaveKey { operationId:string; digest:string }
export interface TemplateSaveReceipt extends TemplateSaveKey {
 stored:SavedTemplateIdentity;
 derivedFrom?:TemplateSaveSource;
}
export function templateSaveDigest(template:Template,derivedFrom?:TemplateSaveSource,clearPreparationRoutes=false){
 return sha256(new TextEncoder().encode(draftSignature({template,derivedFrom,clearPreparationRoutes})));
}
export function validTemplateSaveKey(value:unknown):value is TemplateSaveKey{
 if(!value||typeof value!=='object')return false;
 const key=value as TemplateSaveKey;
 return Object.keys(key).length===2&&typeof key.operationId==='string'&&/^[a-f0-9-]{36}$/i.test(key.operationId)&&typeof key.digest==='string'&&/^[a-f0-9]{64}$/.test(key.digest);
}
