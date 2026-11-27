import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const [a,b]=await Promise.all(process.argv.slice(2).map(async path=>JSON.parse(await readFile(path,'utf8'))));
assert.deepEqual([a.mode,b.mode],['conversation','panel']);
function projection({mode,receipt,...row}) {
  const lines=receipt.split('\n');
  const operations=lines.filter(line=>line.startsWith('原操作号 '));
  assert.equal(operations.length,1);
  const id=operations[0].slice(5);
  assert.match(id,/^[0-9a-f-]{36}$/);
  return {id,values:{...row,receipt:lines.filter(line=>line!==operations[0]).join('\n')}};
}
const left=projection(a),right=projection(b);
assert.notEqual(left.id,right.id);
assert.deepEqual(left.values,right.values);
console.log(JSON.stringify({source:a.source,plan:a.planId,revision:a.planRevision,
  sameReceiptApartFromOperationId:true,sameLockedRefusal:true,operationIds:[left.id,right.id]},null,2));
