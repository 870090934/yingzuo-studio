import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {copyFile,cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';

const source = resolve(import.meta.dirname,'../src/ui/frontend-first');
const frozen = join(source,'frozen');

export async function buildFrozenWorkbench(extension) {
  const output = join(extension,'workbench-v2');
  const manifest = JSON.parse(await readFile(join(frozen,'PREVIEW_SHA256.json'),'utf8'));
  await mkdir(output,{recursive:true});
  for (const [name,expected] of Object.entries(manifest.files)) {
    const input = await readFile(join(frozen,name));
    if (createHash('sha256').update(input).digest('hex') !== expected) {
      throw new Error('验收版文件校验不一致：' + name);
    }
    if (name === 'index.html' || (!name.startsWith('reference/') && name !== 'workbench.js' && !name.endsWith('.css'))) continue;
    const target = join(output,name);
    await mkdir(dirname(target),{recursive:true});
    await copyFile(join(frozen,name),target);
  }
  const html = await readFile(join(frozen,'index.html'),'utf8');
  const withHost = html.replace('</head>', '  <link rel="stylesheet" href="host.css">\n  <script src="host.js" defer></script>\n  <link rel="stylesheet" href="live-poseware.css">\n  <script src="live-poseware.js" defer></script>\n  <script src="live-catalogue.js" defer></script>\n  <script src="live-prompt.js" defer></script>\n  <link rel="stylesheet" href="live-professional.css">\n  <script src="live-professional.js" defer></script>\n</head>');
  await writeFile(join(output,'index.html'),withHost);
  for (const file of ['host.css','host.js','live-catalogue.js','live-prompt.js','live-professional.css','live-professional.js','live-poseware.css','live-poseware.js']) await copyFile(join(source,file),join(output,file));
  await cp(resolve(source,'../../assets/poseware-catalogue'),join(output,'poseware-catalogue'),{recursive:true});
  await build({
    entryPoints:[join(source,'../frontend-entry.js')],
    outfile:join(extension,'frontend-entry.js'),
    bundle:true,format:'iife',platform:'browser',target:'chrome120',
  });
}
