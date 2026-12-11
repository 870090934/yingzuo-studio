import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
import {catalog,readOwners,visibleLooks} from '../src/background/look-owners';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';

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

test('current professional directory reads real definitions and returns only verified selection coordinates',async()=>{
  const win=new Window({settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
  const calls:{op:string;request?:{op:string;target?:{library:{ownerRevision:number}};library?:{owner:string}};schema?:number}[]=[];
  const locations:unknown[]=[];
  const entries=catalog(await readOwners(async()=>undefined));
  const looks=visibleLooks(entries);
  assert.deepEqual([looks.length,entries.filter(row=>row.archived).length],[49,1]);
  let revision=1;
  let currentLooks=looks;
  const lamp=structuredClone(workspaceParameterLibraries.lighting);
  lamp.version='2.4';
  lamp.parameter_guide='当前库的合成说明';
  lamp.variables.find(field=>field.id==='CR')!.description='合成光比定义来自当前库';
  const lampPreset={...lamp.presets[0],id:'FIXTURE-PRESET',name:'合成局部逆光',custom:true,core_combination:'合成双灯与窄光束组合'};
  lamp.presets=[...lamp.presets,lampPreset];
  const identity=()=>({owner:'lighting',libraryVersion:lamp.version,ownerRevision:revision});
  const rows=()=>Object.entries(workspaceParameterLibraries).map(([owner,base])=>{
    const definition=owner==='lighting'?lamp:base;
    return {
      library:owner==='lighting'?identity():{owner,libraryVersion:definition.version,ownerRevision:0},
      name:definition.name,
      fields:definition.variables.map(field=>({id:field.id,name:field.name,layer:!!definition.repeat&&field.scope===definition.repeat.scope})),
      presets:definition.presets.map(({id,name})=>({id,name})),
    };
  });
  Object.assign(win,{locations,chrome:{runtime:{id:'synthetic-extension',sendMessage:(message:typeof calls[number])=>{
    calls.push(message);
    switch(message.request?.op){
      case 'list':return Promise.resolve({ok:true,data:rows()});
      case 'definition':{
        const owner=message.request.library?.owner;
        return Promise.resolve({ok:true,data:{identity:rows().find(row=>row.library.owner===owner)?.library,
          definition:owner==='lighting'?lamp:workspaceParameterLibraries[owner!]}});
      }
      case 'check':return Promise.resolve(message.request.target?.library.ownerRevision===revision?{ok:true,data:{}}:
        {ok:false,error:'专业库或方案版本已变化，请返回目录重新选择'});
      default:return Promise.resolve({ok:message.op==='portraitLook.open'&&message.schema===1,data:{
        schema:1,readOnly:true,operations:['open','inspect'],context:{creationKey:'fixture'},creationKey:'fixture',looks:currentLooks,
      }});
    }
  }}}});
  try{
    const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import {createRoot} from 'react-dom/client';
      import {flushSync} from 'react-dom';
      import {ExperienceLibraries} from './src/ui/experience/ExperienceLibraries';
      const root=createRoot(document.body.appendChild(document.createElement('main')));
      window.renderDirectory=revision=>flushSync(()=>root.render(<ExperienceLibraries directoryRevision={revision}
        onLocate={target=>window.locations.push(target)} onOpen={()=>{}} onPortraitLook={()=>{}} onTemplates={()=>{}} onReturn={()=>{}}/>));
      window.clickDirectory=(text,selector='button')=>flushSync(()=>{
        const button=[...document.querySelectorAll(selector)].find(control=>control.textContent.includes(text));
        if(!button)throw Error('Missing '+text);
        button.click();
      });
      window.pickDirectory=value=>flushSync(()=>{
        const select=document.querySelector('[aria-label="专业库详情"] select');
        select.value=value;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      });
      window.renderDirectory('first');
    `},write:false,bundle:true,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
    win.eval(bundle.outputFiles[0].text);
    const harness=win as unknown as {
      clickDirectory(text:string,selector?:string):void;pickDirectory(value:string):void;renderDirectory(revision:string):void;
    };
    const inspector=()=>win.document.querySelector('[aria-label="专业库详情"]')?.textContent??'';
    async function until(predicate:()=>boolean){
      for(let step=0;step<50&&!predicate();step++)await new Promise(resolve=>setTimeout(resolve,10));
      assert.ok(predicate(),inspector().slice(0,400));
    }
    const direct=()=>[...win.document.querySelectorAll('button')].find(row=>row.textContent.includes('在原配置器定位所选项'));
    const selectLibrary=(name:string)=>harness.clickDirectory(name,'.yz-professional-results > button');

    assert.equal(win.document.querySelectorAll('.yz-professional-results > button').length,14);
    selectLibrary('光影');
    await until(()=>inspector().includes(lamp.parameter_guide!));
    assert.match(inspector(),/当前库 2\.4 · 配置修订 1/);
    harness.pickDirectory('field:CR');
    assert.match(inspector(),/合成光比定义来自当前库/);
    harness.clickDirectory('在原配置器定位所选项');
    await until(()=>locations.length===1);
    assert.equal(JSON.stringify(locations[0]),JSON.stringify({kind:'library',library:identity(),fieldId:'CR'}));
    harness.pickDirectory('field:LD');
    assert.match(inspector(),/按实例/);
    assert.match(inspector(),/0.01 至 1000/);
    assert.equal(direct(),undefined);
    harness.pickDirectory('preset:FIXTURE-PRESET');
    assert.match(inspector(),/合成双灯与窄光束组合/);
    revision++;
    harness.clickDirectory('在原配置器定位所选项');
    await until(()=>inspector().includes('专业库或方案版本已变化'));
    assert.equal(locations.length,1);
    harness.renderDirectory('new-owner-revision');
    await until(()=>inspector().includes('配置修订 2'));
    assert.match(inspector(),/所属修订已更新/);
    harness.pickDirectory('preset:FIXTURE-PRESET');
    harness.clickDirectory('在原配置器定位所选项');
    await until(()=>locations.length===2);
    assert.equal(JSON.stringify(locations[1]),JSON.stringify({kind:'library',library:identity(),presetId:'FIXTURE-PRESET'}));

    selectLibrary('艺术表现');
    assert.match(inspector(),/12 套技法 · 34 项词汇/);
    harness.pickDirectory('screenprint');
    assert.match(inspector(),/规则网点.*fineDots/);
    harness.clickDirectory('在原配置器定位所选项');
    await until(()=>locations.length===3);
    assert.equal(JSON.stringify(locations[2]),JSON.stringify({kind:'art-style',libraryVersion:'1.0.0',presetId:'screenprint'}));

    selectLibrary('人像风格预览');
    await until(()=>inspector().includes('当前可见 49 项'));
    const layout=looks.find(row=>row.catalogKind==='layout')!;
    harness.pickDirectory(layout.id);
    assert.match(inspector(),/相册版式 · 仅供参考/);
    currentLooks=looks.map(item=>item.id===layout.id?{...item,revision:'next'}:item);
    harness.clickDirectory('在原配置器定位所选项');
    await until(()=>inspector().includes('所选风格版本已更新'));
    assert.equal(locations.length,3);
    currentLooks=looks;
    harness.clickDirectory('在原配置器定位所选项');
    await until(()=>locations.length===4);
    assert.equal(JSON.stringify(locations[3]),JSON.stringify({kind:'portrait-look',look:{id:layout.id,revision:layout.revision}}));
    assert.deepEqual([...new Set(calls.map(row=>row.op))].sort(),['portraitLook.open','professional.navigation']);
  }finally{await win.happyDOM.abort();await win.close();}
});
