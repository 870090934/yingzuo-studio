const archivedReferenceErrors={
 ARCHIVED_REFERENCES_UNKNOWN:'旧作品的归档参考不完整，无法安全清除',
 ARCHIVED_REFERENCES_INVALID:'归档参考格式无效，无法安全清除',
 BACKUP_ARCHIVED_REFERENCES_UNKNOWN:'备份中的作品归档参考不完整，请保留原资料及原备份',
 BACKUP_ARCHIVED_REFERENCES_INVALID:'备份中的作品归档参考格式无效，请保留原资料及原备份',
} as const;

export class ArchivedReferencesError extends Error {
 constructor(readonly code:keyof typeof archivedReferenceErrors){
  super(archivedReferenceErrors[code]);
  this.name='ArchivedReferencesError';
 }
}

export const isArchivedReferenceId=(id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);

export function isArchivedReferenceList(value:unknown):value is string[]{
 if(!Array.isArray(value))return false;
 for(let index=0;index<value.length;index++){
  if(!Object.hasOwn(value,index)||!isArchivedReferenceId(value[index]))return false;
 }
 return true;
}

/** Historical rows may predate the field. Only an explicit empty array means no archived references. */
export function requireArchivedReferenceIds(value:unknown,purpose:'purge'|'backup'):readonly string[]{
 if(value===undefined)throw new ArchivedReferencesError(purpose==='purge'?'ARCHIVED_REFERENCES_UNKNOWN':'BACKUP_ARCHIVED_REFERENCES_UNKNOWN');
 if(!isArchivedReferenceList(value))
  throw new ArchivedReferencesError(purpose==='purge'?'ARCHIVED_REFERENCES_INVALID':'BACKUP_ARCHIVED_REFERENCES_INVALID');
 return value;
}
