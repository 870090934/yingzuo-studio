import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCreativeColor,designDescription} from '../src/shared/color/creation';
import {palette,swatch} from '../src/shared/color/color';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {neutralRecipe} from '../src/shared/color/grading';
import type {GenerationInputs} from '../src/shared/types';
const colors=palette([swatch('#ABCDEF')],'测试');
const block={id:'design_palette',text:designDescription(colors,'混合'),name:'设计',designPalette:colors};
const inputs:GenerationInputs={identity:false,source:false,white:false,decompose:false,recipe:false};
test('R02 applies a frozen color block once and never selects source images or identity',()=>{
 const source={prompt:'雪山',sourceId:'unselected'};const a=applyCreativeColor(source,inputs,block,false);const b=applyCreativeColor(a,a.inputs!,block,false);
 assert.equal(b.inputs?.parameters?.length,1);assert.equal(b.inputs?.identity,false);assert.equal(b.inputs?.source,false);assert.deepEqual(source,{prompt:'雪山',sourceId:'unselected'});
 const appended=applyCreativeColor(b,b.inputs!,block,true);
 assert.equal(appended.inputs?.parameters,undefined);assert.equal(appended.prompt,'雪山\n\n'+block.text);
 assert.throws(()=>applyCreativeColor(appended,appended.inputs!,block,false));assert.equal(applyCreativeColor(appended,appended.inputs!,block,true).prompt,appended.prompt);
});
test('R02 grading style coexists with a previously frozen quality block',()=>{
 const list=parameterBlocks([{id:'image_quality',name:'画质',text:'保留画幅'},{id:'color_grading',name:'调色',text:'暖调',gradingRecipe:neutralRecipe()}]);assert.equal(list?.length,2);
});

import {grade,protectionMask,gradingDescription} from '../src/shared/color/grading';
import {colorInheritance} from '../src/shared/color/inheritance';
import {generationPrompt} from '../src/shared/domain';
import type {Snapshot} from '../src/shared/types';
test('full gray ramp stays neutral across all HSL bands, old recipes reproduce the original red shift',()=>{
 const ramp=new Uint8ClampedArray(Array.from({length:256},(_,i)=>[i,i,i,255]).flat());
 const r=neutralRecipe();r.hsl[0]=[130,100,80];assert.deepEqual(grade(ramp,256,1,r),ramp);
 r.algorithmVersion='srgb-display-1';assert.notDeepEqual(grade(ramp,256,1,r),ramp);
 const before=new Uint8ClampedArray([80,80,80,255]);r.hsl[0]=[0,0,0];r.temperature=1;
 assert.deepEqual(Array.from(grade(before,1,1,r)),[111,80,49,255]);
});
test('linear white balance and color-only wheels preserve endpoints and luminance within sRGB rounding tolerance',()=>{
 const r=neutralRecipe();r.temperature=1;r.tint=-.7;r.wheels.global={hue:236,strength:1,lightness:0};
 const v=new Uint8ClampedArray([0,0,0,255,255,255,255,255,128,128,128,255,250,55,12,255]),result=grade(v,4,1,r);
 assert.deepEqual(v.slice(0,8),result.slice(0,8));assert.notDeepEqual(v,result);
 const Y=(arr:Uint8ClampedArray,i:number)=>[.2126,.7152,.0722].reduce((a,c,k)=>{const x=arr[i+k]/255;return a+c*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);},0);
 for(const i of [8,12])assert(Math.abs(Y(v,i)-Y(result,i))<.005);
 r.disabled=['base','wheels'];assert.deepEqual(grade(v,4,1,r),v);
});
test('rectangle intersect color range uses the same feathered mask as pixel protection',()=>{
 const r=neutralRecipe();r.temperature=1;r.protect={...r.protect,hue:0,width:12,sMin:.1,sMax:1,feather:.01,amount:1,maskMode:'intersection',rect:{x:0,y:0,w:1,h:1},spatialFeather:1};
 const v=new Uint8ClampedArray([180,60,60,255,180,60,60,255,60,80,180,255]);
 const mask=protectionMask(v,3,1,r),adjusted=grade(v,3,1,r);assert(mask[0]>0&&mask[0]<255);assert.equal(mask[4],255);assert.equal(mask[8],0);assert.deepEqual(adjusted.slice(4,8),v.slice(4,8));
 assert(gradingDescription(r,'自然语言').includes('框内'));assert(gradingDescription(r,'技术').includes('%'));
});
test('creation inherits only explicit color roles and sends a frozen block exactly once',()=>{
 const current=applyCreativeColor({prompt:'人像'},inputs,block,false);const snap={mode:'prompt',operation:'create',ratio:'3:4',count:1,batch:'variants',prompt:'人像',preserve:[],variables:{},inputs:current.inputs} as Snapshot;
 assert.deepEqual(colorInheritance(snap).map(s=>s.name),['整体配色']);
 assert.equal(generationPrompt(snap).split(block.text).length,2);
 const history=structuredClone(snap);const same=JSON.stringify(history);colorInheritance(snap);assert.equal(JSON.stringify(snap),same);
});

import {builtinLibraries} from '../src/shared/parameter-catalog';
import {initialConfig,fromPreset,validateChoice} from '../src/shared/configurator';
import {applyColors,colorTargets} from '../src/shared/color/mapping';
test('quality: hue only leaves strength alone, chroma mapping respects its separate strength lock',()=>{
 const q=builtinLibraries.image_quality,c=initialConfig(q).choice,p=palette([swatch('#408080')]);
 const options={shadow:p.colors[0].id},field='grading_shadow_strength';
 assert.equal(applyColors(q,c,[],p,options).custom_values[field],c.custom_values[field]);
 assert.equal(applyColors(q,c,[],p,options,true).custom_values[field],'50');
 assert.equal(applyColors(q,c,[field],p,options,true).custom_values[field],c.custom_values[field]);
 assert.deepEqual(applyColors(q,c,['grading'],p,options,true),c);
});
test('skin mapping only edits a live material layer, keeping base skin, neighboring layers and locks',()=>{
 const skin=builtinLibraries.skin_surface,choice=skin.presets.map(p=>fromPreset(p)).find(c=>colorTargets(skin,c).some(t=>!t.locked))!;
 assert(choice);const [target]=colorTargets(skin,choice).filter(t=>!t.locked),p=palette([swatch('#773366')]),pick={[target.target_id]:p.colors[0].id};
 const next=applyColors(skin,choice,[],p,pick);validateChoice(skin,next);
 assert.deepEqual(next.selections,choice.selections);assert.deepEqual(next.custom_values,choice.custom_values);assert.equal(next.layers![target.index!].custom_values.material_color,'#773366');
 assert.deepEqual(applyColors(skin,choice,['material_color'],p,pick),choice);
});

import {makeSnapshot,seriesPrompt,snapshotReferences} from '../src/shared/domain';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {CharacterCard,Creation,CreateRequest} from '../src/shared/types';
test('color through seven photography request paths without invoking a provider',()=>{
 const card:CharacterCard={id:'subject',name:'测试卡',tags:[],description:'独立身份',sourceIds:['portrait'],mainSourceId:'portrait',versions:[],referenceAssetIds:['portrait'],createdAt:1,updatedAt:1};
 const make=(req:CreateRequest,parents:Creation[]=[])=>makeSnapshot(req,[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,parents);
 const checked={...inputs,parameters:[block],recipe:true},base:CreateRequest={kind:'generate',prompt:'摄影样片',mode:'prompt',inputs:checked};
 const plain=make(base);assert.equal(generationPrompt(plain).split(block.text).length,2);assert.deepEqual(snapshotReferences(plain),[]);
 const image=make({...base,sourceId:'sample',mode:'reference',inputs:{...checked,source:true}});assert.deepEqual(snapshotReferences(image),['sample']);assert(generationPrompt(image).includes(block.text));
 const person=make({...base,kind:'quick',sourceId:'sample',characterId:card.id,inputs:{...checked,identity:true}});
 assert(generationPrompt(person,'本轮反推文字').includes(block.text));assert(snapshotReferences(person).includes('portrait'));
 const series=make({...base,batch:'series',count:2});for(const i of [0,1])assert.equal(generationPrompt(series,seriesPrompt(series.prompt,i,2),i).split(block.text).length,2);
 const parent={id:'past',assetId:'past-image',prompt:'旧作品',snapshot:plain} as Creation,frozen=JSON.stringify(parent);
 const inherit=colorInheritance(plain)[0].text;
 const continuation=make({kind:'generate',parentCreationId:parent.id,operation:'create',mode:'reference',referenceChoice:'current',prompt:inherit},[parent]);assert(generationPrompt(continuation).includes(inherit));
 const edit=make({kind:'generate',parentCreationId:parent.id,operation:'edit',modifications:inherit},[parent]);assert(generationPrompt(edit).includes(inherit));assert.deepEqual(snapshotReferences(edit),['past-image']);
 const rerun={...structuredClone(plain),parentCreationId:parent.id,count:1};assert(generationPrompt(rerun).includes(block.text));assert.equal(JSON.stringify(parent),frozen);
});
