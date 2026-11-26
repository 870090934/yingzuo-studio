import {build} from 'esbuild';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export async function buildDemo(output,{entry=new URL('./demo.tsx',import.meta.url),title='映作 · G2 隔离事务',verifyInputs}={}){
  await mkdir(output,{recursive:true});
  const bundled=await build({entryPoints:[fileURLToPath(entry)],bundle:true,
    outfile:join(output,'demo.js'),platform:'browser',format:'iife',minify:true,metafile:Boolean(verifyInputs)});
  if(verifyInputs)verifyInputs(Object.keys(bundled.metafile.inputs));
  const index=join(output,'index.html');
  await writeFile(index,`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>${title}</title><link rel="stylesheet" href="demo.css"><script defer src="demo.js"></script>
</head><body><div id="root"></div></body></html>`);
  return index;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const output=process.argv[2]?resolve(process.argv[2]):await mkdtemp(join(tmpdir(),'yingzuo-ga-g2-'));
  console.log(await buildDemo(output));
}
