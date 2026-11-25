import {build} from 'esbuild';
import {spawn} from 'node:child_process';
import {access,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve as resolvePath} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';

const candidates=[process.env.BROWSER_BIN,process.env['ProgramFiles(x86)']&&join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),
 process.env.ProgramFiles&&join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),'/usr/bin/chromium','/usr/bin/google-chrome'].filter(Boolean);
let binary;
for(const path of candidates){try{await access(path);binary=path;break;}catch{}}
if(!binary)throw Error('请用 BROWSER_BIN 指定 Chromium 可执行文件');
const bundle=await build({entryPoints:['tests/portrait-look-browser.fixture.ts'],bundle:true,format:'esm',write:false,logLevel:'silent'});
const profile=await mkdtemp(join(tmpdir(),'yingzuo-look-A-'));
const {promise,resolve,reject}=Promise.withResolvers();
const server=createServer(async(req,res)=>{
 if(req.url==='/suite.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents);return;}
 if(req.url==='/result'&&req.method==='POST'){
  const chunks=[];for await (const chunk of req)chunks.push(chunk);
  const data=JSON.parse(Buffer.concat(chunks));res.end('ok');if(data.error)reject(Error(data.error));else resolve(data);return;
 }
 res.setHeader('Content-Type','text/html');res.end(`<script type="module">
 import {run} from '/suite.js';
 const result=await run().catch(e=>({error:e.stack}));
 await fetch('/result',{method:'POST',body:JSON.stringify(result)});
 </script>`);
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const browser=spawn(binary,['--headless','--disable-gpu','--no-first-run','--disable-extensions','--disable-background-networking',
 '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port],{stdio:'ignore',windowsHide:true});
const closed=once(browser,'close');
const timer=setTimeout(()=>reject(Error('浏览器验收超时')),45000);
try{console.log(JSON.stringify(await promise,null,2));}
finally{
 clearTimeout(timer);browser.kill();await Promise.race([closed,delay(3000)]);server.closeAllConnections();server.close();
 if(dirname(resolvePath(profile))!==resolvePath(tmpdir())||!basename(profile).startsWith('yingzuo-look-A-'))throw Error('测试资料路径异常');
 await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250}).catch(e=>console.warn('临时测试资料保留在',profile,e.code));
}
