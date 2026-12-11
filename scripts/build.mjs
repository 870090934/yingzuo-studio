import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile,cp} from 'node:fs/promises';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {normalizeProjectUrl,normalizeConversationUrl} from '../src/shared/web-task.ts';
import {buildFrozenWorkbench} from './build-frozen-workbench.mjs';
const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
const nativeOnly=process.argv.includes('--native-only');
const version=JSON.parse(await readFile('package.json','utf8')).version;
await mkdir('dist/extension',{recursive:true});await mkdir('dist/native',{recursive:true});
let key;try{key=(await readFile('extension-public-key.txt','utf8')).trim();}catch{const pair=generateKeyPairSync('rsa',{modulusLength:2048});key=pair.publicKey.export({type:'spki',format:'der'}).toString('base64');await writeFile('extension-public-key.txt',key+'\n');}
const id=createHash('sha256').update(Buffer.from(key,'base64')).digest('hex').slice(0,32).replace(/[0-9a-f]/g,x=>String.fromCharCode(97+parseInt(x,16)));
await writeFile('extension-id.txt',id+'\n');await writeFile('dist/extension-id.txt',id+'\n');
const manifest={manifest_version:3,name:'映作 · 人物卡创作工作台',description:'反推、画面结构、色卡、拆解、白模与姿态线稿。勾选参考一键生成，支持 Codex、ChatGPT 网页与 EvoLink API。',version,key,permissions:['storage','unlimitedStorage','alarms','nativeMessaging','activeTab','scripting','downloads'],host_permissions:['http://*/*','https://*/*'],background:{service_worker:'background.js',type:'module'},action:{default_title:'打开映作人物卡工作台'},content_scripts:[{matches:['http://*/*','https://*/*'],js:['content.js'],run_at:'document_idle'},{matches:['https://chatgpt.com/*'],js:['chatgpt.js'],run_at:'document_idle'}],web_accessible_resources:[{resources:['index.html','frontend-entry.js','ui.js','ui.css','next-ui.js','next-ui.css'],matches:['http://*/*','https://*/*']}],options_page:'index.html',content_security_policy:{extension_pages:"script-src 'self'; object-src 'none'"}};
await writeFile('dist/extension/manifest.json',JSON.stringify(manifest,null,2));
if(!nativeOnly){
let webSettings={};try{webSettings=JSON.parse(await readFile('local-web-settings.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
const projectUrl=normalizeProjectUrl(webSettings.chatgptProjectUrl);
const conversationUrl=normalizeConversationUrl(webSettings.chatgptConversationUrl,projectUrl);
await build({entryPoints:['src/background/index.ts'],outfile:'dist/extension/background.js',bundle:true,format:'esm',platform:'browser',target:'chrome120',sourcemap:false,define:{__CHATGPT_PROJECT_URL__:JSON.stringify(projectUrl),__CHATGPT_CONVERSATION_URL__:JSON.stringify(conversationUrl)}});
await build({entryPoints:['src/content/chatgpt.ts'],outfile:'dist/extension/chatgpt.js',bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await build({entryPoints:['src/content/index.ts'],outfile:'dist/extension/content.js',bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await build({entryPoints:['src/ui/main.tsx'],outfile:'dist/extension/ui.js',bundle:true,platform:'browser',target:'chrome120',define:{'process.env.NODE_ENV':'"production"'},minify:true});
await build({entryPoints:['src/ui/next/main.tsx'],outfile:'dist/extension/next-ui.js',bundle:true,platform:'browser',target:'chrome120',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"production"'},minify:true});
const tw=spawnSync(process.execPath,[path.join(root,'node_modules/@tailwindcss/cli/dist/index.mjs'),'-i','src/ui/next/styles/next.css','-o','dist/extension/next-ui.css','--minify'],{windowsHide:true,encoding:'utf8'});
if(tw.status!==0)throw new Error('新版工作台样式编译失败：'+(tw.stderr||tw.stdout));
await build({entryPoints:['src/ui/color-studio/worker.ts'],outfile:'dist/extension/color-worker.js',bundle:true,format:'iife',platform:'browser',target:'chrome120'});
await copyFile('src/ui/index.html','dist/extension/index.html');
await buildFrozenWorkbench('dist/extension');
await cp('src/ui/portrait-look/figures','dist/extension/portrait-look/figures',{recursive:true});
await cp('src/assets/pose-guides','dist/extension/pose-guides',{recursive:true});
await cp('src/assets/visual-effects','dist/extension/visual-effects',{recursive:true});
const referencePacks=[
 {owner:'lighting',library:'lighting',map:'lighting',id:/^LIGHT[0-9]{2}$/},
 {owner:'camera_variation',library:'camera',map:'camera',id:/^CAM[0-9]{2}$/},
 {owner:'image_quality',library:'image-quality',map:'image-quality',id:/^IQ[0-9]{2}$/,thumbnail:true},
 {owner:'photographic_color',library:'photographic-color',map:'photographic-color',id:/^PC_PRE_(PHOTO|ART)_[0-9]{3}$/,thumbnail:true},
];
for(const {owner,library,map,id,thumbnail} of referencePacks){
 const manifest=JSON.parse(await readFile('src/shared/'+map+'-reference-map.json','utf8'));
 const registered=JSON.parse(await readFile('src/shared/parameter-libraries/'+library+'.json','utf8'));
 if(registered.library_id!==owner||manifest.libraryVersion!==(registered.version??registered.schema_version)||
    new Set(manifest.items.map(item=>item.presetId)).size!==registered.presets.length||
    manifest.items.length!==registered.presets.length)throw new Error('专业图例与预设数量或版本不符：'+owner);
 const output='dist/extension/'+owner;
 const sharp=thumbnail?(await import('sharp')).default:undefined;
 await mkdir(sharp?output+'/thumbs':output,{recursive:true});
 await Promise.all(manifest.items.map(async item=>{
  const preset=registered.presets.find(preset=>preset.id===item.presetId);
  if(!preset||!id.test(item.presetId)||preset.name!==item.name||(preset.category!==undefined&&preset.category!==item.category))
    throw new Error('专业图例预设映射无效：'+item.presetId);
  const file=owner+'/'+item.presetId+'.webp',bytes=await readFile('src/assets/'+file);
  if(createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw new Error('专业图例字节校验失败：'+file);
  await writeFile('dist/extension/'+file,bytes);
  if(sharp)await sharp(bytes).resize({width:384,height:384,fit:'inside',withoutEnlargement:true})
    .webp({quality:82}).toFile(output+'/thumbs/'+item.presetId+'.webp');
 }));
}

}
await build({entryPoints:['native/host.ts'],outfile:'dist/native/host.cjs',bundle:true,platform:'node',format:'cjs',target:'node24',external:['sharp']});
await build({entryPoints:['native/director-config-cli.ts'],outfile:'dist/native/director-config.cjs',bundle:true,platform:'node',format:'cjs',target:'node24'});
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
