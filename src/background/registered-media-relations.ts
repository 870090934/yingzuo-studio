import type {CharacterMediaLibrary} from '../shared/character-media';
import type {TemplateCover} from '../shared/registered-media';
import type {BackupScope} from '../shared/types';
import {characterMediaPrefix} from './character-media';
import {templateCoverPrefix} from './template-cover';

type MetaRow={id:string;value:unknown};

export function retainsRegisteredMedia(rows:MetaRow[],assetId:string){
 return rows.some(row=>{
  if(row.id.startsWith(templateCoverPrefix))return (row.value as TemplateCover|undefined)?.media?.assetId===assetId;
  if(row.id.startsWith(characterMediaPrefix))return (row.value as CharacterMediaLibrary|undefined)?.versions
   .some(version=>version.images.some(image=>image.assetId===assetId));
  return false;
 });
}

/** The current ZIP readers do not represent these relations. Prevent lossy backups in the affected scopes. */
export function assertLegacyArchiveKeepsMedia(rows:MetaRow[],scope:BackupScope){
 const includesCard=(id:string)=>scope.type==='all'||scope.type==='card'&&scope.id===id;
 const includesTemplate=(id:string)=>scope.type==='all'||scope.type==='template'&&scope.id===id;
 for(const row of rows){
  if(row.id.startsWith(characterMediaPrefix)){
   const item=row.value as CharacterMediaLibrary|undefined;
   if(item?.versions?.length&&includesCard(item.cardId))throw Error('当前 ZIP 版本无法保留人物部件版本，已停止导出');
  }
  if(row.id.startsWith(templateCoverPrefix)){
   const item=row.value as TemplateCover|undefined;
   if(item?.media&&includesTemplate(item.target.id))throw Error('当前 ZIP 版本无法保留方案封面，已停止导出');
  }
 }
}
