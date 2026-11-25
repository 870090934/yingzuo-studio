import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AppServerClient} from '../native/app-server';
import {importImageItem} from '../native/codex';
import {PublicError,publicError} from '../native/types';
import type {LocalStore} from '../native/storage';

function rpcFailure(error:unknown):Error{
 // Exercise the response parser without starting a child process or contacting Codex.
 const client=Object.create(AppServerClient.prototype) as any;let failure:Error|undefined;
 client.buffer='';client.pending=new Map([[1,{resolve:()=>assert.fail('error response resolved'),reject:(value:Error)=>{failure=value;},timer:setTimeout(()=>{},1000)}]]);
 client.consume(JSON.stringify({id:1,error})+'\n');assert(failure);return failure;
}

test('the actual structured upstream image-count rejection remains readable',()=>{
 const failure=rpcFailure({code:-32602,message:'Too many input images: received 99, model maximum is 16.'});
 assert(failure instanceof PublicError);assert.match(publicError(failure),/received 99, model maximum is 16/);assert.match(publicError(failure),/-32602/);
});

test('upstream errors keep useful text while redacting credentials and inline image data',()=>{
 const failure=rpcFailure({message:'Too many images. Authorization: Bearer mock-token-123; api_key="sk-mock-secret"; access_token=mock-access; Cookie: mock-session; data:image/png;base64,AAAAAA=='});
 assert.match(failure.message,/Too many images/);assert.doesNotMatch(failure.message,/mock-token|sk-mock|mock-access|mock-session|AAAAAA/);
 const long=rpcFailure({message:'Too many images '+'.'.repeat(5000)});assert(long.message.length<1000);assert.match(long.message,/Too many images/);
});

test('structured image-tool failures preserve their upstream input-limit reason without touching files',async()=>{
 await assert.rejects(()=>importImageItem({type:'imageGeneration',status:'failed',failure:{message:'image_input_limit_exceeded: 99 inputs rejected'}},'unused',{} as LocalStore),/image_input_limit_exceeded: 99 inputs rejected/);
});
