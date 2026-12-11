import assert from 'node:assert/strict';
import {test} from 'node:test';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {professionalReferencePacks,referenceForPreset} from '../src/ui/professional-reference-images';

test('professional figure packs match their registered preset IDs, labels, groups and library versions',()=>{
 const counts=new Map([['lighting',36],['camera_variation',18],['image_quality',42],['photographic_color',48]]);
 assert.deepEqual(professionalReferencePacks.map(pack=>pack.owner),[...counts.keys()]);
 for(const pack of professionalReferencePacks){
  const definition=workspaceParameterLibraries[pack.owner];
  const identity={owner:pack.owner,libraryVersion:definition.version};
  assert.equal(pack.byPreset.size,counts.get(pack.owner));
  assert.equal(definition.presets.length,pack.byPreset.size);
  for(const preset of definition.presets){
   const image=referenceForPreset(identity,preset);
   assert.equal(image?.presetId,preset.id);
   assert.ok(image?.category);
   if(preset.category!==undefined)assert.equal(image.category,preset.category);
  }
  const [preset]=definition.presets;
  assert.equal(referenceForPreset({...identity,libraryVersion:'different'},preset),undefined);
  assert.equal(referenceForPreset(identity,{...preset,custom:true}),undefined);
 }
});
