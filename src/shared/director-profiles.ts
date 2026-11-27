import type {DirectorModels} from './director-models';
import rolePackage from './global-agent-professional/role-package.json';
import facets from './global-agent-professional/facets.json';

export const directorBase=rolePackage.roles[0];
export const directorFacets=facets.map(f=>({id:f.domain,guidance:f.guidance}));
export type DirectorProfile={name:string;brief:string;facets:string[]};
export type DirectorVersion=DirectorProfile&{id:string;version:number;parent:string};
export type DirectorCatalog={revision:number;active:string|null;versions:DirectorVersion[];modelsByVersion?:Record<string,DirectorModels>};
export const directorKey=(p:DirectorVersion)=>p.id+'@'+p.version;
export const initialDirectorCatalog=():DirectorCatalog=>({revision:0,active:directorBase.id,versions:[]});
export function validateDirectorProfile(input:unknown):DirectorProfile{
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('岗位配置应为对象');
  const p=input as Record<string,unknown>;
  if(Object.keys(p).some(k=>!['name','brief','facets'].includes(k))||
    typeof p.name!=='string'||!p.name.trim()||p.name.length>64||
    typeof p.brief!=='string'||!p.brief.trim()||p.brief.length>4000||
    !Array.isArray(p.facets)||p.facets.length>directorFacets.length||
    p.facets.some(id=>!directorFacets.some(f=>f.id===id))||new Set(p.facets).size!==p.facets.length)
    throw Error('请检查岗位名称、工作简报和已登记知识分面');
  return {name:p.name.trim(),brief:p.brief.trim(),facets:[...p.facets]};
}
export function directorDefinitionKey(c:DirectorCatalog){return c.active===directorBase.id?directorBase.id+'@'+directorBase.version:c.active;}

