import {blank,validateChoice,type Choice,type Fields} from '../src/shared/configurator';
import assert from 'node:assert/strict';
import test from 'node:test';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {listProfessionalDirectory,listArtSchemeDefinitions,describeProfessionalField} from '../src/shared/professional-directory';

test('P09 directory reads registered definitions and keeps specialized editors separate',()=>{
  const rows=listProfessionalDirectory();
  assert.deepEqual(rows.filter(r=>!r.library).map(r=>r.id),['art_style','portrait-look']);
  const libraries=rows.flatMap(r=>r.library?[r.library]:[]);
  assert.deepEqual(libraries.map(lib=>lib.library_id).sort(),Object.keys(workspaceParameterLibraries).sort());
  const leaves=libraries.flatMap(lib=>lib.variables.map(v=>{
    const leaf=describeProfessionalField(lib,v.id)!;
    assert.equal(leaf.owner,lib.library_id);
    assert.equal(leaf.libraryVersion,lib.version);
    assert.deepEqual(leaf.optionIds,v.options.map(o=>o.id));
    assert.equal(leaf.layerAnchor,v.scope===lib.repeat?.scope&&lib.repeat?lib.repeat.anchor:undefined);
    return leaf;
  }));
  assert.equal(leaves.length,315);
});

test('P09 exact numeric range, registered discrete steps and specialized source retain their own identity',()=>{
  const {lighting,camera_variation:camera}=workspaceParameterLibraries;
  const distance=describeProfessionalField(lighting,'LD')!;
  assert.deepEqual(distance.number,{min:.01,max:1000,unit:' m',step:.01});
  assert.deepEqual([distance.scope,distance.layerAnchor,distance.control],['light','LS','numeric']);
  assert.equal(describeProfessionalField(camera,'aspect_ratio')!.number,undefined);
  assert.equal(describeProfessionalField(camera,'LH'),undefined);
  const custom={...lighting,library_id:'studio_custom',source_library_id:'lighting',version:'2.1'};
  assert.equal(describeProfessionalField(custom,'LH')!.owner,'studio_custom');
  assert.equal(describeProfessionalField(custom,'LH')!.libraryVersion,'2.1');
});

test('P09 ArtStyle strength and borrowable options belong to the specified native scheme',()=>{
  const schemes=listArtSchemeDefinitions();
  assert.equal(schemes.length,12);
  const graphite=schemes.find(s=>s.presetId==='graphite')!;
  assert.deepEqual(graphite.borrowable,['V23','V26']);
  assert.deepEqual(graphite.fields.find(f=>f.fieldId==='V34')!.options.map(o=>o.id),['low','medium','high']);
  assert.equal(graphite.fields.some(f=>f.fieldId==='V28'),false);
  const dots=schemes.find(s=>s.presetId==='screenprint')!.fields.find(f=>f.fieldId==='V25')!;
  assert.deepEqual(dots.options.map(o=>o.id),['dots','fineDots','broadDots']);
});

test('P04/P09 每一项离散值均回到原库的实际校验器，灯层与肤质层字段留在各自实例',()=>{
  let leaves=0,options=0;
  for(const lib of Object.values(workspaceParameterLibraries)){
    for(const v of lib.variables){
      if(!v.options.length)continue;
      leaves++;
      const descriptor=describeProfessionalField(lib,v.id)!;
      const choice:Choice=blank();
      let target:Fields=choice;
      if(descriptor.layerAnchor){
        const layer={...blank(),enabled:true,instanceId:'fixture-layer'};
        choice.layers=[layer];target=layer;
        const misplaced={...blank(),selections:{[v.id]:[v.options[0].id]}};
        assert.throws(()=>validateChoice(lib,misplaced),/无效/);
      }
      for(const id of descriptor.optionIds){
        target.selections[v.id]=[id];
        validateChoice(lib,choice);
        options++;
      }
      target.selections[v.id]=['unregistered-fixture-option'];
      assert.throws(()=>validateChoice(lib,choice),/无效/);
    }
  }
  assert.deepEqual([leaves,options],[276,1868]);
});
