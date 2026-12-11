import {referenceCollectionIndex,registeredReferenceCollections,standardReferenceCollections} from './asset-collections';

export function capturedReferenceLibraries(registered:readonly string[]=[]){
 return [...new Set([...standardReferenceCollections,...registeredReferenceCollections(registered)])];
}
export function capturedReferenceLibrary(value:unknown,registered:readonly string[]=[]){
 const collection=typeof value==='string'?referenceCollectionIndex(registered).get(value):undefined;
 if(!collection)throw Error('请选择已登记的参考类型');
 return collection;
}
