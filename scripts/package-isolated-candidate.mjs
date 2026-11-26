import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {zipSync, unzipSync} from 'fflate';

const repo = path.resolve(import.meta.dirname, '..');
const base = '3a055f6a107a3521d0fa33ff3f2b60f87009fa1d';
const id = 'njiggaadepdfngcneidcciogcaiacpnc';
const sourceSha = process.argv[2];
const root = path.resolve('D:/YingzuoStudio/candidates');
const digest = data => createHash('sha256').update(data).digest('hex');
const git = args => execFileSync('git', ['-C', repo, ...args], {maxBuffer: 128 * 1024 * 1024, windowsHide: true});
if (process.platform !== 'win32' || !/^[a-f0-9]{40}$/.test(sourceSha ?? '') || git(['rev-parse', sourceSha+'^{commit}']).toString().trim() !== sourceSha) {
  throw Error('请在 Windows 上指定已提交的完整源码 SHA。');
}
const sourceFile = rel => git(['show',sourceSha+':'+rel]);
const packScript = 'scripts/package-isolated-candidate.mjs';
if ((await readFile(path.join(repo,packScript),'utf8')).replaceAll('\r\n','\n') !== sourceFile(packScript).toString('utf8')) {
  throw Error('打包器与源码版本不符，请在指定提交的工作树构建。');
}
async function safeDir(dir, create=false) {
  const parent = path.dirname(dir);
  if (dir !== parent) await safeDir(parent);
  if (create) await mkdir(dir).catch(e => { if (e.code !== 'EEXIST') throw e; });
  const info = await lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink() || (await realpath(dir)).toLowerCase() !== dir.toLowerCase()) throw Error('隔离目录含重定向：'+dir);
}
await safeDir(root,true);
const out = path.join(root,sourceSha);
if (await lstat(out).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;})) throw Error('该源码制品已存在，请校验原件。');
const stage = await mkdtemp(path.join(root,'.stage-'));
const cacheRoot = path.resolve('D:/YingzuoStudio/cache/tmp');
await safeDir(cacheRoot);
const temp = await mkdtemp(path.join(cacheRoot,'candidate-'));
const bridge=path.join(temp,'isolated-candidate-bridge.mjs');
await writeFile(bridge,sourceFile('scripts/isolated-candidate-bridge.mjs'));
const localOps = new Set((
  'state status open.full parameters.list parameters.applyChoices parameters.save '+
  'asset.add asset.get asset.palette asset.update palette.favorite structure.collect draft.save prefs.save '+
  'card.save card.confirm card.trash template.save template.default template.move template.delete '+
  'studio.colors.open studio.colors.sources studio.colors.originals studio.colors.checkAdoption studio.colors.matchesAdoption studio.colors.list studio.colors.save studio.colors.import studio.colors.delete '+
  'portraitLook.open portraitLook.inspect portraitLook.history portraitLook.check portraitLook.dispatch portraitLook.generationPreview storyboard.preview professionalReverse.preview professionalReverse.apply '+
  'backup.export backup.uploadBegin backup.uploadChunk backup.downloadChunk backup.release backup.inspect backup.import '+
  'agent.open agent.read agent.discuss agent.preview agent.confirm agent.check agent.close agent.budget agent.taskPrepare agent.taskStatus agent.taskCancel agent.taskReconcile'
).split(' '));
function replaceOnce(input, needle, replacement) {
  if (input.split(needle).length !== 2) throw Error('候选包装与实际入口不匹配：'+needle);
  return input.replace(needle, ()=>replacement);
}
async function collect(dir, prefix='') {
  const entries = {};
  for (const item of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:1)) {
    const rel = prefix + item.name;
    if (item.isDirectory()) Object.assign(entries,await collect(path.join(dir,item.name),rel+'/'));
    else if (item.isFile()) entries[rel] = new Uint8Array(await readFile(path.join(dir,item.name)));
    else throw Error('发现非普通制品文件：'+rel);
  }
  return entries;
}
async function variant(name, sha, version) {
  const src = path.join(temp,name);
  const archive = unzipSync(git(['archive','--format=zip',sha,'--','src','extension-public-key.txt']));
  for (const [rel,bytes] of Object.entries(archive)) {
    if (rel.endsWith('/')) continue;
    const target=path.resolve(src,rel);
    if (!target.startsWith(src+path.sep)) throw Error('无效源码路径');
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,bytes);
  }
  const extPath = name+'/extension';
  const dest = path.join(temp,'built-'+name);
  await mkdir(dest,{recursive:true});
  const key = (await readFile(path.join(src,'extension-public-key.txt'),'utf8')).trim();
  const actualId=digest(Buffer.from(key,'base64')).slice(0,32).replace(/./g,d=>String.fromCharCode(97+parseInt(d,16)));
  if (id !== actualId) throw Error('扩展 ID 不匹配');
  const worker='workbench-'+name+'-'+sha.slice(0,16);
  const manifest={manifest_version:3,name:'映作 · 隔离验收工作台',version,key,
    permissions:['storage','unlimitedStorage'],background:{service_worker:worker+'.js',type:'module'},
    action:{default_title:'打开映作隔离工作台'},options_page:'index.html',
    content_security_policy:{extension_pages:"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'; connect-src 'self' blob: data:; object-src 'none'; frame-src 'none'"}};
  const isolate={name:'isolated-workbench',setup(b){
    b.onResolve({filter:/^\.\/(native|chatgpt|evolink)$/},args=>path.basename(path.dirname(args.importer))==='background'?{path:bridge}:undefined);
    b.onLoad({filter:/[\\/]src[\\/]background[\\/]index\.ts$/},async args=>{
      let contents=await readFile(args.path,'utf8');
      contents=replaceOnce(contents,'await jobs.recover();','/* Queue remains offline in this build. */');
      const check='if (!candidateOps.has(m.op)) throw Error("隔离候选仅开放本地操作；未提交任务。"); ';
      contents=replaceOnce(contents,'async function handler(m:any,sender:chrome.runtime.MessageSender):Promise<any>{',
        'const candidateOps = new Set('+JSON.stringify([...localOps])+');\nasync function handler(m:any,sender:chrome.runtime.MessageSender):Promise<any>{'+check);
      return {contents,loader:'ts',resolveDir:path.dirname(args.path)};
    });
  }};
  const result=await build({absWorkingDir:src,entryPoints:{[worker]:'src/background/index.ts',ui:'src/ui/main.tsx','color-worker':'src/ui/color-studio/worker.ts'},
    outdir:dest,bundle:true,platform:'browser',format:'esm',target:'chrome120',jsx:'automatic',minify:true,metafile:true,plugins:[isolate],
    nodePaths:[path.join(repo,'node_modules')],define:{'process.env.NODE_ENV':'"production"',__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'}});
  for (const file of Object.keys(result.metafile.inputs)) {
    if (/(?:^|\/)(?:native|tests|collaboration\/verification)\/|src\/background\/(native|chatgpt|evolink)\.ts$|(?:^|\/)(?:fixture|synthetic)(?:[.-]|\/)|src\/ui\/global-creative-agent\/adapter\.ts$/.test(file.replaceAll('\\','/'))) throw Error('隔离构建包含非产品依赖：'+file);
  }
  await writeFile(path.join(dest,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  await cp(path.join(src,'src/ui/index.html'),path.join(dest,'index.html'));
  for(const [from,to] of [['src/ui/portrait-look/figures','portrait-look/figures'],['src/assets/pose-guides','pose-guides'],['src/assets/visual-effects','visual-effects']]) {
    await cp(path.join(src,from),path.join(dest,to),{recursive:true});
  }
  const entries=await collect(dest);
  const zip=zipSync(Object.fromEntries(Object.entries(entries).map(([k,v])=>['extension/'+k,v])),{level:6,mtime:new Date(2020,0,1,12)});
  await writeFile(path.join(stage,name+'.zip'),zip);
  const unpacked=unzipSync(await readFile(path.join(stage,name+'.zip')));
  for (const [rel,bytes] of Object.entries(unpacked)) {
    if (!rel.startsWith('extension/') || !Object.hasOwn(entries,rel.slice(10))) throw Error('ZIP 目录不匹配');
    const file=path.join(stage,name,rel);
    await mkdir(path.dirname(file),{recursive:true});
    await writeFile(file,bytes,{flag:'wx'});
  }
  return {sourceSha:sha,version,zip:name+'.zip',zipSha256:digest(zip),extensionPath:extPath,files:Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,digest(v)]))};
}
const previous=await variant('previous',base,'0.1.67');
const current=await variant('current',sourceSha,'0.1.67.2');
await writeFile(path.join(stage,'hashes.json'),JSON.stringify({schema:1,sourceSha,extensionId:id,variants:{current,previous}},null,2)+'\n');
await writeFile(path.join(stage,'start.ps1'),sourceFile('scripts/start-isolated-workbench.ps1'));
for(const [file,variantName] of [['启动隔离工作台','current'],['回退到隔离旧版','previous']]){
  await writeFile(path.join(stage,file+'.cmd'),'@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" '+variantName+'\r\nif errorlevel 1 pause\r\n');
}
await safeDir(stage);
await rename(stage,out);
console.log(JSON.stringify({directory:out,sourceSha,current:current.zipSha256,previous:previous.zipSha256},null,2));
