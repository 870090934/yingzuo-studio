import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {cp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve, dirname, basename} from 'node:path';

const [sourcePath, outputPath] = process.argv.slice(2);
const source = resolve(sourcePath), out = resolve(outputPath);
assert.match(out, /^D:\\YingzuoStudio\\verification\\full-experience-fe\\unified-p06-host-[^\\]+\\extension$/i);
await mkdir(out, {recursive:false});
await cp(join(source, 'dist/extension'), out, {recursive:true});
const manifestPath = join(out, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
manifest.permissions = ['storage','unlimitedStorage'];
delete manifest.host_permissions;
delete manifest.content_scripts;
delete manifest.web_accessible_resources;
manifest.content_security_policy = {extension_pages:"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'"};
await writeFile(manifestPath, JSON.stringify(manifest));
const {build} = createRequire(join(source,'package.json'))('esbuild');
const used = new Set();
await build({absWorkingDir:source, entryPoints:['src/background/index.ts'], outfile:join(out,manifest.background.service_worker), bundle:true, platform:'browser', format:'esm', target:'chrome120', define:{__CHATGPT_PROJECT_URL__:'""',__CHATGPT_CONVERSATION_URL__:'""'}, plugins:[{
  name:'existing-offline-bridges', setup(builder) {
    builder.onResolve({filter:/^\.\/(native|chatgpt|evolink|category-reverse-adapter)$/}, args=>{
      if (basename(dirname(args.importer)) !== 'background') return;
      const name = args.path.slice(2);
      used.add(name);
      return {path:join(source, name === 'category-reverse-adapter' ? 'scripts/fixtures/category-reverse-adapter.ts' : 'scripts/isolated-candidate-bridge.mjs')};
    });
  }
}]});
assert.deepEqual([...used].sort(), ['category-reverse-adapter','chatgpt','evolink','native']);
