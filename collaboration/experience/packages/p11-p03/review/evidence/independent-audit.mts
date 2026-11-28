import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {categoryReversePreview, CATEGORY_GROUPS} from './src/shared/category-reverse-preview.ts';
import {prepareAssetPurge} from './src/background/asset-retention.ts';
import {Store} from './src/background/store.ts';
import {DEFAULT_PREFS} from './src/shared/defaults.ts';

const file = await readFile(process.argv[2], 'utf8');
const vectors = JSON.parse(file);
const expectedModes = ['text','image','both'];
const expectedCategories = CATEGORY_GROUPS.flatMap(group => group.items.map(item => item.id)).sort();
assert.deepEqual(vectors.categoryIds.slice().sort(), expectedCategories);
assert.deepEqual(vectors.modes.slice().sort(), expectedModes.slice().sort());
const seen = new Set();
for (const row of vectors.capabilityVectors) {
 const {request} = row.request ?? row.input ?? {};
 const selection = request ?? Object.values(row).find(v => v?.request)?.request;
 assert.ok(selection);
 const expected = selection.globalMode === 'both' ? ['image','text'] : [selection.globalMode];
 const preview = categoryReversePreview({...selection, source:{id: selection.sourceAssetId}});
 assert.equal(preview.issues.length,0);
 assert.deepEqual(preview.rows.map(r=>[r.id,r.mode,r.explicit]), [[selection.categories[0],selection.globalMode,false]]);
 assert.ok(preview.rows.every(r=>r.available===false && r.plannedCalls===null));
 const key = selection.categories[0] + ':' + selection.globalMode;
 assert.ok(!seen.has(key));
 seen.add(key);
 assert.deepEqual(row.expectedTracks,expected);
}
assert.equal(seen.size, 30);
const only = categoryReversePreview({source:{id:'sample-fx'},categories:[],globalMode:'both',overrides:{},includeOverallPrompt:true,recipe:{id:'r',version:1,name:'fixture'}});
assert.deepEqual(only.rows.map(r=>[r.id,r.mode]),[['overall','text']]);
const dup = categoryReversePreview({source:{id:'sample-fx'},categories:['hair','hair','unknown'],globalMode:'text',overrides:{},includeOverallPrompt:false});
assert.equal(dup.issues.length,2);
assert.deepEqual(dup.rows.map(r=>r.id),['hair']);
const registered = categoryReversePreview({source:{id:'sample-fx'},categories:['hair','wardrobe'],globalMode:'text',overrides:{hair:'image'},includeOverallPrompt:false});
assert.deepEqual(registered.rows.map(r=>[r.id,r.mode,r.explicit]),[['hair','image',true],['wardrobe','text',false]]);

async function oldCreationProbe(omit){
 const db = new Store('p11-independent-' + crypto.randomUUID());
 const data = new Blob(['synthetic'], {type:'image/png'});
 const asset={id:'target',name:'synthetic',kind:'source',mime:data.type,width:1,height:1,size:data.size,blob:data,thumb:data,createdAt:1,deletedAt:2,tags:[],collection:'',favorite:false};
 const snapshot={batch:'variants',mode:'prompt',ratio:'auto',count:1,prompt:'synthetic',variables:{},preserve:[]};
 const oldCreation={id:'old-work',assetId:'other-asset',jobId:'old-job',createdAt:1,snapshot,prompt:'synthetic',...(omit?{}:{actualReferenceIds:[]})};
 try{
  await db.saveAsset(asset);
  await db.put('creations',oldCreation);
  let error;
  try{await db.write(await prepareAssetPurge(db,asset.id,{prefs:DEFAULT_PREFS}));}
  catch(caught){error=caught.message;}
  const exists=!!(await db.get('assets',asset.id));
  const bytes=await (await db.get('images',asset.id))?.blob.text();
  assert.deepEqual(await db.get('creations',oldCreation.id),oldCreation);
  return {omitted:omit,exists,bytes:bytes??null,error:error??null};
 }finally{db.close();}
}
const old = await oldCreationProbe(true), empty = await oldCreationProbe(false);
assert.ok(old.exists && old.bytes === 'synthetic' && old.error);
assert.deepEqual(empty,{omitted:false,exists:false,bytes:null,error:null});
console.log(JSON.stringify({p03PurePreview:{vectors:seen.size,onlyOverallRows:only.rows.length,duplicateUnknownIssues:dup.issues.length,explicitOverrideChecked:true,adapterExecution:false},p11LegacyPurge:{old,empty,realm:'isolated fake IndexedDB, actual Store and prepareAssetPurge'}},null,2));