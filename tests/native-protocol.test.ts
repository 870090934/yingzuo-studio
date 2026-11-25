import test from 'node:test';
import assert from 'node:assert/strict';
import {FrameDecoder,encodeFrame,validateRequest} from '../native/protocol.ts';
import {MAX_FRAME,CHUNK_BYTES} from '../native/types.ts';
test('native frames survive every split point and coalesced UTF-8 messages',()=>{
  const values=[{id:'a',op:'status'},{id:'b',text:'人物卡与中文🙂'}];const bytes=Buffer.concat(values.map(encodeFrame));
  for(let i=0;i<=bytes.length;i++){const reader=new FrameDecoder();assert.deepEqual([...reader.push(bytes.subarray(0,i)),...reader.push(bytes.subarray(i))],values);reader.end();}
});
test('native framing rejects oversized, empty, invalid UTF-8 and truncated frames',()=>{
  for(const size of [0,MAX_FRAME+1]){const header=Buffer.alloc(4);header.writeUInt32LE(size);assert.throws(()=>new FrameDecoder().push(header));}
  assert.throws(()=>new FrameDecoder().push(Buffer.from([1,0,0,0,255])));
  const reader=new FrameDecoder();reader.push(encodeFrame({ok:true}).subarray(0,6));assert.throws(()=>reader.end());
  assert.throws(()=>encodeFrame({text:'a'.repeat(MAX_FRAME)}));
});
test('native schema rejects paths, arbitrary commands and oversize upload chunks',()=>{
  assert.throws(()=>validateRequest({id:'a',op:'download',key:'../../auth.json',offset:0}));
  assert.throws(()=>validateRequest({id:'a',op:'status',command:'whoami'}));
  assert.throws(()=>validateRequest({id:'a',op:'shell',command:'whoami'}));
  assert.throws(()=>validateRequest({id:'a',op:'upload',key:'a'.repeat(64),mime:'image/png',offset:0,total:CHUNK_BYTES+1,data:Buffer.alloc(CHUNK_BYTES+1).toString('base64')}));
  assert.throws(()=>validateRequest({id:'a',op:'upload',key:'a'.repeat(64),mime:'image/png',offset:0,total:3,data:'ab=='}));
});
test('reference limits accept all 99 input slots and reject 100 without silently dropping repeated keys',()=>{
  const base={id:'a',op:'submit',jobId:'018f0000-0000-4000-8000-000000000000',prompt:'test',ratio:'1:1',images:Array.from({length:99},()=>({key:'b'.repeat(64),role:'identity'}))};
  for(const kind of ['generate','reverse']){
    const accepted=validateRequest({...base,kind});assert.equal(accepted.op,'submit');if(accepted.op==='submit')assert.deepEqual(accepted.images,base.images);
    assert.throws(()=>validateRequest({...base,kind,images:[...base.images,base.images[0]]}),/99/);
  }
});
