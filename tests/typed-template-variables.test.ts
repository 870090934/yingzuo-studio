import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {makeSnapshot,renderTemplate,reversePrompt,validateTemplate} from '../src/shared/domain';
import {registeredPreparation} from '../src/shared/registered-preparation';
import type {Template,TemplateVariable} from '../src/shared/types';

const definitions:TemplateVariable[]=[
 {key:'caption',type:'text',maxLength:8,defaultValue:'原值',required:true},
 {key:'count',type:'integer',minimum:0,maximum:8,defaultValue:'3',required:true},
 {key:'gain',type:'number',minimum:-1,maximum:2,defaultValue:'1',required:true},
 {key:'enabled',type:'boolean',defaultValue:'true',required:true},
 {key:'style',type:'enum',values:['暖','冷'],defaultValue:'暖',required:true},
];
const template:Template={...DEFAULT_TEMPLATES[0],id:'typed-reverse',kind:'reverse',version:7,variables:definitions,
 instruction:'{{caption}} {{count}} {{gain}} {{enabled}} {{style}}'};
const values={caption:'合成',count:0,gain:-0.5,enabled:false,style:'冷'};
test('P12 all five variable types are validated, frozen as real values, and rendered by the original reverse adapter',()=>{
 validateTemplate(template);
 const snapshot=makeSnapshot({kind:'reverse',sourceId:'s',reverseTemplateId:template.id,variables:values},[],[template],DEFAULT_PREFS,[]);
 assert.deepEqual(snapshot.typedVariables?.map(v=>v.value),['合成',0,-0.5,false,'冷']);
 assert.match(reversePrompt(snapshot),/合成 0 -0.5 false 冷/);
 const plan={preparations:[{kind:'reverse' as const,snapshot}],outputs:['reverse' as const]};
 const definition=registeredPreparation(plan,true);
 assert.deepEqual(definition.variables.map(v=>v.type),definitions.map(v=>v.type));
 assert.deepEqual(definition.flow.steps[0].inputs.filter(p=>p.from==='variable').map(p=>p.variableKey),Object.keys(values));
 assert.deepEqual(registeredPreparation(plan,definition),definition);
 assert.throws(()=>registeredPreparation(plan,{...definition,variables:[]}));
});
test('typed invalid values and unregistered asset ports are rejected before creating a job; legacy text keeps its spelling',()=>{
 for(const patch of [{count:0.5},{count:9},{gain:'NaN'},{gain:' '},{enabled:'0'},{style:'红'},{caption:'123456789'}]){
  assert.throws(()=>renderTemplate(template,{...values,...patch}),/变量/);
 }
 assert.throws(()=>validateTemplate({...template,variables:[{...definitions[0],type:'asset' as never}]}),/变量/);
 assert.equal(renderTemplate({...template,instruction:'{{旧值}}',variables:[{key:'旧值',required:true,defaultValue:' 007 '}]},{}),' 007 ');
 assert.equal(renderTemplate(template,{}),'原值 3 1 true 暖');
});
