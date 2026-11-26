import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {unzipSync} from 'fflate';
const root=resolve(process.argv[2]);
const sha=data=>createHash('sha256').update(data).digest('hex');
const manifest=JSON.parse(await readFile(join(root,'hashes.json'),'utf8'));
const pinned=new Map([
  ['7795a5a0dd5a7b531ec9971faa7b76f69da89e90','82027ddf023afc84a122e626fbc45756535db078de6cc4bd0cb5d7c44b14daa1'],
  ['3bb98a674f203e473263c106b21556e8da29896f','ecdb9f728d7a5a6e8c9501636b6ab7a07d7fed006e42c44d6eac52b614acf466'],
]);
assert.ok(pinned.has(manifest.sourceSha));
async function files(folder,prefix=''){
  const rows=[];
  for(const item of await readdir(folder,{withFileTypes:true})){
    const name=prefix+item.name;
    if(item.isDirectory())rows.push(...await files(join(folder,item.name),name+'/'));
    else{assert.ok(item.isFile());rows.push(name);}
  }
  return rows.sort();
}
const variants=[];
for(const key of ['previous','current']){
  const v=manifest.variants[key],zip=await readFile(join(root,v.zip)),folder=join(root,v.extensionPath);
  assert.equal(sha(zip),v.zipSha256);
  if(key==='current')assert.equal(sha(zip),pinned.get(manifest.sourceSha));
  const zipped=unzipSync(zip),all=Object.keys(zipped).filter(x=>!x.endsWith('/')).sort();
  const names=await files(folder);
  assert.deepEqual(names,Object.keys(v.files).sort());
  const prefix=all.includes('extension/manifest.json')?'extension/':'';
  assert.deepEqual(all,names.map(name=>prefix+name));
  for(const name of names){
    assert.equal(sha(await readFile(join(folder,name))),v.files[name],name);
    assert.equal(sha(zipped[prefix+name]),v.files[name],name);
  }
  const m=JSON.parse(await readFile(join(folder,'manifest.json'),'utf8'));
  assert.equal(m.version,v.version);
  variants.push({variant:key,sourceSha:v.sourceSha,version:m.version,files:names.length,zipSha256:sha(zip),serviceWorker:m.background.service_worker});
}
console.log(JSON.stringify({extensionId:manifest.extensionId,variants},null,2));
