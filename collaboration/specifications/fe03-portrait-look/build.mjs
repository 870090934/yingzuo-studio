import {mkdir, copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const here=fileURLToPath(new URL('.',import.meta.url));
const destination=resolve(process.argv[2]??join(tmpdir(),'yingzuo-fe03-demo'));
await mkdir(destination,{recursive:true});
await Promise.all([
  copyFile(join(here,'index.html'),join(destination,'index.html')),
  copyFile(join(here,'styles.css'),join(destination,'styles.css')),
  build({
    entryPoints:[join(here,'src/demo.tsx')],outfile:join(destination,'demo.js'),
    bundle:true,format:'iife',jsx:'automatic',target:'chrome120',
    define:{'process.env.NODE_ENV':'"production"'}
  })
]);
console.log(join(destination,'index.html'));
