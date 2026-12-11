import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
import {readPreparationRoutes} from '../src/shared/function-bindings';
import {DEFAULT_TEMPLATES} from '../src/shared/defaults';

test('G1 方案目录与快捷配方保留具体版本，旧选择停止采用，关闭参与仍可恢复',async()=>{
  const window=new Window({settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
  const calls:unknown[]=[];
  Object.assign(window,{calls});
  try{
    const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import {createRoot} from 'react-dom/client';
      import {flushSync} from 'react-dom';
      import {ExperienceLibraries} from './src/ui/experience/ExperienceLibraries';
      import {QuickRecipeSelection} from './src/ui/experience/QuickRecipeSelection';
      const root=createRoot(document.body.appendChild(document.createElement('main')));
      const base={id:'lighting-plan',kind:'generation',name:'窗边柔光',version:3,description:'人物近景',category:'光影'};
      window.render=(version=3,deletedAt)=>{const plan={...base,version,deletedAt};
       flushSync(()=>root.render(<>
        <ExperienceLibraries templates={[plan]} onInspectTemplate={identity=>window.calls.push(['inspect',identity])}
          onOpen={()=>{}} onPortraitLook={()=>{}} onTemplates={()=>{}} onReturn={()=>{}}/>
        <QuickRecipeSelection recipes={[plan]} selectedId={plan.id} enabled canToggle disabled={false} onSelect={id=>window.calls.push(['select',id])}
          onToggle={enabled=>window.calls.push(['toggle',enabled])} onManage={()=>window.calls.push(['manage'])}/>
       </>));};
      window.click=text=>flushSync(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes(text))?.click());
      window.toggle=()=>flushSync(()=>document.querySelector('.generation-recipe-choice input').click());
      window.render();
    `},write:false,bundle:true,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
    window.eval(bundle.outputFiles[0].text);
    const harness=window as unknown as {click(text:string):void;toggle():void;render(version:number,deletedAt?:number):void};
    harness.click('已存方案');harness.click('窗边柔光');
    assert.deepEqual(calls,[]);
    harness.click('查看与核对方案');
    assert.equal(JSON.stringify(calls),JSON.stringify([['inspect',{id:'lighting-plan',kind:'generation',version:3}]]));
    harness.render(4);
    assert.match(window.document.body.textContent,/所选方案已更新/);
    assert.equal(window.document.querySelector('select[aria-label="本次生图配方"]')?.textContent?.includes('v4'),true);
    harness.click('查看与核对方案');assert.equal(calls.length,1);
    harness.render(4,6);
    assert.match(window.document.querySelector('select[aria-label="本次生图配方"]')?.textContent??'',/配方已移除/);
    harness.toggle();assert.equal(JSON.stringify(calls.at(-1)),JSON.stringify(['toggle',false]));
  }finally{await window.happyDOM.abort();await window.close();}
});

test('G1 阶段模型编辑使用宿主允许的分辨率，清除绑定保留其他阶段',async()=>{
  const window=new Window({settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
  const recipe={...DEFAULT_TEMPLATES[0],kind:'generation',preparationRoutes:{default:{model:'doubao-seedream-5.5',resolution:'2K',quality:'medium'}}};
  Object.assign(window,{recipe});
  try{
    const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import {createRoot} from 'react-dom/client';
      import {flushSync} from 'react-dom';
      import {GenerationRecipeFields} from './src/ui/experience/GenerationRecipeFields';
      const root=createRoot(document.body.appendChild(document.createElement('main')));
      const render=()=>root.render(<GenerationRecipeFields value={window.recipe} disabled={false}
        onChange={patch=>{window.recipe={...window.recipe,...patch};render();}}/>);
      window.choose=(label,value)=>flushSync(()=>{const target=document.querySelector('[aria-label="'+label+'"]');
        target.value=value;target.dispatchEvent(new Event('change',{bubbles:true}));});
      flushSync(render);
    `},write:false,bundle:true,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
    window.eval(bundle.outputFiles[0].text);
    const harness=window as unknown as {choose(label:string,value:string):void;recipe:{preparationRoutes:unknown}};
    harness.choose('白模模型','gpt-image-2');
    harness.choose('白模分辨率','4K');
    harness.choose('白模质量','high');
    assert.equal(readPreparationRoutes(harness.recipe.preparationRoutes).stages?.white?.resolution,'4K');
    assert.equal(readPreparationRoutes(harness.recipe.preparationRoutes).stages?.white?.quality,'high');
    harness.choose('配方默认模型','');
    assert.equal(readPreparationRoutes(harness.recipe.preparationRoutes).default,undefined);
    harness.choose('白模模型','');
    assert.equal(harness.recipe.preparationRoutes,undefined);
  }finally{await window.happyDOM.abort();await window.close();}
});
