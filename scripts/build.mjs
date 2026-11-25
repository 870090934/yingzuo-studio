import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile,cp} from 'node:fs/promises';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {normalizeProjectUrl,normalizeConversationUrl} from '../src/shared/web-task.ts';
const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
const nativeOnly=process.argv.includes('--native-only');
const releaseOutputIndex=process.argv.indexOf('--release-output');
const release=releaseOutputIndex!==-1;
if(release&&(!process.argv[releaseOutputIndex+1]||nativeOnly))throw new Error('--release-output 需要完整构建的输出目录。');
const output=release?path.resolve(process.argv[releaseOutputIndex+1]):'dist';
const extension=path.join(output,'extension'),native=path.join(output,'native');
const version=JSON.parse(await readFile('package.json','utf8')).version;
await mkdir(extension,{recursive:true});await mkdir(native,{recursive:true});
let key;try{key=(await readFile('extension-public-key.txt','utf8')).trim();}catch(error){if(release||error.code!=='ENOENT')throw error;const pair=generateKeyPairSync('rsa',{modulusLength:2048});key=pair.publicKey.export({type:'spki',format:'der'}).toString('base64');await writeFile('extension-public-key.txt',key+'\n');}
const id=createHash('sha256').update(Buffer.from(key,'base64')).digest('hex').slice(0,32).replace(/[0-9a-f]/g,x=>String.fromCharCode(97+parseInt(x,16)));
const savedId=await readFile('extension-id.txt','utf8').catch(error=>{if(error.code!=='ENOENT')throw error;return '';});
if(savedId.trim()!==id){if(release)throw new Error('发布公钥与固定扩展 ID 不匹配。');await writeFile('extension-id.txt',id+'\n');}
await writeFile(path.join(output,'extension-id.txt'),id+'\n');
const manifest={manifest_version:3,name:'映作 · 人物卡创作工作台',description:'反推、画面结构、色卡、拆解、白模与姿态线稿。勾选参考一键生成，支持 Codex、ChatGPT 网页与 EvoLink API。',version,key,permissions:['storage','unlimitedStorage','nativeMessaging','activeTab','scripting','downloads'],host_permissions:['http://*/*','https://*/*'],background:{service_worker:'background.js',type:'module'},action:{default_title:'打开映作人物卡工作台'},content_scripts:[{matches:['http://*/*','https://*/*'],js:['content.js'],run_at:'document_idle'},{matches:['https://chatgpt.com/*'],js:['chatgpt.js'],run_at:'document_idle'}],web_accessible_resources:[{resources:['index.html','ui.js','ui.css'],matches:['http://*/*','https://*/*']}],options_page:'index.html',content_security_policy:{extension_pages:"script-src 'self'; object-src 'none'"}};
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest,null,2));
if(!nativeOnly){
let webSettings={};if(!release){try{webSettings=JSON.parse(await readFile('local-web-settings.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}}
const projectUrl=normalizeProjectUrl(webSettings.chatgptProjectUrl);
const conversationUrl=normalizeConversationUrl(webSettings.chatgptConversationUrl,projectUrl);
await build({entryPoints:['src/background/index.ts'],outfile:path.join(extension,'background.js'),bundle:true,format:'esm',platform:'browser',target:'chrome120',sourcemap:false,define:{__CHATGPT_PROJECT_URL__:JSON.stringify(projectUrl),__CHATGPT_CONVERSATION_URL__:JSON.stringify(conversationUrl)}});
await build({entryPoints:['src/content/chatgpt.ts'],outfile:path.join(extension,'chatgpt.js'),bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await build({entryPoints:['src/content/index.ts'],outfile:path.join(extension,'content.js'),bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await build({entryPoints:['src/ui/main.tsx'],outfile:path.join(extension,'ui.js'),bundle:true,platform:'browser',target:'chrome120',define:{'process.env.NODE_ENV':'"production"'},minify:true});
await build({entryPoints:['src/ui/color-studio/worker.ts'],outfile:path.join(extension,'color-worker.js'),bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await copyFile('src/ui/index.html',path.join(extension,'index.html'));

}
await build({entryPoints:['native/host.ts'],outfile:path.join(native,'host.cjs'),bundle:true,platform:'node',format:'cjs',target:'node24',external:['sharp']});
const copied=new Set();
async function dependency(name,optional=false){if(copied.has(name))return;const folder=path.join(root,'node_modules',name);let pkg;try{pkg=JSON.parse(await readFile(path.join(folder,'package.json'),'utf8'));}catch(error){if(optional&&error.code==='ENOENT')return;throw error;}copied.add(name);await cp(folder,path.join(native,'node_modules',name),{recursive:true});for(const child of Object.keys(pkg.dependencies||{}))await dependency(child);for(const child of Object.keys(pkg.optionalDependencies||{}))await dependency(child,true);}
await dependency('sharp');
await writeFile(path.join(native,'extension-id.txt'),id+'\n');
if(process.platform==='win32'){
 const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
 const r=spawnSync(compiler,['/nologo','/target:winexe','/optimize+','/out:'+path.resolve(native,'PortraitStudioHost.exe'),path.join(root,'native','Launcher.cs')],{windowsHide:true,encoding:'utf8'});
 if(r.status!==0)throw new Error('启动器编译失败：'+(r.error?.message||r.stdout+r.stderr));
}
console.log(`构建完成。固定扩展 ID: ${id}`);
