import {test} from 'node:test';import assert from 'node:assert/strict';
import {NativeClient} from '../src/background/native';
import sharp from 'sharp';import {randomBytes} from 'node:crypto';
test('same image uploads share one ordered transfer and failed transfers can retry',async()=>{
 const client=new NativeClient();let offset=0,fail=true;const offsets:number[]=[];
 client.request=async(_op:string,args:any)=>{offsets.push(args.offset);await new Promise(r=>setTimeout(r,2));if(fail){fail=false;throw Error('temporary disconnect');}assert.equal(args.offset,offset);offset+=Buffer.from(args.data,'base64').length;return {received:offset,complete:offset===args.total} as any;};
 const png=await sharp(randomBytes(512*512*3),{raw:{width:512,height:512,channels:3}}).png().toBuffer();const blob=new Blob([png],{type:'image/png'});
 const failed=await Promise.allSettled([client.upload(blob),client.upload(blob)]);assert.ok(failed.every(x=>x.status==='rejected'));assert.deepEqual(offsets,[0]);offsets.length=0;
 const [a,b]=await Promise.all([client.upload(blob),client.upload(blob)]);assert.equal(a,b);assert.deepEqual(offsets,[0,196608,393216,589824,786432]);await client.upload(blob);assert.equal(offsets.length,5);
});
