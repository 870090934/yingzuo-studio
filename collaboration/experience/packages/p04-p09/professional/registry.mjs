// Pure snapshot of registered built-in definitions. No Store(), host message or browser profile.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {workspaceParameterLibraries,builtinLibraries} from '../../../../../src/shared/parameter-catalog.ts';
import {owners,readOwners,catalog,visibleLooks} from '../../../../../src/background/look-owners.ts';
import {artVariables,artPresets,artPresetOptions,ART_STYLE_VERSION} from '../../../../../src/shared/art-style/catalog.ts';

const dir=new URL('./',import.meta.url);
const root=fileURLToPath(new URL('../../../../../',dir));
const product='93dc2ba3f39c624a601c460f892b40f306f2c070';
const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD:src'),git('rev-parse',product+':src'));
const read=async path=>JSON.parse(await readFile(new URL(path,dir),'utf8'));
const proof=await read('../../../../verification/unified-p06-p11-p03/professional/evidence/fields.json');
const hints=await read('objects.json');
const lookLibs=await readOwners(async()=>undefined); // Empty synthetic settings; no initialization write.
const g2={lighting:['CR','LH'],camera_variation:['aspect_ratio','focal_length']};
const libraries=Object.values(workspaceParameterLibraries).map(lib=>{
  const id=lib.library_id;
  const spec=hints[id];
  assert.ok(spec,id);
  const fields=lib.variables.map(v=>{
    const candidates=proof.inventory.filter(r=>r.owner===id&&r.field===v.id);
    return {id:v.id,name:v.name,scope:v.scope??'global',selection:v.selection_type,required:v.required,
      custom:v.allow_custom,parent:v.parent_variable??null,when:v.active_options??[],numeric:v.number??null,textOnly:!!v.text_only,
      optionIds:v.options.map(o=>o.id),g2:(g2[id]??[]).includes(v.id),p03Categories:candidates.map(r=>r.category)};
  });
  return {id,name:lib.name,version:lib.version,builtin:Object.hasOwn(builtinLibraries,id),lookOwner:owners.includes(id),
    ...spec,settingsKey:'parameter-library:'+id,ownerRevision:'SavedParameters.version',repeat:lib.repeat??null,
    presets:lib.presets.map(p=>p.id),fields};
});
const art={id:'art_style',version:ART_STYLE_VERSION,variables:artVariables,entries:artPresets.map(p=>({
  id:p.id,name:p.name,modes:p.modes,defaultChoices:p.picks,borrow:p.borrow??[],
  options:Object.fromEntries(Object.keys(p.picks).map(field=>[field,Object.keys(artPresetOptions(p,field))]))}))};
const all=catalog(lookLibs);
const look={id:'portrait-look',referenceOwners:owners.map(id=>lookLibs[id].ref),
  entries:all.map(({summary,modules,archived})=>({id:summary.id,revision:summary.revision,archived:!!archived,
    title:summary.title,kind:summary.catalogKind??null,availability:summary.availability??null,
    modules:Object.fromEntries(Object.entries(modules).map(([id,choice])=>[id,choice.selections])),
    displayOnlyImages:(summary.illustrations??[]).map(x=>x.src),referenceAssetIds:summary.referenceAssetIds}))};
assert.equal(visibleLooks(all).length,49);
assert.equal(libraries.length,12);
assert.equal(libraries.filter(lib=>lib.builtin).length,8);
assert.equal(libraries.filter(lib=>lib.lookOwner).length,6);
assert.equal(libraries.flatMap(lib=>lib.fields).filter(f=>f.g2).length,4);
assert.equal(libraries.flatMap(lib=>lib.fields).filter(f=>f.p03Categories.length).length,23);
const snapshot={product,libraries,art,look};
// One business object per entry; option arrays stay on the same line as their field.
const compact=(key,val)=>val;
const output=JSON.stringify(snapshot,compact,2).replace(/\[\n\s+("[^"\n]*"(?:,\n\s+"[^"\n]*")*)\n\s*\]/g,(_,s)=>'['+s.replace(/,\n\s+/g,', ')+']')+'\n';
const path=new URL('registered.json',dir);
if(process.argv.includes('--write'))await writeFile(path,output);
else assert.equal((await readFile(path,'utf8')).replaceAll('\r\n','\n'),output,'固定登记与当前受测源码不符');
console.log(JSON.stringify({libraries:libraries.length,leaves:libraries.reduce((n,x)=>n+x.fields.length,0),artPresets:art.entries.length,
  artVocabulary:Object.keys(artVariables).length,visibleLooks:visibleLooks(all).length,archivedLooks:all.length-visibleLooks(all).length}));
