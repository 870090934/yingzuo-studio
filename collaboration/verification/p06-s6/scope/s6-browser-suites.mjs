import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const [candidate,productDir,bridgeDir,productBuild,bridgeBuild]=process.argv.slice(2);
assert.match(candidate??'',/^[a-f0-9]{40}$/u);
assert.ok(productDir&&bridgeDir&&productBuild&&bridgeBuild&&process.env.CHROMIUM_PATH&&process.env.PLAYWRIGHT_CORE,
  'Usage: node s6-browser-suites.mjs SHA PRODUCT_DIR BRIDGE_DIR PRODUCT_BUILD_JSON BRIDGE_BUILD_JSON');

const here=fileURLToPath(new URL('.',import.meta.url));
const evidenceDir=resolve(here,candidate);
const harness=resolve(here,'../../p06-s2/scope/s2-browser.mjs');
const readJson=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/u,''));
const hash=async path=>createHash('sha256').update(await readFile(path)).digest('hex');

async function artifact(dirPath,proofPath,mode) {
  const dir=resolve(dirPath);
  const proof=await readJson(proofPath);
  assert.equal(proof.candidate,candidate);
  assert.equal(proof.mode,mode);
  assert.equal(proof.realProvider,false);
  const manifest=await readJson(join(dir,'manifest.json'));
  const worker=await hash(join(dir,manifest.background.service_worker));
  const ui=await hash(join(dir,'ui.js'));
  assert.equal(worker,proof.loadedWorker);
  assert.equal(ui,proof.ui);
  return {dir,worker,ui,proof};
}

const product=await artifact(productDir,productBuild,'CANDIDATE_ONLY');
const offline=await artifact(bridgeDir,bridgeBuild,'CANDIDATE_WITH_SYNTHETIC_BRIDGE');
assert.equal(product.worker,offline.proof.productionWorker);
assert.equal(product.ui,offline.ui);
assert.notEqual(product.worker,offline.worker);
await mkdir(evidenceDir,{recursive:true});

const productCases=[
  'p06-s6/scope/s6-s2-workbench',
  'p06-s2/scope/s2-portrait-writers',
  'p06-s3/scope/s3-scope-live',
  'p06-s3/scope/s3-scope-identity',
  'p06-s3/scope/s3-legacy-recipe-ui',
  'p06-s4/scope/s4-director-live',
  'p06-s4/scope/s4-director-discussion',
  'p06-s4/scope/s4-grant-replacement',
  'p06-s4/scope/s4-receipt-after-successor',
  'p06-s4/scope/s4-series-impact',
  'p06-s5/scope/s5-ui-confirm',
];
const offlineCases=[
  'p06-s5/scope/s5-execution-live',
  'p06-s5/scope/s5-series-and-processing',
  'p06-s5/scope/s5-bytes-and-attempt',
  'p06-s5/scope/s5-cancel-old-ticket',
  'p06-s5/scope/s5-late-preflight',
  'p06-s5/scope/s5-receipt-policy-revision',
  'p06-s5/scope/s5-cross-draft-late-reverse',
  'p06-s6/scope/s6-catalog-guards',
  'p06-s5/scope/s5-ui-confirm',
];

const s5EvidenceLabels={
  'product-s5-ui-confirm':'production',
  'offline-s5-execution-live':'execution',
  'offline-s5-series-and-processing':'scopes-and-processing',
  'offline-s5-bytes-and-attempt':'bytes-and-attempt',
  'offline-s5-cancel-old-ticket':'ticket-revocation',
  'offline-s5-late-preflight':'late-preflight-replay',
  'offline-s5-receipt-policy-revision':'receipt-policy-revision',
  'offline-s5-cross-draft-late-reverse':'cross-draft-late-reverse',
  'offline-s5-ui-confirm':'ui-confirm',
};

async function inspectReport(path,build) {
  const report=await readJson(path);
  assert.equal(report.candidate,candidate);
  assert.equal(report.workerDigest,build.worker);
  assert.equal(report.uiDigest,build.ui);
  assert.deepEqual(report.externalRequests,[]);
  assert.deepEqual(report.pageErrors,[]);
  const cases=Object.values(report.cases);
  assert.ok(cases.length);
  const passedCases=cases.filter(item=>item.passed).length;
  return {cases:cases.length,passedCases,passed:!report.failure&&passedCases===cases.length,
    ...(report.failure?{detail:report.failure.message}:{})};
}

async function documentedEvidence(name,out,build) {
  const label=s5EvidenceLabels[name];
  const path=label
    ? resolve(here,'../../p06-s5/scope',`s5-${candidate.slice(0,8)}-${label}.json`)
    : out;
  try {
    const status=await inspectReport(path,build);
    if(!status.passed)return;
    if(path!==out)await copyFile(path,out);
    return {...status,reused:label?'same-source-s5':'same-source-s6'};
  } catch(error) {
    if(error.code&&!['ENOENT','ERR_ASSERTION'].includes(error.code))throw error;
  }
}

const suites=[];
for(const [mode,build,files] of [['product',product,productCases],['offline',offline,offlineCases]]) {
  for(const file of files) {
    const name=mode+'-'+file.split('/').at(-1);
    const out=join(evidenceDir,name+'.json');
    const existing=await documentedEvidence(name,out,build);
    if(existing) {
      suites.push({name,result:name+'.json',...existing});
      process.stdout.write('沿用同版 '+name+'\n');
      continue;
    }
    const source=pathToFileURL(resolve(here,'../../',file+'.mjs')).href;
    const child=spawnSync(process.execPath,[harness,build.dir,out,candidate,source],{
      encoding:'utf8',timeout:180000,windowsHide:true,
    });
    const row={name,exit:child.status,result:name+'.json',passed:false};
    try {
      Object.assign(row,await inspectReport(out,build));
      row.passed=child.status===0&&row.passed;
    } catch(error) {
      row.detail=child.error?.message??(child.stderr?.trim()||error.message);
    }
    suites.push(row);
    process.stdout.write((row.passed?'通过':'待核')+' '+name+'\n');
  }
}
const summary={candidate,product:product.proof,offline:offline.proof,suites};
await writeFile(join(evidenceDir,'browser-suites.json'),JSON.stringify(summary,null,2)+'\n');
if(suites.some(row=>!row.passed))process.exitCode=1;
