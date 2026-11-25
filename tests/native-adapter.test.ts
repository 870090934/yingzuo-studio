import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {LocalStore} from '../native/storage.ts';import {importImageItem} from '../native/codex.ts';import {cleanEnvironment,DISABLED_FEATURES} from '../native/app-server.ts';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
test('only completed structured image events with verified image bytes become outputs',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-image-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=new LocalStore(root);await store.init();const work=path.join(root,'work','test');await mkdir(work);
 const output=await importImageItem({type:'imageGeneration',status:'completed',result:png.toString('base64')},work,store);assert.equal(output.mime,'image/png');assert.equal((await store.inspect(output.key)).size,png.length);
 await assert.rejects(importImageItem({type:'agentMessage',status:'completed',result:png.toString('base64')},work,store));
 await assert.rejects(importImageItem({type:'imageGeneration',status:'in_progress',result:png.toString('base64')},work,store));
 await assert.rejects(importImageItem({type:'imageGeneration',status:'completed',result:Buffer.from('generated picture').toString('base64')},work,store));
 const external=path.join(root,'outside.png');await writeFile(external,png);await assert.rejects(importImageItem({type:'imageGeneration',status:'completed',savedPath:external},work,store),/外部文件/);
});
test('child environment drops auth overrides and tool isolation preserves required image registration',()=>{
 const env=cleanEnvironment({CODEX_API_KEY:'secret',CODEX_ACCESS_TOKEN:'secret',CODEX_BASE_URL:'secret',OPENAI_API_KEY:'secret',OPENAI_BASE_URL:'secret',OPENAI_API_BASE:'secret',OTHER_SECRET:'secret',PATH:'keep',CODEX_HOME:'keep-home'});assert.deepEqual(env,{PATH:'keep',CODEX_HOME:'keep-home'});
 assert.ok(DISABLED_FEATURES.includes('shell_tool'));assert.ok(DISABLED_FEATURES.includes('apps'));assert.ok(!DISABLED_FEATURES.includes('code_mode'));assert.ok(!DISABLED_FEATURES.includes('code_mode_host'));
});
