import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve,posix} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {unzipSync} from 'fflate';

const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,'../../../..');
const old='3a055f6a107a3521d0fa33ff3f2b60f87009fa1d',candidate=process.argv[3]??'3d6a613b536c8d60d61469df50d05799184b3759';
assert.match(candidate,/^[0-9a-f]{40}$/);
const tmp=await mkdtemp(join(tmpdir(),'yingzuo-ga41-'));
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
async function compile(ref,name,includeAgent){
 const extra=includeAgent?['collaboration/verification/global-agent-g2-host/fixture.ts','collaboration/verification/global-agent-g1/professional/shots.json']:[];
 const archive=execFileSync('git',['archive','--format=zip',ref,'src',...extra],{cwd:root,maxBuffer:64*1024*1024});
 const files=unzipSync(archive);
 const filesRead=new Set();
 const exported=["export {Store} from './src/background/store'","export {exportBackup,importBackup,cleanPrefs} from './src/background/backup'","export {DEFAULT_PREFS,DEFAULT_TEMPLATES} from './src/shared/defaults'","export {zipSync,unzipSync} from 'fflate'"];
 if(includeAgent) exported.push("export {createG2Fixture} from './collaboration/verification/global-agent-g2-host/fixture'","export {createG3Fixture} from './src/background/global-agent-g3-fixture'","export {createAgentTransactions} from './src/background/global-agent-g2'");
 await build({stdin:{contents:exported.join('\n'),resolveDir:root},bundle:true,platform:'browser',globalName:name,outfile:join(tmp,name+'.js'),plugins:[{name:'fixed-tree',setup(b){
  b.onResolve({filter:/^\./},args=>{
   if(args.namespace!=='fixed'&&args.importer!=='<stdin>')return;
   const path=posix.normalize(posix.join(args.namespace==='fixed'?posix.dirname(args.importer):'',args.path));
   const exact=[path,path+'.ts',path+'.json',path+'/index.ts'].find(x=>files[x]&&!x.endsWith('/'));
   if(!exact)throw Error('Missing pinned module '+path);
   return {path:exact,namespace:'fixed'};
  });
  b.onLoad({filter:/.*/,namespace:'fixed'},args=>{
   filesRead.add(args.path);
   return {contents:files[args.path],loader:args.path.endsWith('.json')?'json':'ts',resolveDir:root};
  });
 }}]});
 assert.ok(filesRead.has('src/background/backup.ts')&&filesRead.has('src/background/store.ts'));
 return {ref,loadedPinnedFiles:filesRead.size,backupSourceSHA256:createHash('sha256').update(files['src/background/backup.ts']).digest('hex')};
}
const [oldSource,candidateSource]=await Promise.all([compile(old,'Original',false),compile(candidate,'Candidate',true)]);
const file=join(tmp,'backup.html');
await writeFile(file,"<!doctype html><meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; script-src 'self'; connect-src 'none'\"><script src='Original.js'></script><script src='Candidate.js'></script>");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
try{
 const context=await browser.newContext({offline:true,serviceWorkers:'block'}),page=await context.newPage(),outside=[];
 page.on('request',r=>{if(/^https?:|^wss?:/.test(r.url()))outside.push(r.url())});
 page.on('websocket',w=>outside.push(w.url()));
 await page.goto(pathToFileURL(file).href);
 const run=(await import('./roundtrip.mjs')).run;
 const result=await page.evaluate(run);
 assert.deepEqual(outside,[]);
 const evidence={gate:'GA41',chromium:browser.version(),oldSource,candidateSource,externalRequests:outside.length,...result};
 await writeFile(process.argv[2]??join(tmp,'evidence.json'),JSON.stringify(evidence,null,2)+'\n');
 console.log(JSON.stringify(evidence,null,2));
}finally{await browser.close()}
