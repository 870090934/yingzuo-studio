import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const out=process.argv[2]?resolve(process.argv[2]):await mkdtemp(join(tmpdir(),'yingzuo-g4-'));
await mkdir(out,{recursive:true});
const reports={};
for(const [name,entry,args] of [
 ['g1-host','global-agent-g1-host/replay.mjs',[]],
 ['g1-ui','global-creative-agent-fe-g1/verify.mjs',[join(out,'g1-ui')]],
 ['g2-host','global-agent-g2-host/browser.mjs',[]],
 ['g2-ui','global-creative-agent-fe-g2/verify.mjs',[join(out,'g2-ui')]],
 ['g3-host','global-agent-g3-host/browser.mjs',[]],
 ['g3-ui','global-creative-agent-fe-g3/verify.mjs',[join(out,'g3-ui')]],
]){
 const script='collaboration/verification/'+entry;
 const run=spawnSync(process.execPath,['--import','tsx',script,...args],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024,timeout:180000});
 await writeFile(join(out,name+'.stdout.log'),run.stdout??'');
 await writeFile(join(out,name+'.stderr.log'),run.stderr??'');
 if(run.status!==0)throw Error(name+' failed: '+(run.error?.message??run.stderr??'').slice(-1200));
 const report=JSON.parse(run.stdout);
 if(report.pageErrors!==undefined)assert.equal(report.pageErrors,0);
 for(const key of ['httpOrWsRequests','externalRequests','externalHttpRequests','externalWebSockets']){
  if(report[key]!==undefined)assert.equal(report[key],0);
 }
 const body=JSON.stringify(report,null,2)+'\n';
 await writeFile(join(out,name+'.json'),body);
 reports[name]={script,sha256:createHash('sha256').update(body).digest('hex')};
 console.log(name+' passed');
}
const source=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
assert.equal(source.status,0);
await writeFile(join(out,'replay-index.json'),JSON.stringify({source:source.stdout.trim(),node:process.version,reports},null,2)+'\n');
console.log(out);
