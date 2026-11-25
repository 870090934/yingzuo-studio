import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {findCodex} from '../native/app-server.ts';

async function fixture(t:{after:(cleanup:()=>Promise<void>)=>void}) {
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-discovery-'));
 t.after(async()=>{assert.ok(root.startsWith(path.join(os.tmpdir(),'portrait-discovery-')));await rm(root,{recursive:true,force:true});});
 const binary=async(relative:string)=>{const file=path.join(root,relative);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,'test executable placeholder');return file;};
 return {root,binary,options:{platform:'win32' as const,env:{LOCALAPPDATA:path.join(root,'local'),SystemRoot:path.join(root,'Windows')},homeDir:root}};
}

test('stale configured path and Chrome PATH recover the registered Windows Codex application',async t=>{
 const f=await fixture(t),installed=path.join(f.root,'OpenAI.Codex_26.1103.4239.0_x64__example');
 const expected=await f.binary(path.join(path.basename(installed),'app','resources','codex.exe'));
 const wrapper=await f.binary('npm/codex.cmd'),calls:string[]=[];
 const result=await findCodex(path.join(f.root,'removed-version','codex.exe'),{...f.options,execute:async(file,args,options)=>{
  calls.push(file);assert.equal(options.windowsHide,true);
  if(path.basename(file)==='where.exe')return {stdout:wrapper+'\r\n'};
  assert.equal(path.basename(file),'powershell.exe');assert.ok(args.includes('-NoProfile'));assert.ok(args.includes('-NonInteractive'));
  assert.match(args.at(-1)!,/Get-AppxPackage -Name OpenAI\.Codex/);
  return {stdout:JSON.stringify([installed])};
 }});
 assert.equal(result,expected);assert.equal(calls.length,2);
});

test('a valid configured Codex binary wins without scanning installations',async t=>{
 const f=await fixture(t),expected=await f.binary('preferred/codex.exe');
 assert.equal(await findCodex(expected,{...f.options,execute:async()=>{throw new Error('discovery should not run');}}),expected);
});

test('a real PATH executable is preferred to a registered application fallback',async t=>{
 const f=await fixture(t),expected=await f.binary('path/codex.exe');let calls=0;
 assert.equal(await findCodex(undefined,{...f.options,execute:async(file)=>{calls++;assert.equal(path.basename(file),'where.exe');return {stdout:expected+'\r\n'};}}),expected);
 assert.equal(calls,1);
});

test('registered installation fallback accepts one JSON path and skips missing or relative locations',async t=>{
 const f=await fixture(t),expected=await f.binary('registered/app/resources/codex.exe');
 for(const locations of [path.join(f.root,'registered'),['relative-package',path.join(f.root,'missing'),path.join(f.root,'registered')]]){
  assert.equal(await findCodex(undefined,{...f.options,execute:async(file)=>{
   if(path.basename(file)==='where.exe')throw new Error('not on Chrome PATH');
   return {stdout:JSON.stringify(locations)};
  }}),expected);
 }
});

test('missing or malformed registered installations stay a discovery error',async t=>{
 const f=await fixture(t);
 for(const output of ['not json','null','{}','["relative"]']){
  await assert.rejects(findCodex(undefined,{...f.options,execute:async(file)=>{
   if(path.basename(file)==='where.exe')throw new Error('not on Chrome PATH');
   return {stdout:output};
  }}),/没有找到 Codex/);
 }
});
