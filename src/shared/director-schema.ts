// The schemas come exclusively from the packaged director contract, never from a model or a caller.
interface Schema {
 type?:string;const?:string;enum?:readonly string[];properties?:Record<string,Schema>;
 required?:readonly string[];additionalProperties?:boolean;items?:Schema;maxItems?:number;
 minimum?:number;maximum?:number;minLength?:number;maxLength?:number;
}
export function matchesDirectorSchema(value:unknown,definition:object):boolean{
 const s=definition as Schema;
 if(s.const!==undefined)return value===s.const;
 if(s.enum)return typeof value==='string'&&s.enum.includes(value);
 switch(s.type){
  case 'string':return typeof value==='string'&&value.length>=(s.minLength??0)&&value.length<=(s.maxLength??Infinity);
  case 'integer':return typeof value==='number'&&Number.isSafeInteger(value)&&value>=(s.minimum??-Infinity)&&value<=(s.maximum??Infinity);
  case 'array':return Array.isArray(value)&&value.length<=(s.maxItems??Infinity)&&!!s.items&&value.every(v=>matchesDirectorSchema(v,s.items!));
  case 'object':{
   if(!value||typeof value!=='object'||Array.isArray(value)||!s.properties||s.additionalProperties!==false)return false;
   return (s.required??[]).every(k=>Object.hasOwn(value,k))&&Object.entries(value).every(([k,v])=>
    Object.hasOwn(s.properties!,k)&&matchesDirectorSchema(v,s.properties![k]));
  }
  default:return false;
 }
}
