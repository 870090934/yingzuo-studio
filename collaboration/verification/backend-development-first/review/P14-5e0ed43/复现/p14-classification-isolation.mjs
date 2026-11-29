import assert from 'node:assert/strict';
import {copyFile,cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {build} from 'esbuild';

const [root,out,revision,ordinary]=process.argv.slice(2);
const stock=path.join(root,'dist','extension'), control=path.join(out,'fixture-controlled');
await mkdir(out,{recursive:true});
await cp(stock,control,{recursive:true,errorOnExist:true,force:false});
const manifest=JSON.parse(await readFile(path.join(control,'manifest.json'),'utf8'));
manifest.permissions=manifest.permissions.filter(x=>x!=='nativeMessaging');
await writeFile(path.join(control,'manifest.json'),JSON.stringify(manifest));
const verification=path.join(root,'collaboration','verification','p03-b','scope','offline-adapter.ts');
const defaultAdapter=path.join(root,'scripts','fixtures','category-reverse-adapter.ts');
const worker=manifest.background.service_worker;
const result=await build({absWorkingDir:root,entryPoints:['src/background/index.ts'],outfile:path.join(control,worker),
 bundle:true,format:'esm',platform:'browser',target:'chrome120',metafile:true,
 define:{__P03_SCENARIO__:JSON.stringify('default'),__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'},
 plugins:[{name:'p14-controlled-categories',setup(builder){
  builder.onResolve({filter:/^\.\/category-reverse-adapter$/},({importer})=>importer.endsWith(path.join('background','index.ts'))?{path:verification}:undefined);
  builder.onResolve({filter:/^\.\/category-reverse-default-adapter$/},()=>({path:defaultAdapter}));
 }}]});
assert.ok(Object.keys(result.metafile.inputs).some(x=>x.endsWith('offline-adapter.ts')));
const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const ui=await hash(path.join(stock,'ui.js'));
assert.equal(await hash(path.join(control,'ui.js')),ui);
assert.equal(await hash(path.join(ordinary,'ui.js')),ui);
for(const [name,extension] of [['control',control],['ordinary',ordinary]]){
 const proof={commit:revision,productExtension:stock,extension,adapter:'offline-synthetic',version:manifest.version,
  productWorker:await hash(path.join(stock,worker)),worker:await hash(path.join(extension,worker)),ui};
 assert.notEqual(proof.productWorker,proof.worker);
 await writeFile(path.join(out,name+'.json'),JSON.stringify(proof,null,2)+'\n');
}
