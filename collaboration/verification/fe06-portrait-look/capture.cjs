/* Local transport for the copy of the extension used by the browser test. */
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const sharp=require('sharp');

async function enableLocalCapture(extension){
  const fixture=await sharp({
    create:{width:48,height:64,channels:3,background:'#596778'},
  }).png().toBuffer();
  const output={key:createHash('sha256').update(fixture).digest('hex'),mime:'image/png',size:fixture.length};
  const manifestPath=path.join(extension,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
  const background='./'+manifest.background.service_worker;
  manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
  manifest.host_permissions=[];
  manifest.content_scripts=[];
  manifest.background.service_worker='fe06-capture-worker.js';
  await fs.writeFile(manifestPath,JSON.stringify(manifest));
  await fs.writeFile(path.join(extension,'fe06-capture-worker.js'),`
    import './fe06-capture-transport.js';
    import ${JSON.stringify(background)};
  `);
  await fs.writeFile(path.join(extension,'fe06-capture-transport.js'),`
    const output=${JSON.stringify(output)};
    const outputBytes=${JSON.stringify(fixture.toString('base64'))};
    const uploaded=new Map();
    const tasks=new Map();
    globalThis.fe06Captures=[];
    chrome.runtime.connectNative=(host)=>{
      if(host!=='com.portrait_studio.codex')throw new Error('Unexpected test transport host');
      const messages=new Set();
      const handle=request=>{
        switch(request.op){
          case 'status': return {loggedIn:true,version:'FE06 local capture',protocol:1};
          case 'upload': {
            const received=(uploaded.get(request.key)??0)+atob(request.data).length;
            if(received!==request.offset+atob(request.data).length)throw new Error('Capture upload offset mismatch');
            uploaded.set(request.key,received);
            return {received,complete:received===request.total};
          }
          case 'submit': {
            if(request.kind!=='generate')throw new Error('Capture accepts only generation requests');
            if(request.images.some(image=>!uploaded.has(image.key)))throw new Error('Reference not uploaded');
            globalThis.fe06Captures.push(request);
            const task={id:request.jobId,kind:'generate',state:'done',stage:'本地捕获通道 · 固定样图',createdAt:Date.now(),outputs:[output]};
            tasks.set(request.jobId,task);
            return task;
          }
          case 'query': {
            if(!tasks.has(request.jobId))throw new Error('Unknown local capture task');
            return tasks.get(request.jobId);
          }
          case 'download': {
            if(request.key!==output.key)throw new Error('Unknown local fixture');
            const end=Math.min(output.size,request.offset+request.length);
            return {data:btoa(atob(outputBytes).slice(request.offset,end)),total:output.size,mime:output.mime,nextOffset:end};
          }
          default: throw new Error('Unexpected capture operation: '+request.op);
        }
      };
      return {
        onMessage:{addListener:listener=>messages.add(listener)},
        onDisconnect:{addListener(){}},
        postMessage(request){
          queueMicrotask(()=>{
            let response;
            try{response={id:request.id,ok:true,data:handle(request)};}
            catch(error){response={id:request.id,ok:false,error:error.message};}
            for(const listener of messages)listener(response);
          });
        },
      };
    };
  `);
  return output;
}

module.exports={enableLocalCapture};
