import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const verification = new URL('../../', import.meta.url);
const script = new URL('p03-a/scope/p03-scope-browser.mjs', verification);
const legacyZip = fileURLToPath(new URL('p11-l2/scope/evidence-7d69266/valid-v3.zip', verification));
const scratch = await mkdtemp(join(tmpdir(), 'yingzuo-p03-a-adapted-'));
let code = await readFile(script, 'utf8');
function adapt(before, after) {
  assert.equal(code.split(before).length, 2, before);
  code = code.replace(before, () => after);
}
adapt("resolve(here,'../../p11-l2/scope/evidence-7d69266/valid-v3.zip')", JSON.stringify(legacyZip));
adapt(
  '  assert.equal(answer.data.text,original.text);',
  `  // D1 keeps metadata in output-read and serves the authorized original by exact version.
  assert.equal(answer.data.text,undefined);
  const originalBody=await raw(peer,{op:'read-overall',identity:answer.data.identity,resultRevision:1,purpose:'view'});
  assert.equal(originalBody.ok,true,originalBody.error);
  assert.deepEqual(originalBody.data,{text:original.text});
  assert.deepEqual(await checkpoint(peer),before);
  report.missingTrace.originalBody=originalBody.data;`,
);
const adapted = join(scratch, 'p03-a.mjs');
await writeFile(adapted, code);
const result = spawnSync(process.execPath, [adapted, ...process.argv.slice(2)], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
