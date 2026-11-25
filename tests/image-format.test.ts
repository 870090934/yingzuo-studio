import {test} from 'node:test';import assert from 'node:assert/strict';import {NativeClient} from '../src/background/native';import {LocalStore} from '../native/storage';import {mkdtemp,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import sharp from 'sharp';import {normalizeImage} from '../src/background/image-format';import {makeAsset} from '../src/background/images';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
test('an existing card image labelled JPEG but containing PNG uploads successfully',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'portrait-format-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=new LocalStore(root);await store.init();const client=new NativeClient();client.request=async(op,args)=>{assert.equal(op,'upload');return await store.upload(args as any) as any;};
 const key=await client.upload(new Blob([png],{type:'image/jpeg'}));assert.equal((await store.inspect(key)).mime,'image/png');
});
test('mislabelled WebP keeps its original bytes and actual MIME',async()=>{const bytes=await sharp(png).webp().toBuffer();const fixed=await normalizeImage(new Blob([bytes],{type:'image/jpeg'}));assert.equal(fixed.type,'image/webp');assert.deepEqual(Buffer.from(await fixed.arrayBuffer()),bytes);});
test('browser-readable alternate containers become validated static PNGs',async t=>{
 const previousBitmap=globalThis.createImageBitmap,previousCanvas=globalThis.OffscreenCanvas;
 // Node has no browser bitmap/canvas. Use the real decoder for both sides of this codec boundary.
 (globalThis as any).createImageBitmap=async(blob:Blob)=>{const bytes=Buffer.from(await blob.arrayBuffer()),m=await sharp(bytes).metadata();return {width:m.width,height:m.height,bytes,close(){}};};
 (globalThis as any).OffscreenCanvas=class{bitmap:any;constructor(public width:number,public height:number){}getContext(){return {drawImage:(bitmap:any)=>{this.bitmap=bitmap;}};}async convertToBlob(){return new Blob([await sharp(this.bitmap.bytes).resize(this.width,this.height).png().toBuffer()],{type:'image/png'});}};
 t.after(()=>{globalThis.createImageBitmap=previousBitmap;globalThis.OffscreenCanvas=previousCanvas;});const root=await mkdtemp(path.join(os.tmpdir(),'portrait-normalize-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=new LocalStore(root);await store.init();
 const inputs=[Buffer.concat([png,Buffer.from('\r\n')]),await sharp(png).avif().toBuffer(),await sharp(png).gif().toBuffer()];
 for(const bytes of inputs){const normalized=await normalizeImage(new Blob([bytes],{type:'image/jpeg'}));assert.equal(normalized.type,'image/png');assert.equal((await store.putImage(Buffer.from(await normalized.arrayBuffer()),'image/png')).mime,'image/png');}
 const asset=await makeAsset(new Blob([png],{type:'image/jpeg'}),'saved.jpg');assert.equal(asset.mime,'image/png');assert.equal(asset.blob.type,'image/png');
 await assert.rejects(()=>normalizeImage(new Blob(['<html>not an image</html>'],{type:'image/png'})),/无法识别/);
});
