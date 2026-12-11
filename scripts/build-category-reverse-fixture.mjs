import {build} from 'esbuild';
import {cp,lstat,mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),base=path.join(root,'dist','extension');
if(!process.argv[2])throw Error('请指定一个尚不存在的测试副本目录');
const dest=path.resolve(process.argv[2]),parent=await realpath(path.dirname(dest));
const relative=path.relative(await realpath(base),path.join(parent,path.basename(dest)));
if(!relative||(!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative)))throw Error('请使用正式构建以外的独立目录');
try{await lstat(dest);throw Error('测试副本目录已存在');}catch(error){if(error.code!=='ENOENT')throw error;}
const scenario=(process.argv[3]??'--scenario=default').replace(/^--scenario=/,'');
if(!['default','retry-fails','pending-cancel'].includes(scenario))throw Error('未知本地测试情形');
await mkdir(dest);await cp(base,dest,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(dest,'manifest.json'),'utf8'));
manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
await writeFile(path.join(dest,'manifest.json'),JSON.stringify(manifest,null,2));
await build({entryPoints:[path.join(root,'src/background/index.ts')],outfile:path.join(dest,manifest.background.service_worker),
 bundle:true,format:'esm',platform:'browser',target:'chrome120',define:{__P03_SCENARIO__:JSON.stringify(scenario),__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'},
 plugins:[{name:'isolated-category-channel',setup(builder){builder.onResolve({filter:/^\.\/category-reverse-adapter$/},()=>({path:path.join(root,'scripts/fixtures/category-reverse-adapter.ts')}));}}]});
console.log('隔离分类通道测试副本 '+dest);
