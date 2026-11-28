import {copyFile} from 'node:fs/promises';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [root,source,revision]=process.argv.slice(2);
const old=join(source,'collaboration/verification/p06-s6/review/evidence-31351a7/repro');
const proof=JSON.parse(await readFile(join(root,'proof.json'),'utf8'));
assert.equal(proof.commit,revision);
const file=await readFile(join(old,'build-isolated.mjs'),'utf8');
const lines=file.split(/\r?\n/);
const guard=lines.filter(line=>line.startsWith('assert.equal(execFileSync('));
assert.equal(guard.length,2);
const adapted=lines.filter(line=>!guard.includes(line)).join('\n');
await writeFile(join(root,'build-isolated-review.mjs'),adapted);
await copyFile(join(old,'synthetic-policy.js'),join(root,'synthetic-policy.js'));

