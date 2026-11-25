import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Transfers} from '../src/background/transfers';
import {bytesToBase64,base64ToBytes} from '../src/background/images';
test('backup transfer never emits a giant Chrome message and validates upload order',()=>{
 const t=new Transfers(),bytes=new Uint8Array(1500000).fill(71),d=t.begin(bytes.length,bytes);let offset=0;const copied=new Uint8Array(bytes.length);while(offset<bytes.length){const p=t.download(d.token,offset);assert.ok(p.data.length<800000);copied.set(base64ToBytes(p.data),offset);offset=p.nextOffset;}assert.deepEqual(copied,bytes);t.release(d.token);
 const u=t.begin(4);assert.throws(()=>t.upload(u.token,1,'YWJj'),/顺序/);t.upload(u.token,0,bytesToBase64(new Uint8Array([1,2])));assert.throws(()=>t.completed(u.token),/尚未/);t.upload(u.token,2,bytesToBase64(new Uint8Array([3,4])));assert.deepEqual(t.completed(u.token),new Uint8Array([1,2,3,4]));
});
