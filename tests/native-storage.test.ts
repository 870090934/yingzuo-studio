import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import {LocalStore,hashBytes} from '../native/storage.ts';
export const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
test('sequential uploads verify their hash and support bounded download readback',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=new LocalStore(root);await store.init();const key=hashBytes(tinyPng);
  assert.deepEqual(await store.upload({key,offset:0,total:tinyPng.length,mime:'image/png',data:tinyPng.subarray(0,20).toString('base64')}),{received:20,complete:false});
  await assert.rejects(store.upload({key,offset:21,total:tinyPng.length,mime:'image/png',data:tinyPng.subarray(21).toString('base64')}),/顺序/);
  assert.deepEqual(await store.upload({key,offset:20,total:tinyPng.length,mime:'image/png',data:tinyPng.subarray(20).toString('base64')}),{received:tinyPng.length,complete:true});
  const one=await store.download(key,0,24);const two=await store.download(key,one.nextOffset);assert.deepEqual(Buffer.concat([Buffer.from(one.data,'base64'),Buffer.from(two.data,'base64')]),tinyPng);
  assert.equal((await store.upload({key,offset:0,total:tinyPng.length,mime:'image/png',data:tinyPng.toString('base64')})).complete,true);
});
test('failed hash or signature never creates an accepted image and paths cannot escape',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=new LocalStore(root);await store.init();
  await assert.rejects(store.upload({key:'a'.repeat(64),offset:0,total:tinyPng.length,mime:'image/png',data:tinyPng.toString('base64')}),/SHA-256/);
  await assert.rejects(store.inspect('a'.repeat(64)));
  await assert.rejects(store.upload({key:hashBytes(tinyPng),offset:0,total:tinyPng.length,mime:'image/jpeg',data:tinyPng.toString('base64')}),/签名/);
  assert.throws(()=>store.assetPath('../outside'));assert.throws(()=>store.jobPath('../../outside'));assert.throws(()=>store.workPath('C:\\outside'));
});
test('magic bytes without decodable pixel content cannot be stored as images',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-native-decode-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=new LocalStore(root);await store.init();
 await assert.rejects(store.putImage(Buffer.from([255,216,255,217])),/解码/);
 const corrupt=Buffer.from(tinyPng);corrupt[corrupt.length-20]^=255;await assert.rejects(store.putImage(corrupt),/解码/);
 const webp=Buffer.alloc(20);webp.write('RIFF');webp.writeUInt32LE(12,4);webp.write('WEBP',8);webp.write('VP8 ',12);await assert.rejects(store.putImage(webp),/解码/);
});
