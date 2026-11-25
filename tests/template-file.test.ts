import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {hasLocalAdoption,listColors,saveColor} from '../src/background/color-studio';
import {Store} from '../src/background/store';
import {designJSON,makeAsset} from '../src/shared/color/assets';
import {palette,swatch} from '../src/shared/color/color';
import {DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {neutralRecipe} from '../src/shared/color/grading';
import {blank} from '../src/shared/configurator';
import {builtinLibraries} from '../src/shared/parameter-catalog';
import {maxPhotographyBytes} from '../src/shared/photography-registry';
import type {Template} from '../src/shared/types';
import type {ModuleSelection} from '../src/shared/photography-registry';
import {exportTemplateFile,readTemplateFile,readoptHistoricalPalette} from '../src/ui/template-file';

function fixture(){
 const library=builtinLibraries.photographic_color;
 const p=palette([{...swatch('#774466'),role:'主色',weight:4},{...swatch('#224466'),role:'辅色',weight:1}],'历史色板');
 const adoptedPalette={assetId:'archived-asset',revision:1,palette:p};
 const row={id:library.library_id,libraryVersion:library.version,preset:'',text:'冻结模块  保留空格',choice:{...blank(),adoptedPalette}};
 const template:Template={...DEFAULT_TEMPLATES[0],kind:'generation',instruction:'冻结的手写文字\n  以及模块。',photography:{schema:1,modules:[row]}};
 return {template,adoptedPalette};
}

test('single-file round trip preserves missing and stale palettes as read-only until explicitly adopted',async()=>{
 const db=new Store(crypto.randomUUID());
 const originalChrome=globalThis.chrome;
 const calls:string[]=[];
 Object.assign(globalThis,{chrome:{runtime:{id:'test',sendMessage:async(m:any)=>{
  calls.push(m.op);
  if(m.op==='parameters.list')return {ok:true,data:[]};
  if(m.op==='studio.colors.matchesAdoption')return {ok:true,data:await hasLocalAdoption(db,m.adoptedPalette)};
  if(m.op==='studio.colors.save')return {ok:true,data:await saveColor(db,m.asset)};
  throw Error('意外的写入或操作：'+m.op);
 }}}});
 try{
  const {template,adoptedPalette}=fixture(),file=exportTemplateFile(template);
  const read=()=>readTemplateFile(file);
  const absent=await read();
  assert.deepEqual(absent.missing,['photographic_color']);
  assert.equal(absent.template.instruction,template.instruction);
  assert.deepEqual(absent.template.photography,JSON.parse(JSON.stringify(template.photography)));
  assert.equal(absent.template.id,'');assert.equal(absent.template.isDefault,false);
  assert.deepEqual(await listColors(db),[]);assert.deepEqual(await db.all('templates'),[]);
  const local=await saveColor(db,{...makeAsset('本机 v1',{kind:'palette',palette:adoptedPalette.palette}),id:adoptedPalette.assetId});
  assert.deepEqual((await read()).missing,[]);
  const updated=await saveColor(db,{...local,data:{kind:'palette',palette:palette([swatch('#010203')])}});
  const stale=await read();assert.deepEqual(stale.missing,['photographic_color']);
  assert.deepEqual(stale.template,absent.template);assert.ok(calls.every(op=>op!=='studio.colors.save'));
  const next=await readoptHistoricalPalette(stale.template,stale.missing[0]);
  const recovered=next.photography!.modules[0].choice.adoptedPalette!;
  assert.notEqual(recovered.assetId,updated.id);assert.equal(recovered.revision,1);
  assert.equal(next.instruction,template.instruction);assert.deepEqual(designJSON(recovered.palette),designJSON(adoptedPalette.palette));
  assert.deepEqual((await readTemplateFile(exportTemplateFile(next))).missing,[]);
  assert.deepEqual((await listColors(db)).find(a=>a.id===updated.id),updated);
  assert.deepEqual((await read()).missing,['photographic_color']);assert.deepEqual(await db.all('templates'),[]);
  const text={...template,photography:undefined};assert.deepEqual((await readTemplateFile(exportTemplateFile(text))).missing,[]);
 }finally{Object.assign(globalThis,{chrome:originalChrome});await db.close();}
});

test('read-only fallback never bypasses size, file format, module selection or palette content validation',async()=>{
 const originalChrome=globalThis.chrome;
 const calls:string[]=[];
 Object.assign(globalThis,{chrome:{runtime:{id:'test',sendMessage:async(m:any)=>{calls.push(m.op);return {ok:true,data:[]};}}}});
 try{
  await assert.rejects(readTemplateFile(new Blob([' '.repeat(4*1024*1024+1)])),/超出|超过/);
  for(const raw of ['{}','{','{"format":"portrait-studio-template","schema":2}','{"__proto__":{"x":1}}']){
   await assert.rejects(readTemplateFile(new Blob([raw])));
  }
  for(const damage of ['selection','asset','hex','embedded','shape']){
   const {template,adoptedPalette}=fixture(),row=template.photography!.modules[0];
   if(damage==='selection')row.choice.selections.unknown=['unknown'];
   if(damage==='asset')adoptedPalette.revision=0;
   if(damage==='hex')adoptedPalette.palette.colors[0].hex='#wrong';
   if(damage==='embedded')adoptedPalette.palette.name='data:image/png;base64,eA==';
   if(damage==='shape')Object.assign(template,{category:{}});
   await assert.rejects(readTemplateFile(exportTemplateFile(template)));
  }
  assert.ok(calls.every(op=>op==='parameters.list'));
 }finally{Object.assign(globalThis,{chrome:originalChrome});}
});

test('valid 33-cube photography plans round trip with bounded JSON and can still read previous indented exports',async()=>{
 const originalChrome=globalThis.chrome;
 Object.assign(globalThis,{chrome:{runtime:{id:'test',sendMessage:async()=>({ok:true,data:[]})}}});
 try{
  const size=33,values=[];
  for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++)values.push(r/32,g/32,b/32);
  const quality=builtinLibraries.image_quality;
  const row:ModuleSelection={id:quality.library_id,libraryVersion:quality.version,preset:'',text:'轻微暖色温',choice:{...blank(),
   gradingRecipe:{...neutralRecipe(),temperature:0.2,lut:{name:'identity 33',size,min:[0,0,0] as [number,number,number],max:[1,1,1] as [number,number,number],values}}}};
  const template:Template={...fixture().template,photography:{schema:1,modules:[row]}};
  const payload=()=>JSON.stringify({format:'portrait-studio-template',schema:1,template},null,2);
  const compact=exportTemplateFile(template);
  assert.ok(compact.size<maxPhotographyBytes);
  for(const blob of [compact,new Blob([payload()])]){
   const restored=await readTemplateFile(blob);
   assert.deepEqual(restored.template.photography,template.photography);
  }
  const bytes=()=>new TextEncoder().encode(JSON.stringify(template.photography!.modules)).length;
  const fill=maxPhotographyBytes-bytes();
  row.choice.supplement='x'.repeat(fill-16);
  template.instruction='窗边静物。'.repeat(6000);
  assert.ok(bytes()<=maxPhotographyBytes&&bytes()>maxPhotographyBytes-30);
  assert.ok(exportTemplateFile(template).size>maxPhotographyBytes);
  assert.deepEqual((await readTemplateFile(exportTemplateFile(template))).template.photography,template.photography);
  row.choice.supplement+='x'.repeat(32);
  await assert.rejects(readTemplateFile(exportTemplateFile(template)),/组合数据超过/);
 }finally{Object.assign(globalThis,{chrome:originalChrome});}
});
