import type {AdoptedPalette} from '../shared/color/photographic';
import {validateTemplate} from '../shared/domain';
import type {PhotographyRegistry} from '../shared/photography-registry';
import type {Template} from '../shared/types';

export async function unmatchedModules(template:Template,matches:(palette:AdoptedPalette)=>Promise<boolean>){
 const missing:string[]=[];
 for(const row of template.photography?.modules??[]){
  const adopted=row.choice.adoptedPalette;
  if(adopted&&!await matches(adopted))missing.push(row.id);
 }
 return missing;
}

export async function previewTemplateImport(
 json:string, getRegistry:()=>Promise<PhotographyRegistry>, matches:(palette:AdoptedPalette)=>Promise<boolean>,
):Promise<{mode:'read-only'|'editable';template:Template;missing:string[]}>{
 const data=JSON.parse(json,(key,value)=>{
  if(['__proto__','constructor','prototype'].includes(key))throw Error('不支持的方案字段');
  return value;
 });
 if(data?.format!=='portrait-studio-template'||data.schema!==1||!data.template)throw Error('不支持的方案格式');
 const t=data.template as Template;
 const strings=(v:unknown)=>Array.isArray(v)&&v.every(s=>typeof s==='string');
 if(typeof t.name!=='string'||typeof t.instruction!=='string'||typeof t.description!=='string'||typeof t.category!=='string'
  ||!strings(t.preserve)||!strings(t.change)||!Array.isArray(t.variables)
  ||t.variables.some(v=>typeof v?.key!=='string'||typeof v.required!=='boolean'||typeof v.defaultValue!=='string')
  ||t.preserveFrom!==undefined&&(!strings(t.preserveFrom?.identity)||!strings(t.preserveFrom?.reference)))throw Error('方案字段格式无效');
 validateTemplate(t,t.photography?await getRegistry():undefined);
 const missing=await unmatchedModules(t,matches);
 return {template:t,mode:missing.length?'read-only':'editable',missing};
}
