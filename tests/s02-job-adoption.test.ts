import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {saveColor} from '../src/background/color-studio';
import {Store} from '../src/background/store';
import {makeAsset} from '../src/shared/color/assets';
import {palette,swatch} from '../src/shared/color/color';
import {blank} from '../src/shared/configurator';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {AdoptedPalette} from '../src/shared/color/photographic';
import type {CreateRequest,Job,Template} from '../src/shared/types';

test('new workbench and preparation jobs validate only the effective color adoption; frozen retry is unchanged',async()=>{
 const db=new Store(crypto.randomUUID());
 let calls=0;
 const fail=async()=>{calls++;throw Error('No provider calls are allowed in this test');};
 const bridge:JobBridge={upload:fail,download:fail,submit:fail,cancel:fail,query:fail};
 const jobs=new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS));
 // Exercise actual submission/queue entry points without starting the provider pump.
 Object.defineProperty(jobs,'pump',{value:async()=>{}});
 const colors=palette([swatch('#FCA621')]);
 const a=await saveColor(db,makeAsset('Synthetic fixture',{kind:'palette',palette:colors}));
 const version1:AdoptedPalette={assetId:a.id,revision:a.revision,palette:colors};
 const request=(adoptedPalette?:AdoptedPalette):CreateRequest=>({
  kind:'generate',forceNew:true,count:1,mode:'prompt',prompt:'桌面上的玻璃杯',
  inputs:{identity:false,source:false,decompose:false,white:false,recipe:true,includePanelPrompt:true,parameters:[
   {id:'photographic_color',name:'摄影色彩',text:'琥珀暖色调',adoptedPalette}
  ]}
 });
 const prepReq={...request(version1),sourceId:'synthetic-source'};
 const queued=(await jobs.create(request(version1)))[0];
 const frozen=structuredClone(queued.snapshot);
 const plan=await jobs.freezePreparation(prepReq,['decompose'],true);
 assert.deepEqual(plan.generation?.inputs?.parameters?.[0].adoptedPalette,version1);
 const before=await db.all('jobs');
 const updatedColors=palette([swatch('#185A78')]);
 const b=await saveColor(db,{...a,data:{kind:'palette',palette:updatedColors}});
 const version2:AdoptedPalette={assetId:b.id,revision:b.revision,palette:updatedColors};
 await assert.rejects(jobs.create(request(version1)),/色库/);
 await assert.rejects(jobs.createCaptured(request(version1),frozen),/色库/);
 await assert.rejects(jobs.create(request({...version2,palette:colors})),/色库/);
 await assert.rejects(jobs.freezePreparation(prepReq,['decompose'],true),/色库/);
 await assert.rejects(jobs.prepare(prepReq,['decompose'],true,plan),/色库/);
 assert.deepEqual(await db.all('jobs'),before);
 const lib=builtinLibraries.photographic_color;
 const row={id:lib.library_id,libraryVersion:lib.version,preset:'',choice:{...blank(),adoptedPalette:version1},text:'旧色板'};
 const template:Template={...DEFAULT_TEMPLATES[0],id:'synthetic-template',name:'冻结老方案',kind:'generation',
  instruction:row.text,photography:{schema:1,modules:[row]}};
 await db.put('templates',template);
 const oldRecipe=request();oldRecipe.inputs!.parameters=undefined;oldRecipe.inputs!.generationRecipeId=template.id;
 await assert.rejects(jobs.create(oldRecipe),/色库/);
 for(const explicit of [version2,undefined]){
  const req=request(explicit);req.inputs!.generationRecipeId=template.id;
  const [job]=await jobs.create(req);
  assert.equal(job.snapshot.generationRecipe?.photographicColor,undefined);
  assert.deepEqual(job.snapshot.inputs?.parameters?.[0].adoptedPalette,explicit);
 }
 await db.deleteColorRevision(a.id,b.revision);
 await assert.rejects(jobs.create(request(version2)),/色库/);
 const failed:Job={...queued,status:'failed'};
 await db.put('jobs',failed);
 await jobs.retry(failed.id);
 const retried=await db.get('jobs',failed.id);
 assert.equal(retried?.status,'queued');
 assert.deepEqual(retried?.snapshot,frozen);
 assert.equal(calls,0);
});
