// Explicit opt-in live probe. Never included in installation or ordinary tests.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';import {randomUUID} from 'node:crypto';
import {LocalStore} from '../native/storage.ts';
import {EvolinkService,EvolinkCli} from '../native/evolink.ts';
import {DEFAULT_EVOLINK,EVOLINK_MODELS,evolinkOptions} from '../src/shared/evolink.ts';
const modelIndex=process.argv.indexOf('--model'),requestedModel=modelIndex<0?undefined:process.argv[modelIndex+1];
const model=EVOLINK_MODELS.find(m=>m.id===(requestedModel??DEFAULT_EVOLINK.model));if(!model)throw Error('Unsupported probe model');
const options=evolinkOptions({...DEFAULT_EVOLINK,model:model.id,resolution:model.resolutions[0],quality:model.id==='gpt-image-2'?'low':'medium'});
const root=path.resolve(`release/evolink-probe${requestedModel?`-${model.id}`:''}`),marker=path.join(root,'verification.json');await mkdir(root,{recursive:true});
const cli=new EvolinkCli(),connection=await cli.status();console.log(JSON.stringify({connection}));if(!connection.connected)process.exit(1);
const store=new LocalStore(path.join(root,'data'));await store.init();const service=new EvolinkService(store,cli);await service.initialize();
let record;try{record=JSON.parse(await readFile(marker,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(!record){
 if(!process.argv.includes('--submit'))throw Error('Pass --submit only to explicitly create the one paid verification task.');
 const refs=JSON.parse(await readFile('src/ui/web-check-images.json','utf8')),images=[];
 for(const key of ['blue','orange']){const item=await store.putImage(Buffer.from(refs[key].replace(/^data:[^,]+,/,''),'base64'));images.push({key:item.key,role:'source'});}
 record={id:randomUUID(),model:model.id,options,startedAt:new Date().toISOString()};await writeFile(marker,JSON.stringify(record,null,2));
 await service.submit({jobId:record.id,kind:'generate',prompt:'生成一张 4:3 横幅静物摄影：左侧是第1张参考图的蓝色立方体，右侧是第2张参考图的橙色球体，摆在浅灰色桌面上，柔和的棚拍光影，单张画面，无文字。',images,ratio:'4:3',options});
}
let last='',job;
for(let i=0;i<300;i++){
 job=await service.query(record.id,i===0);const label=job.state+':'+job.stage;if(label!==last){console.log(JSON.stringify({id:job.id,state:job.state,stage:job.stage,receipt:job.evolinkReceipt,error:job.error}));last=label;}
 if(['done','failed','cancelled','interrupted'].includes(job.state))break;
 await new Promise(r=>setTimeout(r,2000));
}
if(job?.state==='done'){
 const bytes=await readFile(store.assetPath(job.outputs[0].key));const result=path.join(root,'EvoLink双图生图验证.png');await writeFile(result,bytes);
 record={...record,finishedAt:new Date().toISOString(),state:job.state,receipt:job.evolinkReceipt,outputs:job.outputs,result};
}else record={...record,state:job?.state,error:job?.error,receipt:job?.evolinkReceipt};
await writeFile(marker,JSON.stringify(record,null,2));console.log(JSON.stringify(record));await service.shutdown();if(job?.state!=='done')process.exitCode=1;
