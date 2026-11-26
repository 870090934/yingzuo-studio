import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstat,realpath,readFile,readdir} from 'node:fs/promises';
import {join,resolve,relative,sep} from 'node:path';
import {unzipSync} from 'fflate';

export const hash=b=>createHash('sha256').update(b).digest('hex');
const base=resolve('D:/YingzuoStudio/candidates');
const liveExtension='D:/YingzuoStudio/runtime/installed/extension';
const liveBridge='D:/YingzuoStudio/runtime/portrait-studio/bridge';
const eqPath=(a,b)=>resolve(a).toLowerCase()===resolve(b).toLowerCase();
export async function canonical(path) {
  const actual=await realpath(path);
  assert.ok(eqPath(actual,path),'Expected native path without links: '+path);
  return actual;
}
export async function candidateRoot(root) {
  const path=await canonical(root);
  assert.equal(eqPath(resolve(path,'..'),base),true,'Candidate must be directly under candidates');
  assert.match(relative(base,path),/^[a-f0-9]{40}$/,'Expected fixed 40-character SHA directory');
  return path;
}
async function walk(dir, visit, prefix=''){
  await canonical(dir);
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    const name=prefix+entry.name, path=join(dir,entry.name);
    assert.equal(entry.isSymbolicLink(),false,'Unexpected linked entry '+name);
    if(entry.isDirectory()) await walk(path,visit,name+'/');
    else if(entry.isFile()) await visit(path,name);
    else throw Error('Unexpected non-file entry: '+name);
  }
}
export async function livePrograms() {
  // Only shipped executable/static resources in the two explicit directories. No settings, manifests
  // with local paths, Chrome profiles, rollback metadata, credentials or user-generated media.
  const files={};
  const shellFiles=new Set(['index.html','manifest.json','ui.css','ui.js','background.js','content.js','chatgpt.js','color-worker.js']);
  const sample=/^(portrait-look\/figures|pose-guides|visual-effects)\/[\w./-]+\.(webp|png|svg)$/i;
  await walk(liveExtension,async(path,name)=>{
    if(shellFiles.has(name)||sample.test(name)) files['extension/'+name]=hash(await readFile(path));
  });
  for(const name of ['host.cjs','PortraitStudioHost.exe']){
    const path=await canonical(join(liveBridge,name));
    files['bridge/'+name]=hash(await readFile(path));
  }
  await walk(join(liveBridge,'node_modules'),async(path,name)=>{
    if(/\.(c?js|mjs|node|dll)$/i.test(name)||name.endsWith('/package.json')) files['bridge/node_modules/'+name]=hash(await readFile(path));
  });
  assert.ok(files['extension/manifest.json']&&files['extension/background.js']&&files['extension/ui.js']);
  return {files,digest:hash(JSON.stringify(files)),count:Object.keys(files).length};
}
export async function verifyZip(zip,dir) {
  const bytes=await readFile(await canonical(zip)),inventory={};
  const entries=unzipSync(bytes);
  for(const [name,contents] of Object.entries(entries)){
    assert.ok(name.startsWith('extension/')&&!name.includes('\\')&&!name.includes(':')&&!name.split('/').includes('..'),name);
    if(name.endsWith('/'))continue;
    inventory[name.slice(10)]=hash(contents);
  }
  assert.ok(inventory['manifest.json']&&inventory['ui.js']);
  const onDisk={};
  await walk(dir,async(path,name)=>{
    onDisk[name]=hash(await readFile(path));
  });
  assert.deepEqual(onDisk,inventory,'Installed program differs from the ZIP');
  const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
  assert.match(manifest.background?.service_worker??'',/^[\w.-]+\.js$/);
  assert.ok(inventory[manifest.background.service_worker]);
  assert.ok(!manifest.permissions?.includes('nativeMessaging'),'Isolated build still allows native messaging');
  assert.equal(manifest.host_permissions?.length??0,0);
  assert.equal(manifest.optional_host_permissions?.length??0,0);
  assert.equal(manifest.content_scripts?.length??0,0);
  const id=hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/[a-f0-9]/g,n=>'abcdefghijklmnop'[parseInt(n,16)]);
  return {zipHash:hash(bytes),inventory,id,manifestVersion:manifest.version};
}
export async function safeChild(root,child,create=false) {
  const target=resolve(root,child),rel=relative(root,target);
  assert.ok(rel && !rel.startsWith('..')&&!rel.includes(':')&&!rel.startsWith(sep));
  let existing=target;
  while(create){
    try{await lstat(existing);break;}catch(e){if(e.code!=='ENOENT')throw e;existing=resolve(existing,'..');}
  }
  await canonical(existing);
  return target;
}
