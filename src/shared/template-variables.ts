import type {FrozenVariable,Template,TemplateVariable} from './types';

function invalid(v:TemplateVariable):never{throw Error('模板变量定义或取值无效：'+v.key);}

export function variableValue(v:TemplateVariable,input:unknown,requireValue=true):FrozenVariable['value'] {
 if(input===undefined||input===null||input===''){
  if(requireValue&&v.required)throw Error('请填写模板变量：'+v.key);
  return null;
 }
 switch(v.type){
  case 'text':
   if(typeof input!=='string'||input.length>(v.maxLength??16000))return invalid(v);
   if(v.required&&!input.trim())throw Error('请填写模板变量：'+v.key);
   return input;
  case 'enum':
   if(typeof input!=='string'||!v.values?.includes(input))return invalid(v);
   return input;
  case 'boolean':
   if(input===true||input==='true')return true;
   if(input===false||input==='false')return false;
   return invalid(v);
  case 'integer':case 'number':{
   if(typeof input!=='number'&&(typeof input!=='string'||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(input)))return invalid(v);
   const n=Number(input);
   if(!Number.isFinite(n)||v.type==='integer'&&!Number.isSafeInteger(n)||v.minimum!==undefined&&n<v.minimum||v.maximum!==undefined&&n>v.maximum)return invalid(v);
   return n;
  }
  default:return invalid(v);
 }
}

export function checkVariable(v:TemplateVariable){
 if(v.type===undefined)return;
 if(Object.keys(v).some(k=>!['key','required','defaultValue','type','minimum','maximum','maxLength','values'].includes(k)))return invalid(v);
 if(!['text','integer','number','boolean','enum'].includes(v.type)||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(v.key)||
   typeof v.required!=='boolean'||typeof v.defaultValue!=='string')return invalid(v);
 for(const bound of [v.minimum,v.maximum]){
  if(bound===undefined)continue;
  if(!['integer','number'].includes(v.type)||!Number.isFinite(bound)||v.type==='integer'&&!Number.isSafeInteger(bound))return invalid(v);
 }
 if(v.maximum!==undefined&&v.minimum!==undefined&&v.maximum<v.minimum)return invalid(v);
 if(v.maxLength!==undefined&&(v.type!=='text'||!Number.isSafeInteger(v.maxLength)||v.maxLength<1||v.maxLength>16000))return invalid(v);
 if(v.type==='enum'){
  if(!Array.isArray(v.values)||!v.values.length||v.values.length>128||v.values.some(x=>typeof x!=='string'||!x.length||x.length>256)||new Set(v.values).size!==v.values.length)return invalid(v);
 }else if(v.values!==undefined)return invalid(v);
 variableValue(v,v.defaultValue,false);
}

export function freezeVariables(template:Template,values:Record<string,unknown>):FrozenVariable[]{
 return template.variables.filter(v=>v.type!==undefined).map(definition=>{
  checkVariable(definition);
  const input=Object.hasOwn(values,definition.key)?values[definition.key]:definition.defaultValue;
  return {templateId:template.id,templateVersion:template.version,definition:{...definition},value:variableValue(definition,input)};
 });
}
