import {categoryReferenceLibraries} from './category-reverse-config';
import {referenceAssetLibraries} from './preparation';
import type {AssetMeta} from './types';

export const standardReferenceCollections=[...new Set([
 ...Object.values(referenceAssetLibraries),...Object.values(categoryReferenceLibraries),
])];
const suffix='参考';
const withoutSuffix=(name:string)=>name.endsWith(suffix)?name.slice(0,-suffix.length):name;
const standardAliases=new Map(standardReferenceCollections.flatMap(name=>[[name,name],[withoutSuffix(name),name]]));
standardAliases.set('妆造',categoryReferenceLibraries.makeup);
standardAliases.set('妆造参考',categoryReferenceLibraries.makeup);

/** A reference group can have a short display name. Its collection has one stored name. */
export function referenceCollectionName(name:string){
 return standardAliases.get(name)??(name.endsWith(suffix)||name.length+suffix.length>40?name:name+suffix);
}

export function referenceCollectionIndex(registered:readonly string[]=[]){
 const aliases=new Map(standardAliases);
 for(const name of registered){
  const canonical=referenceCollectionName(name);
  aliases.set(name,canonical);
  aliases.set(canonical,canonical);
  const base=withoutSuffix(canonical);
  if(base&&referenceCollectionName(base)===canonical&&!aliases.has(base))aliases.set(base,canonical);
 }
 return aliases;
}

export function registeredReferenceCollections(names:readonly string[]){
 return [...new Set(names.map(referenceCollectionName))];
}
export function projectAssetCollections(asset:AssetMeta,aliases:ReadonlyMap<string,string>):AssetMeta{
 const canonical=(name:string)=>aliases.get(name)??name;
 return {...asset,collection:canonical(asset.collection),
  ...(asset.directorReferenceCollections?{directorReferenceCollections:[...new Set(asset.directorReferenceCollections.map(canonical))]}:{})};
}
