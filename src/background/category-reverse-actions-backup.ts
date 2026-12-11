import {categoryRecipeById} from '../shared/category-reverse-recipes';
import {matchesCategoryIdentity} from '../shared/category-reverse-actions';
import type {AssetMeta} from '../shared/types';
import {digest} from './look-owners';
import {same} from './look-draft';
import {categoryCatalogPrefix,permitsBodyTrace,categoryMaterialAllows,categoryMaterialKey,categoryGrantId,categoryMaterialTrace,type CategoryOutputGrant,type CategoryImageMeta,type CategoryMaterial} from './category-reverse-actions';
import {categoryTraceSegments} from './category-reverse-actions-targets';
import type {Store} from './store';

type ArchivedMaterial=Omit<CategoryMaterial,'fixture'|'fixtureGrants'>;
export interface CategoryMaterialArchive {schema:1;materials:ArchivedMaterial[]}
interface ArchiveImage {id:string;hash:string}
const idValid=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const shaValid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const revisionValid=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
const fields=new Set(['outputId','outputRevision','outputSetId','track','categoryId','sourceId','sourceRevision','callId','attemptId',
 'digest','assetId','originalText','listed','revision','grantRevision','archiveOrigin','trace','traceDigest','preset','createdAt']);
const categories=new Set(['decompose','white','sketch','wardrobe','hair','makeup','pose','scene','prop','lighting','composition']);
const error=(reason:string)=>Error('分类素材备份：'+reason);

export async function collectCategoryArchive(db:Store,assets:AssetMeta[],full:boolean):Promise<CategoryMaterialArchive|undefined>{
 const names=new Map(assets.map(asset=>[asset.id,asset.name]));
 const rows=(await db.all('meta')).filter(record=>record.id.startsWith(categoryCatalogPrefix));
 const materials:ArchivedMaterial[]=[];
 for(const {id,value} of rows){
  const item=value as CategoryMaterial;
  if(!item||typeof item!=='object')throw error('素材记录异常，请先核对原资料');
  const {fixture:_fixture,fixtureGrants:_grants,trace:_trace,traceDigest:_traceDigest,...entry}=item;
  if(!full&&(!item.assetId||!names.has(item.assetId))||!item.listed&&!item.assetId)continue;
  if(!item.listed||!names.has(item.sourceId)||item.track==='image'&&(!item.assetId||!names.has(item.assetId))||
   id!==categoryMaterialKey(item.outputId,item.outputRevision)||!await categoryMaterialAllows(db,item,'archiveExport'))
   throw error('素材「'+(names.get(item.assetId??'')??item.outputId)+'」缺少导出授权或完整来源，请检查范围');
  if(item.track==='text'){
   const grant=(await db.get('meta',categoryGrantId(item.outputId)))?.value as CategoryOutputGrant|undefined;
   const body=grant?.bodyRights;
   const original=(await db.get('meta','categoryReverse:v1:output:'+item.outputId))?.value as import('./category-reverse-actions').CategoryOutput|undefined;
   if(original&&(!matchesCategoryIdentity(item,original)||original.text!==item.originalText||!grant||!permitsBodyTrace(original,grant,'save-with-asset')))throw error('正文包含受限追溯内容');
   if(!original&&Object.entries(item.trace??{}).some(([key,text])=>item.originalText?.includes(text)&&!grant?.traceRights?.[key as keyof NonNullable<CategoryMaterial['trace']>]?.includes('save-with-asset')))throw error('正文包含受限追溯内容');
   if(!body||!matchesCategoryIdentity(body.identity,item)||body.digest!==item.digest||!body.purposes.includes('save-with-asset')||
    await digest(item.originalText)!==body.digest)throw error('该版分类正文缺少随材保存权限');
  }
  const trace=await categoryMaterialTrace(db,item,'save-with-asset');
  materials.push(Object.keys(trace).length?{...entry,trace,traceDigest:await digest(trace)}:entry);
 }
 if(!materials.length&&!assets.some(asset=>(asset as CategoryImageMeta).categoryReverseMaterial))return;
 return {schema:1,materials};
}

export function validateCategoryArchive(schema:number,archive:CategoryMaterialArchive|undefined,assets:AssetMeta[],images:ArchiveImage[]){
 const marked=assets.filter(asset=>(asset as CategoryImageMeta).categoryReverseMaterial!==undefined) as CategoryImageMeta[];
 if(schema===1){
  if(archive||marked.length)throw error('版本1不支持分类素材关系');
  return;
 }
 if(!archive||archive.schema!==1||!Array.isArray(archive.materials)||!archive.materials.length||archive.materials.length>10000)
  throw error('缺少分类素材清单；普通备份兼容版本1');
 const byAsset=new Map(assets.map(asset=>[asset.id,asset]));
 const byImage=new Map(images.map(image=>[image.id,image]));
 const keys=new Set<string>(),linkedAssets=new Map<string,string>();
 for(const row of archive.materials){
  if(!row||typeof row!=='object'||Object.keys(row).some(key=>!fields.has(key))||
   ![row.outputId,row.sourceId,row.outputSetId,row.callId,row.attemptId].every(idValid)||
   ![row.outputRevision,row.revision,row.grantRevision].every(revisionValid)||!categories.has(row.categoryId)||!shaValid(row.digest)||row.listed!==true||
   !byAsset.has(row.sourceId)||!byImage.has(row.sourceId)||row.sourceId===row.assetId||
   (typeof row.sourceRevision==='number'?row.sourceRevision!==byAsset.get(row.sourceId)?.createdAt:
    !shaValid(row.sourceRevision)||row.sourceRevision!==byImage.get(row.sourceId)?.hash))
   throw error('素材记录、版本或来源无效');
  if(row.createdAt!==undefined&&(!Number.isFinite(row.createdAt)||row.createdAt<0))throw error('记录时间无效');
  if(row.preset!==undefined){
   const known=typeof row.preset?.id==='string'?categoryRecipeById.get(row.preset.id):undefined;
   if(!known||known.name!==row.preset.name||known.category!==row.categoryId||known.output!==row.track||
    known.usage!==row.preset.usage||typeof row.preset.version!=='string'||!/^R1\.0(?: · 自定义 v[1-9][0-9]*)?$|^原有自定义正文$/.test(row.preset.version)||
    Object.keys(row.preset).some(key=>!['id','name','usage','version'].includes(key)))throw error('分支配方标识无效');
  }
  if(row.archiveOrigin&&(!idValid(row.archiveOrigin.sourceId)||!idValid(row.archiveOrigin.outputId)||
   row.archiveOrigin.assetId!==undefined&&!idValid(row.archiveOrigin.assetId)))throw error('原始来源标识无效');
  if(row.trace===undefined?row.traceDigest!==undefined:!row.trace||typeof row.trace!=='object'||Array.isArray(row.trace)||
   !shaValid(row.traceDigest)||!Object.keys(row.trace).length||Object.entries(row.trace).some(([key,value])=>
    !(categoryTraceSegments as readonly string[]).includes(key)||typeof value!=='string'||!value.trim()||value.length>48000))
   throw error('素材溯源字段无效');
  const key=categoryMaterialKey(row.outputId,row.outputRevision);
  if(keys.has(key))throw error('输出标识重复');
  keys.add(key);
  if(row.track==='image'){
   const marker=(byAsset.get(row.assetId??'') as CategoryImageMeta|undefined)?.categoryReverseMaterial;
   if(!row.assetId||row.originalText!==undefined||linkedAssets.has(row.assetId)||!marker||
    marker.referenceOnly!==false||marker.key!==key||!byImage.has(row.assetId))throw error('图片素材引用缺失或重复');
   linkedAssets.set(row.assetId,row.sourceId);
  }else if(row.track!=='text'||row.assetId!==undefined||typeof row.originalText!=='string'||!row.originalText.trim()||
   row.originalText.length>12000)throw error('文字素材无有效正文');
 }
 if(marked.some(asset=>!linkedAssets.has(asset.id)))throw error('分类图片没有素材记录');
 const proved=new Set<string>();
 for(const id of linkedAssets.keys()){
  const chain=new Set<string>();
  let cursor:string|undefined=id;
  while(cursor&&!proved.has(cursor)){
   if(chain.has(cursor))throw error('素材来源互相引用');
   chain.add(cursor);cursor=linkedAssets.get(cursor);
  }
  chain.forEach(entry=>proved.add(entry));
 }
}

export async function verifyCategoryArchiveText(archive:CategoryMaterialArchive|undefined){
 for(const row of archive?.materials??[]){
  if(row.track==='text'&&await digest(row.originalText)!==row.digest)throw error('文字校验失败');
  if(row.trace&&await digest(row.trace)!==row.traceDigest)throw error('素材溯源校验失败');
 }
}

export async function prepareCategoryArchiveRestore(db:Store,archive:CategoryMaterialArchive|undefined,policy:'keep'|'copy',
 remap:(id:string)=>string){
 const ops:Parameters<Store['write']>[0]=[];
 const markers=new Map<string,NonNullable<CategoryImageMeta['categoryReverseMaterial']>>();
 for(const row of archive?.materials??[]){
  const originalKey=categoryMaterialKey(row.outputId,row.outputRevision);
  const occupied=await db.get('meta',originalKey);
  const assetId=row.assetId&&remap(row.assetId),sourceId=remap(row.sourceId);
  const cloned=policy==='copy'&&(!!occupied||assetId!==row.assetId||sourceId!==row.sourceId);
  const outputId=cloned?crypto.randomUUID():row.outputId;
  const key=categoryMaterialKey(outputId,row.outputRevision);
  const value:CategoryMaterial={...row,assetId,sourceId,outputId,
   archiveOrigin:row.archiveOrigin??{outputId:row.outputId,sourceId:row.sourceId,...(row.assetId?{assetId:row.assetId}:{})}};
  if(assetId)markers.set(row.assetId!,{key,referenceOnly:false});
  if(policy==='keep'&&occupied){
   const live=occupied.value as CategoryMaterial;
   const {fixture:_fixture,fixtureGrants:_grants,archiveOrigin:_origin,...existing}=live;
   const {archiveOrigin:_incoming,...incoming}=row;
   if(!same(existing,incoming))throw error('同编号素材记录不同，请另存副本');
   continue;
  }
  if(assetId===row.assetId&&assetId){
   const current=await db.get('assets',assetId) as CategoryImageMeta|undefined;
   if(current&&!same(current.categoryReverseMaterial,markers.get(row.assetId!)))throw error('现有图片的分类来源不同，请另存副本');
  }
  ops.push({table:'meta',id:key,update:live=>{
   if(live)throw error('素材记录已改变，请重新导入');
   return {id:key,value};
  }});
 }
 return {ops,markers};
}
