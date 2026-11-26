import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,initialConfig} from '../src/shared/configurator';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {digest} from '../src/background/look-owners';
import {parseExtensionPackage,reviewExtensionChoice,verifyExtensionContext} from '../src/shared/content-extension-review';

const camera=workspaceParameterLibraries.camera_variation;
const makeup=workspaceParameterLibraries.makeup_styling;
const pose=workspaceParameterLibraries.pose_expression;
async function packageFor(lib:typeof camera,choices:unknown[]){
 const definition={ownerId:lib.library_id,definitionVersion:lib.version,definitionDigest:await digest(lib)};
 const entry={kind:'owner-preset',entryId:'fixture-entry',title:'固定合成预设',definition,choices};
 return {schemaVersion:'yz-x-content-proposal-1',packageId:'user.fixture-test',packageVersion:'1.0.0',title:'测试包',origin:{sourceKind:'user',issuerId:'test'},
  compatibility:{minimumAppVersion:'0.1.67',definitions:[definition]},dependencies:[],entries:[entry],exportScope:'text-and-references'};
}
const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value));
const read=(value:unknown)=>parseExtensionPackage(bytes(value),'0.1.67');
const option=(variableId:string,id:string)=>({kind:'options',variableId,optionIds:[id]});
test('A1 rejects duplicate JSON spelling, same entry ID, unrecognized fields, malformed UTF-8 and incompatible app versions',async()=>{
 const pack=await packageFor(camera,[option('focal_length','F13')]);
 assert.equal(read(pack).entries.length,1);
 const duplicate='{"schemaVersion":"old",'+JSON.stringify(pack).slice(1);
 assert.throws(()=>parseExtensionPackage(new TextEncoder().encode(duplicate),'0.1.67'),/重复键/);
 const escaped='{"\\u0074itle":"old",'+JSON.stringify(pack).slice(1);
 assert.throws(()=>parseExtensionPackage(new TextEncoder().encode(escaped),'0.1.67'),/重复键/);
 assert.throws(()=>read({...pack,entries:[...pack.entries,{...pack.entries[0],title:'同编号'}]}),/条目标识重复/);
 assert.throws(()=>read({...pack,entries:[{...pack.entries[0],execute:'本例为惰性测试文本'}]}),/字段/);
 assert.throws(()=>parseExtensionPackage(new Uint8Array([0xff]),'0.1.67'),/UTF-8/);
 assert.throws(()=>parseExtensionPackage(bytes(pack),'0.1.66'),/最低应用版本/);
});
test('A1 preserves locked camera fields, reads exact definitions, retains unselected data and rejects queued version changes',async()=>{
 const pack=read(await packageFor(camera,[option('focal_length','F13'),option('shot_size','S11'),option('height','H07')]));
 const config={...initialConfig(camera),choice:{...blank(),selections:{focal_length:['F10'],direction:['A01']}},lockedVariables:['focal_length']};
 const initial={owner:camera.library_id,version:9,library:camera,config};
 const review=await reviewExtensionChoice(pack,pack.entries[0].entryId,initial);
 assert.deepEqual(review.next.choice.selections,{focal_length:['F10'],direction:['A01'],shot_size:['S11'],height:['H07']});
 assert.equal(review.rows.find(row=>row.id==='focal_length')?.status,'locked');
 assert.match(review.full,/头部与肩部入镜/);assert.match(review.short,/头肩近景/);
 assert.equal(Object.hasOwn(config.choice.selections,'shot_size'),false);
 assert.throws(()=>verifyExtensionContext(review,{...initial,version:10}),/重新预检/);
 assert.throws(()=>verifyExtensionContext(review,{...initial,config:{...config,lockedVariables:[]}}),/重新预检/);
 verifyExtensionContext(review,initial);
});
test('A1 makeup branch scope does not replace hair; full load respects the independent hair color lock',async()=>{
 const pack=read(await packageFor(makeup,[option('eyeliner','MU_LINER_SOFT'),option('hair_part','HA_PART_DEEP'),option('hair_color','HA_COLOR_WINE')]));
 const config={...initialConfig(makeup),choice:{...blank(),selections:{hair_part:['HA_PART_CENTER'],hair_color:['HA_COLOR_DARK']}},lockedVariables:['hair_color']};
 const base={owner:makeup.library_id,version:2,library:makeup,config};
 const narrow=await reviewExtensionChoice(pack,pack.entries[0].entryId,{...base,makeupScope:'makeup'});
 assert.deepEqual(narrow.next.choice.selections,{hair_part:['HA_PART_CENTER'],hair_color:['HA_COLOR_DARK'],eyeliner:['MU_LINER_SOFT']});
 const full=await reviewExtensionChoice(pack,pack.entries[0].entryId,{...base,makeupScope:'all'});
 assert.deepEqual(full.next.choice.selections.hair_part,['HA_PART_DEEP']);
 assert.deepEqual(full.next.choice.selections.hair_color,['HA_COLOR_DARK']);
});
test('A1 never treats unknown owners, absent dependencies or current pose support as newly registered permissions',async()=>{
 const raw=await packageFor(pose,[option('base','PE_BASE_SIT'),option('weight','PE_WEIGHT_SEAT'),option('pose_source','PE_SOURCE_RECIPE'),
  {kind:'custom-text',variableId:'support_target',value:'本次合成矮凳坐面'}]);
 const packet=read(raw),config={...initialConfig(pose),choice:blank()};
 const context={inputs:{source:false,identity:false,recipe:true,decompose:false,white:false},hasRecipe:true};
 const base={owner:pose.library_id,version:4,library:pose,config,poseContext:context};
 await assert.rejects(reviewExtensionChoice(packet,packet.entries[0].entryId,{...base,poseContext:{...context,hasRecipe:false}}),/画面配方/);
 await assert.rejects(reviewExtensionChoice(packet,packet.entries[0].entryId,{...base,hasBoundSupport:true}),/支撑对象/);
 const ready=await reviewExtensionChoice(packet,packet.entries[0].entryId,base);
 assert.match(ready.full,/凳坐面/);
 const dependent=read({...raw,dependencies:[{packageId:'user.missing-fixture',packageVersion:'1.0.0',packageDigest:'a'.repeat(64)}]});
 await assert.rejects(reviewExtensionChoice(dependent,dependent.entries[0].entryId,base),/依赖/);
});
