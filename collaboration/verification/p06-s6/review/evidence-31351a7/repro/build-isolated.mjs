import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,lstat,mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {execFileSync} from 'node:child_process';

const [rootArg,outArg,sha]=process.argv.slice(2);
assert.match(sha??'',/^[a-f0-9]{40}$/);
const root=await realpath(rootArg), requested=resolve(outArg);
const out=join(await realpath(dirname(requested)),basename(requested));
const temp=await realpath(tmpdir());
const outRel=relative(temp,out);
assert.ok(outRel&&!outRel.startsWith('..'+sep)&&!isAbsolute(outRel));
assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),sha);
assert.equal(execFileSync('git',['status','--short','--untracked-files=no'],{cwd:root,encoding:'utf8'}).trim(),'');
assert.ok(!(await lstat(out).catch(e=>{if(e.code==='ENOENT')return null;throw e;})));
const base=join(root,'dist','extension');
await mkdir(out);await cp(base,out,{recursive:true});
const manifest=JSON.parse(await readFile(join(out,'manifest.json'),'utf8'));
manifest.permissions=manifest.permissions.filter(value=>value!=='nativeMessaging');
await writeFile(join(out,'manifest.json'),JSON.stringify(manifest));

const hash=content=>createHash('sha256').update(content).digest('hex');
const {build}=createRequire(join(root,'package.json'))('esbuild');
const replacements={};
const source=await readFile(join(import.meta.dirname,'synthetic-policy.js'),'utf8');
const forbidden=await readFile(join(root,'scripts','isolated-candidate-bridge.mjs'),'utf8');
const result=await build({absWorkingDir:root,entryPoints:['src/background/index.ts'],outfile:join(out,manifest.background.service_worker),
 bundle:true,format:'esm',platform:'browser',target:'chrome120',metafile:true,
 define:{__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'},
 plugins:[{name:'ordinary-application-with-isolated-execution-bridge',setup(b){
  b.onResolve({filter:/^\.\/(p06-execution-adapter|native|chatgpt|evolink)$/},args=>{
   if(basename(dirname(args.importer))!=='background')return;
   const id=args.path.slice(2);replacements[id]=(replacements[id]??0)+1;
   return {path:id,namespace:'p06-isolated'};
  });
  b.onLoad({filter:/.*/,namespace:'p06-isolated'},args=>({contents:args.path==='p06-execution-adapter'?source:forbidden,loader:'js'}));
 }}]
});
assert.ok(replacements['p06-execution-adapter']>=1);
assert.ok(['native','chatgpt','evolink'].every(k=>replacements[k]>=1));
assert.ok(!Object.keys(result.metafile.inputs).some(file=>/src[\\/]background[\\/](native|chatgpt|evolink)\.ts$/.test(file)));
const fixture={candidate:sha,adapterDigest:hash(source),guardDigest:hash(forbidden),realBundlesReplaced:{backgroundTransport:true,ui:false},
 replacements,workerDigest:hash(await readFile(join(out,manifest.background.service_worker))),uiDigest:hash(await readFile(join(out,'ui.js')))};
await writeFile(join(out,'independent-isolation.json'),JSON.stringify(fixture,null,2)+'\n');
process.stdout.write(JSON.stringify(fixture)+'\n');
