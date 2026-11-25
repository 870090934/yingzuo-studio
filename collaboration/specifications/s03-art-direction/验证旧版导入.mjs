// 在仓库根目录执行 node --import tsx collaboration/specifications/s03-art-direction/验证旧版导入.mjs
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {Window} from 'happy-dom';
import {build} from 'esbuild';
import {zipSync,strToU8} from 'fflate';
import {Store,TABLES} from '../../../src/background/store.ts';
import {importBackup} from '../../../src/background/backup.ts';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../../../src/shared/defaults.ts';
import {makeSnapshot} from '../../../src/shared/domain.ts';

const db=new Store('s03-design-import-probe');
await db.seed();
const snapshot=makeSnapshot({kind:'generate',mode:'prompt',prompt:'合成纸片'},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
await db.put('jobs',{id:'sample',groupId:'sample',kind:'generate',status:'cancelled',stage:'合成历史',
  snapshot,index:0,createdAt:1,updatedAt:1,resultIds:[]});
const readAll=()=>Promise.all(TABLES.map(table=>db.all(table)));
const before=await readAll();
const contents={format:'portrait-studio',schema:2,createdAt:1,assets:[],images:[],cards:[],
  templates:[],jobs:[],creations:[],prefs:DEFAULT_PREFS,requiredCapabilities:['art_style@1']};
const archive=zipSync({'manifest.json':strToU8(JSON.stringify(contents))});
let writes=0;
const write=db.write.bind(db);
db.write=(...args)=>{writes++;return write(...args)};
await assert.rejects(importBackup(db,archive,'copy'),/不是支持的人物卡工作台备份/);
assert.equal(writes,0);
assert.deepEqual(await readAll(),before);
await db.close();

const w=new Window({url:'https://extension.test/',settings:{enableJavaScriptEvaluation:true,
  suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true}});
try {
  const messages=[],calls=[];
  Object.assign(w,{console,__notify:m=>messages.push(m),__state:{templates:DEFAULT_TEMPLATES,prefs:DEFAULT_PREFS},
    chrome:{runtime:{sendMessage:async m=>{calls.push(m);throw Error('unexpected RPC')}}}});
  w.document.body.innerHTML='<main id="root"></main>';
  const {outputFiles}=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
    import {Templates} from './src/ui/Templates';flushSync(()=>createRoot(document.querySelector('main')).render(
    <Templates state={window.__state} notify={window.__notify}/>));`,resolveDir:process.cwd(),loader:'tsx'},
    bundle:true,format:'iife',platform:'browser',jsx:'automatic',write:false,define:{'process.env.NODE_ENV':'"test"'}});
  w.eval(outputFiles[0].text);
  await w.happyDOM.waitUntilComplete();
  const el=w.document.querySelector('input[type=file]');
  const json={format:'portrait-studio-template',schema:2,requiredCapabilities:['art_style@1'],template:DEFAULT_TEMPLATES[0]};
  Object.defineProperty(el,'files',{value:[new w.File([JSON.stringify(json)],'example.json')]});
  el.dispatchEvent(new w.Event('change',{bubbles:true}));
  await w.happyDOM.waitUntilComplete();
  assert.deepEqual(messages,['不支持的方案格式']);
  assert.deepEqual(calls,[]);
  assert.equal(w.document.querySelector('.template-editor'),null);
  console.log('ZIP 拒收，0 写入，所有表与冻结记录相等；JSON 拒收，0 RPC，未载入编辑器。');
} finally {await w.happyDOM.abort();w.close()}
