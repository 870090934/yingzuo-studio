import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildDemo as bundle} from '../global-creative-agent-fe-g2/build.mjs';

function verifyInputs(inputs){
  const modules=inputs.map(path=>path.split(String.fromCharCode(92)).join('/'));
  assert.ok(modules.includes('src/background/jobs.ts'));
  assert.ok(modules.includes('src/background/global-agent-g3-fixture.ts'));
  assert.deepEqual(modules.filter(path=>/^(?:native\/|src\/background\/(?:index|native|chatgpt|evolink)\.)/.test(path)),[]);
}

export function buildDemo(output){
  return bundle(output,{entry:new URL('./demo.tsx',import.meta.url),title:'映作 · G3 本地任务',verifyInputs});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const output=process.argv[2]?resolve(process.argv[2]):await mkdtemp(join(tmpdir(),'yingzuo-ga-g3-'));
  console.log(await buildDemo(output));
}
