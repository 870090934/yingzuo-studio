// Chrome storage and runtime messages may enumerate nested record keys in different orders.
// Drafts contain JSON values. Arrays retain their order (especially reference images and swatches).
export function draftSignature(value:unknown):string|undefined{
 return JSON.stringify(value,(_key,item)=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return item;
  return Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]]));
 });
}
