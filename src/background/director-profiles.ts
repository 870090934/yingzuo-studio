import {unboundDirectorModels,updateDirectorModels} from '../shared/director-models';
import type {Store} from './store';
import {directorBase,directorKey,initialDirectorCatalog,validateDirectorProfile,type DirectorCatalog} from '../shared/director-profiles';

const key='directorProfiles:v1';
export async function readDirectorCatalog(db:Store):Promise<DirectorCatalog>{
  const row=await db.get('meta',key);
  return row?row.value as DirectorCatalog:initialDirectorCatalog();
}
export async function changeDirectorCatalog(db:Store,command:Record<string,unknown>):Promise<DirectorCatalog>{
  const saved=await db.mutate('meta',key,row=>{
    const c=row?row.value as DirectorCatalog:initialDirectorCatalog();
    if(command.expectedRevision!==c.revision)throw Error('岗位版本已变化，请重新载入');
    if(command.action==='bindModel'){
      if(Object.keys(command).some(k=>!['action','key','lane','model','expectedRevision'].includes(k)))throw Error('岗位模型只接受登记字段');
      const roleKey=c.active===directorBase.id?directorBase.id+'@'+directorBase.version:c.active;
      if(!roleKey||command.key!==roleKey)throw Error('请重新选择当前启用的岗位版本');
      const models=updateDirectorModels(c.modelsByVersion?.[roleKey]??unboundDirectorModels(),command.lane,command.model);
      return {id:key,value:{...c,revision:c.revision+1,modelsByVersion:{...c.modelsByVersion,[roleKey]:models}}};
    }
    if(command.action==='activate'){
      const active=command.key;
      if(active!==null&&active!==directorBase.id&&!c.versions.some(p=>directorKey(p)===active))throw Error('所选岗位版本不存在');
      return {id:key,value:{...c,active,revision:c.revision+1}};
    }
    if(command.action!=='derive'&&command.action!=='revise')throw Error('不支持此岗位操作');
    const source=c.versions.find(v=>directorKey(v)===command.key);
    if(!source&&command.key!==directorBase.id)throw Error('岗位来源版本不存在');
    if(command.action==='revise'&&(!source||c.versions.some(v=>v.id===source.id&&v.version>source.version)))throw Error('请从此岗位的最新自定义版本修订');
    if(c.versions.length>=128)throw Error('本地岗位版本数已达上限');
    const profile=validateDirectorProfile(command.profile);
    const next={...profile,id:command.action==='revise'?source!.id:crypto.randomUUID(),
      version:command.action==='revise'?source!.version+1:1,parent:source?directorKey(source):directorBase.id+'@'+directorBase.version};
    return {id:key,value:{...c,revision:c.revision+1,versions:[...c.versions,next]}};
  });
  return saved.value as DirectorCatalog;
}
