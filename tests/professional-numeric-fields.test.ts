import assert from 'node:assert/strict';
import test from 'node:test';
import {blank,preview,validateChoice,type Choice,type Fields,type Library,type Variable} from '../src/shared/configurator';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {describeProfessionalField} from '../src/shared/professional-directory';

function numericChoice(lib:Library,variable:Variable,value:number) {
  const choice:Choice=blank();
  let area:Fields=choice;
  if(lib.repeat&&variable.scope===lib.repeat.scope){
    const anchor=lib.variables.find(field=>field.id===lib.repeat!.anchor)!;
    const layer={...blank(),instanceId:'stable-test-layer',enabled:true};
    // A softbox is a finite-distance source; a solar source suppresses distance in the original compiler.
    layer.selections[anchor.id]=[lib.repeat.kind==='lighting'?'LS05':anchor.options[0].id];
    choice.layers=[layer];area=layer;
  }
  if(variable.parent_variable&&variable.active_options?.length)area.selections[variable.parent_variable]=[variable.active_options[0]];
  area.custom_values[variable.id]=String(value);
  return choice;
}

test('P09 all registered numeric overrides use their own bounds and actual compiler, across lighting, skin and image quality',()=>{
  const counts:Record<string,number>={};
  for(const lib of Object.values(workspaceParameterLibraries)){
    const numeric=lib.variables.filter(v=>describeProfessionalField(lib,v.id)?.control==='numeric');
    counts[lib.library_id]=numeric.length;
    for(const v of numeric){
      const {min,max,step}=v.number!;
      const first=numericChoice(lib,v,min),last=numericChoice(lib,v,max);
      validateChoice(lib,first);validateChoice(lib,last);
      for(const compact of [false,true]){
        const a=preview(lib,first,compact),b=preview(lib,last,compact);
        assert.ok(a.codes.some(code=>code.endsWith(v.name+'·自定义')),lib.library_id+'/'+v.id);
        assert.notEqual(a.text,b.text,lib.library_id+'/'+v.id);
      }
      assert.throws(()=>validateChoice(lib,numericChoice(lib,v,max+step)),/越界/);
    }
  }
  assert.equal(Object.keys(counts).length,12);
  assert.deepEqual(Object.fromEntries(Object.entries(counts).filter(([,n])=>n)),{lighting:9,skin_surface:1,image_quality:27});
});
