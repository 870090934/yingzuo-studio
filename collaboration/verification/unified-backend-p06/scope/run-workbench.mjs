import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {copyFile,cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const [artifactPath]=process.argv.slice(2);
assert.ok(artifactPath,'Usage: node run-workbench.mjs SCOPE_ARTIFACTS_JSON');
const here=dirname(fileURLToPath(import.meta.url));
const verification=resolve(here,'../..');
const json=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/u,''));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const original=await json(artifactPath);
const {integration,product,temp}=original;
assert.match(integration,/^[a-f0-9]{40}$/u);
assert.match(product,/^[a-f0-9]{40}$/u);
assert.equal(resolve(temp),resolve(original.original,'../../..'));
assert.match(resolve(temp),/^D:\\/iu);
assert.equal(resolve(process.env.TEMP),resolve(temp));
assert.equal(resolve(process.env.TMP),resolve(temp));
assert.ok(process.env.PLAYWRIGHT_CORE&&process.env.CHROMIUM_PATH);
const originalWorker=hash(await readFile(join(original.original,'background.js')));
const ui=hash(await readFile(join(original.original,'ui.js')));
assert.equal(originalWorker,original.originalFiles.find(file=>file.path==='background.js').sha256);
assert.equal(ui,original.originalFiles.find(file=>file.path==='ui.js').sha256);

const source=join(temp,'source');
const bridge=join(temp,'scope-execution-'+randomUUID());
await cp(original.original,bridge,{recursive:true,errorOnExist:true,force:false});
const entry='src/background/index.ts';
const adapter='src/background/p06-execution-adapter.ts';
const fixture='src/background/s5-execution-fixture.ts';
const seam='export const executionAdapter:ExecutionAdapter|undefined=undefined;';
const fixtureSource=join(verification,'p06-s5/scope/s5-execution-fixture.ts');
await copyFile(fixtureSource,join(source,fixture));
const {build}=createRequire(join(source,'package.json'))('esbuild');
const bundled=await build({
  absWorkingDir:source,entryPoints:[entry],outfile:join(bridge,'background.js'),
  bundle:true,format:'esm',platform:'browser',target:'chrome120',metafile:true,
  define:{__CHATGPT_PROJECT_URL__:JSON.stringify(''),__CHATGPT_CONVERSATION_URL__:JSON.stringify('')},
  plugins:[{name:'p06-scope-local-bridge',setup(builder){
    builder.onLoad({filter:/p06-execution-adapter\.ts$/},async({path})=>{
      assert.equal(resolve(path),join(source,adapter));
      const contents=await readFile(path,'utf8');
      assert.equal(contents.split(seam).length,2);
      return {
        contents:contents.replace(seam,"import {fixtureExecutionAdapter} from './s5-execution-fixture';\n"+
          'export const executionAdapter:ExecutionAdapter|undefined=fixtureExecutionAdapter;'),
        loader:'ts',resolveDir:dirname(path),
      };
    });
  }}],
});
assert.ok(bundled.metafile.inputs[fixture]);
const bridgeWorker=hash(await readFile(join(bridge,'background.js')));
assert.notEqual(bridgeWorker,originalWorker);
assert.equal(hash(await readFile(join(bridge,'ui.js'))),ui);
const out=join(temp,'scope-browser');
await mkdir(out,{recursive:true});
const summary={integration,product,originalWorker,bridgeWorker,ui,fixtureSha256:hash(await readFile(fixtureSource)),results:[]};

const harness=join(verification,'p06-s2/scope/s2-browser.mjs');
const suites=[
  ['product','p06-s6/scope/s6-s2-workbench'],
  ['product','p06-s3/scope/s3-scope-live'],
  ['product','p06-s3/scope/s3-scope-identity'],
  ['product','p06-s4/scope/s4-director-live'],
  ['product','p06-s4/scope/s4-series-impact'],
  ['product','p06-s5/scope/s5-ui-confirm'],
  ['bridge','p06-s5/scope/s5-execution-live'],
  ['bridge','p06-s5/scope/s5-series-and-processing'],
  ['bridge','p06-s5/scope/s5-bytes-and-attempt'],
  ['bridge','p06-s5/scope/s5-cross-draft-late-reverse'],
  ['bridge','p06-s5/scope/s5-receipt-policy-revision'],
  ['bridge','unified-backend-p06/scope/execution-checkbox'],
  ['bridge','p06-s6/scope/s6-catalog-guards'],
  ['bridge','p06-s5/scope/s5-ui-confirm'],
];
await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
for(const [mode,suite] of suites){
  const name=mode+'-'+suite.split('/').at(-1);
  const result=join(out,name+'.json');
  const args=[harness,mode==='product'?original.original:bridge,result,integration,
    pathToFileURL(join(verification,suite+'.mjs')).href];
  const run=spawnSync(process.execPath,args,{encoding:'utf8',timeout:180000,windowsHide:true});
  const row={name,mode,file:name+'.json',exit:run.status,passed:false};
  try {
    const report=await json(result);
    assert.equal(report.candidate,integration);
    assert.equal(report.workerDigest,mode==='product'?originalWorker:bridgeWorker);
    assert.equal(report.uiDigest,ui);
    assert.deepEqual(report.externalRequests,[]);
    assert.deepEqual(report.pageErrors,[]);
    const cases=Object.values(report.cases);
    row.scenarios=cases.length;
    row.successes=cases.filter(value=>value.passed).length;
    row.passed=run.status===0&&cases.length>0&&row.successes===cases.length&&!report.failure;
    if(report.failure)row.detail=report.failure.message;
  } catch(error) {
    row.detail=run.error?.message??(run.stderr?.trim()||error.message);
  }
  summary.results.push(row);
  await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  process.stdout.write((row.passed?'通过 ':'失败 ')+name+'\n');
}
if(summary.results.some(row=>!row.passed))process.exitCode=1;
