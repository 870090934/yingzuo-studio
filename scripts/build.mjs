import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile,cp} from 'node:fs/promises';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {normalizeProjectUrl,normalizeConversationUrl} from '../src/shared/web-task.ts';
const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
const nativeOnly=process.argv.includes('--native-only');
const version=JSON.parse(await readFile('package.json','utf8')).version;
await mkdir('dist/extension',{recursive:true});await mkdir('dist/native',{recursive:true});
let key;try{key=(await readFile('extension-public-key.txt','utf8')).trim();}catch{const pair=generateKeyPairSync('rsa',{modulusLength:2048});key=pair.publicKey.export({type:'spki',format:'der'}).toString('base64');await writeFile('extension-public-key.txt',key+'\n');}
const id=createHash('sha256').update(Buffer.from(key,'base64')).digest('hex').slice(0,32).replace(/[0-9a-f]/g,x=>String.fromCharCode(97+parseInt(x,16)));
await writeFile('extension-id.txt',id+'\n');await writeFile('dist/extension-id.txt',id+'\n');
const manifest={manifest_version:3,name:'映作 · 人物卡创作工作台',description:'反推、画面结构、色卡、拆解、白模与姿态线稿。勾选参考一键生成，支持 Codex、ChatGPT 网页与 EvoLink API。',version,key,permissions:['storage','unlimitedStorage','nativeMessaging','activeTab','scripting','downloads'],host_permissions:['http://*/*','https://*/*'],background:{service_worker:'background.js',type:'module'},action:{default_title:'打开映作人物卡工作台'},content_scripts:[{matches:['http://*/*','https://*/*'],js:['content.js'],run_at:'document_idle'},{matches:['https://chatgpt.com/*'],js:['chatgpt.js'],run_at:'document_idle'}],web_accessible_resources:[{resources:['index.html','ui.js','ui.css'],matches:['http://*/*','https://*/*']}],options_page:'index.html',content_security_policy:{extension_pages:"script-src 'self'; object-src 'none'"}};
await writeFile('dist/extension/manifest.json',JSON.stringify(manifest,null,2));
if(!nativeOnly){
let webSettings={};try{webSettings=JSON.parse(await readFile('local-web-settings.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
const projectUrl=normalizeProjectUrl(webSettings.chatgptProjectUrl);
const conversationUrl=normalizeConversationUrl(webSettings.chatgptConversationUrl,projectUrl);
await build({entryPoints:['src/background/index.ts'],outfile:'dist/extension/background.js',bundle:true,format:'esm',platform:'browser',target:'chrome120',sourcemap:false,define:{__CHATGPT_PROJECT_URL__:JSON.stringify(projectUrl),__CHATGPT_CONVERSATION_URL__:JSON.stringify(conversationUrl)}});
await build({entryPoints:['src/content/chatgpt.ts'],outfile:'dist/extension/chatgpt.js',bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await build({entryPoints:['src/content/index.ts'],outfile:'dist/extension/content.js',bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await build({entryPoints:['src/ui/main.tsx'],outfile:'dist/extension/ui.js',bundle:true,platform:'browser',target:'chrome120',define:{'process.env.NODE_ENV':'"production"'},minify:true});
await build({entryPoints:['src/ui/color-studio/worker.ts'],outfile:'dist/extension/color-worker.js',bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await copyFile('src/ui/index.html','dist/extension/index.html');
await cp('src/ui/portrait-look/figures','dist/extension/portrait-look/figures',{recursive:true});
await cp('src/assets/pose-guides','dist/extension/pose-guides',{recursive:true});
await cp('src/assets/visual-effects','dist/extension/visual-effects',{recursive:true});

}
await build({entryPoints:['native/host.ts'],outfile:'dist/native/host.cjs',bundle:true,platform:'node',format:'cjs',target:'node24',external:['sharp']});
const copied=new Set();
async function dependency(name,optional=false){if(copied.has(name))return;const folder=path.join(root,'node_modules',name);let pkg;try{pkg=JSON.parse(await readFile(path.join(folder,'package.json'),'utf8'));}catch(error){if(optional)return;throw error;}copied.add(name);await cp(folder,path.join(root,'dist/native/node_modules',name),{recursive:true});for(const child of Object.keys(pkg.dependencies||{}))await dependency(child);for(const child of Object.keys(pkg.optionalDependencies||{}))await dependency(child,true);}
await dependency('sharp');
await copyFile('extension-id.txt','dist/native/extension-id.txt');
if(process.platform==='win32'){
 const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
 const r=spawnSync(compiler,['/nologo','/target:winexe','/optimize+','/out:'+path.join(root,'dist','native','PortraitStudioHost.exe'),path.join(root,'native','Launcher.cs')],{windowsHide:true,encoding:'utf8'});
 if(r.status!==0)throw new Error('启动器编译失败：'+r.stdout+r.stderr);
}
console.log(`构建完成。固定扩展 ID: ${id}`);
