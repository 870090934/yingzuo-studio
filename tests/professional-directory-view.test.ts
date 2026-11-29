import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {Window} from 'happy-dom';

test('P09 standalone directory uses the registered light ranges and native ArtStyle schemes; browsing makes no adoption',async()=>{
  const win=new Window({settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
  try{
    const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import {createRoot} from 'react-dom/client';
      import {flushSync} from 'react-dom';
      import {ExperienceLibraries} from './src/ui/experience/ExperienceLibraries';
      const root=createRoot(document.body.appendChild(document.createElement('main')));
      window.flush=flushSync;
      flushSync(()=>root.render(<ExperienceLibraries onOpen={id=>window.opened.push(id)}
        onPortraitLook={()=>window.opened.push('portrait-look')} onTemplates={()=>{}} onReturn={()=>{}}/>));
    `},write:false,bundle:true,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
    const opened:string[]=[];
    Object.assign(win,{opened});
    win.eval(bundle.outputFiles[0].text);
    const button=(label:string)=>Array.from(win.document.querySelectorAll('button')).find(b=>b.textContent.includes(label))!;
    const click=(label:string)=>(win as unknown as {flush:(fn:()=>void)=>void}).flush(()=>button(label).click());
    click('光影');
    const detail=()=>win.document.querySelector('[aria-label="专业库详情"]')!.textContent;
    assert.match(detail(),/0.01 至 1000/);
    click('艺术表现');
    assert.match(detail(),/石墨/);
    assert.match(detail(),/丝印/);
    assert.deepEqual(opened,[]);
    click('打开原配置器');
    assert.deepEqual(opened,['art_style']);
  }finally{await win.happyDOM.abort();await win.close();}
});
