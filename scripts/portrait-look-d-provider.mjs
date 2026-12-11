// Replay the browser-captured native message through the production service to its CLI boundary.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {LocalStore} from '../native/storage.ts';
import {EvolinkService} from '../native/evolink.ts';

const root=process.argv[2];
const {message,images,output,channelText}=JSON.parse(await readFile(path.join(root,'provider-fixture.json'),'utf8'));
const store=new LocalStore(path.join(root,'native-store'));
await store.init();
const ordered=[];
for(const [index,data] of images.entries()){
 const blob=await store.putImage(Buffer.from(data,'base64'));
 assert.equal(blob.key,message.images[index].key);
}
let request,submissions=0;
const cli={async run(args){
 switch(args[0]){
 case 'upload':{
  const key=createHash('sha256').update(await readFile(args[1])).digest('hex');
  ordered.push(key);
  return {ok:true,state:'done',file_url:'https://fixture.invalid/'+key};
 }
 case 'generate':{
  submissions++;
  request={model:args[args.indexOf('--model')+1],...JSON.parse(await readFile(args[args.indexOf('--input-file')+1],'utf8'))};
  return {ok:true,task_id:'offline-task',status:'processing'};
 }
 case 'tasks':return {ok:true,task_id:'offline-task',status:'completed',results:[{kind:'image',url:'https://fixture.invalid/result'}]};
 case 'download':await writeFile(args[args.indexOf('--output')+1],Buffer.from(output,'base64'));return {ok:true,task_id:'offline-task'};
 default:throw Error('unexpected CLI operation '+args[0]);
 }
}};
const service=new EvolinkService(store,cli,async()=>{throw Error('external transport disabled');});
try{
 await service.initialize();
 const {op,id,...payload}=message;
 assert.equal(op,'evolink.submit');
 await service.submit(payload);
 let result;
 for(let i=0;i<250;i++){
  result=await service.query(payload.jobId);
  if(result.state==='done'||result.state==='failed')break;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 assert.equal(result.state,'done',result.error);
 assert.equal(submissions,1);assert.deepEqual(ordered,payload.images.map(image=>image.key));
 assert.deepEqual(request,{model:payload.options.model,prompt:channelText,size:payload.ratio,image_urls:ordered.map(key=>'https://fixture.invalid/'+key),quality:payload.options.resolution});
 await writeFile(path.join(root,'provider-receipt.json'),JSON.stringify({submissions,request,output:result.outputs[0].key}));
}finally{await service.shutdown();}
