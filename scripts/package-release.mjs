import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import {zipSync} from 'fflate';
const root=path.resolve(import.meta.dirname,'..');
const version=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version;
const directory=process.argv.slice(2).find(x=>!x.startsWith('--'));
const projectHome=path.resolve('D:/YingzuoStudio');
const migrated=process.platform==='win32' && root.toLowerCase().startsWith(projectHome.toLowerCase()+path.sep);
let outputRoot=path.join(root,'release');
if(migrated){
  const packages=path.join(projectHome,'packages');
  await mkdir(packages,{recursive:true});
  outputRoot=await mkdtemp(path.join(packages,'映作本机更新-'+version+'-'));
}
const archiveOnly=process.argv.includes('--archive-only');
const defaultSource=migrated?path.join(projectHome,'runtime','installed'):path.join(os.homedir(),'Desktop','映作人物卡插件');
const destination=directory?path.resolve(directory):migrated&&!archiveOnly?path.join(outputRoot,'unpacked'):defaultSource;
if(!process.argv.includes('--archive-only')){
await mkdir(destination,{recursive:false});await cp(path.join(root,'dist'),destination,{recursive:true});await mkdir(path.join(destination,'scripts'));
for(const file of ['install-host.ps1','uninstall-host.ps1'])await cp(path.join(root,'scripts',file),path.join(destination,'scripts',file));
const instructions=`映作 · 人物卡创作工作台 ${version}\r\n\r\n本机连接器：双击“安装连接器.cmd”（不需要管理员权限）。\r\n\r\nChrome 加载：\r\n1. 地址栏输入 chrome://extensions\r\n2. 打开右上角“开发者模式”。\r\n3. 点击“加载已解压的扩展程序”，选择下面这个文件夹：\r\n本安装包解压后的 extension 子目录\r\n4. 点击工具栏“映作”图标，进入设置，点“重新检查”。\r\n5. 回到目标网页刷新，再把鼠标放到图片上。\r\n\r\n可在独立工作台上传图片、建立人物卡，以及自定义反推方案和继续创作模板。\r\n\r\n请保留本文件夹：Chrome 直接从 extension 文件夹读取插件。\r\n升级时使用同一文件夹并点击重新加载；不要先卸载扩展，以免清除本地人物卡和作品。\r\n本机已安装 Node.js 24 和 Codex，不需要填写 API Key。\r\n已有安装请参照「本机更新与回退.md」。\r\n`;
await writeFile(path.join(destination,'安装说明.txt'),'\ufeff'+instructions,'utf8');
await writeFile(path.join(destination,'安装连接器.cmd'),'@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\install-host.ps1" -PackageRoot "%~dp0."\r\npause\r\n','ascii');
await cp(path.join(root,'README.md'),path.join(destination,'详细使用说明.md'));
}
const files={};async function collect(dir,prefix=''){for(const entry of await readdir(dir,{withFileTypes:true})){if(entry.isSymbolicLink()||/\.pem$|\.key$|\.pfx$|\.p12$|\.crx$|^\.env(?:\.|$)/i.test(entry.name))continue;const rel=prefix+entry.name;if(entry.isDirectory())await collect(path.join(dir,entry.name),rel+'/');else files[rel]=new Uint8Array(await readFile(path.join(dir,entry.name)));}}
// Package controlled build output, never extra files Chrome or a user added to Desktop.
await collect(path.join(root,'dist'));for(const name of ['install-host.ps1','uninstall-host.ps1'])files['scripts/'+name]=new Uint8Array(await readFile(path.join(root,'scripts',name)));
for(const name of ['安装说明.txt','安装连接器.cmd'])files[name]=new Uint8Array(await readFile(path.join(destination,name)));files['详细使用说明.md']=new Uint8Array(await readFile(path.join(root,'README.md')));
const hash=data=>createHash('sha256').update(data).digest('hex');
const extensionFiles=Object.fromEntries(Object.entries(files).filter(([name])=>name.startsWith('extension/')).map(([name,data])=>[name.slice('extension/'.length),hash(data)]));
const info={version,commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),extensionId:(await readFile(path.join(root,'extension-id.txt'),'utf8')).trim(),nativeHostSha256:hash(files['native/host.cjs']),extensionFiles};
const additions={
 '登录映作文字咨询.cmd':await readFile(path.join(root,'scripts/login-codex-consult.cmd')),
 'build-info.json':Buffer.from(JSON.stringify(info,null,2)+'\n'),
 'scripts/switch-local-extension.ps1':await readFile(path.join(root,'scripts/switch-local-extension.ps1')),
 '本机更新与回退.md':await readFile(path.join(root,'docs/本机更新与回退.md'))
};
for(const [name,action] of [['更新当前映作.cmd','Apply'],['回退当前映作.cmd','Rollback']]){
 additions[name]=Buffer.from('@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\switch-local-extension.ps1" -Action '+action+'\r\nset "result=%errorlevel%"\r\npause\r\nexit /b %result%\r\n','ascii');
}
for(const [name,data] of Object.entries(additions)){
 files[name]=new Uint8Array(data);
 if(!process.argv.includes('--archive-only'))await writeFile(path.join(destination,name),data);
}
await mkdir(outputRoot,{recursive:true});const zip=path.join(outputRoot,`映作人物卡插件-${version}-Windows.zip`);await writeFile(zip,zipSync(files,{level:6}));
console.log(JSON.stringify({folder:destination,extension:path.join(destination,'extension'),zip,files:Object.keys(files).length}));
