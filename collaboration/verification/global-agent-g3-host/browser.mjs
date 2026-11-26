import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {basename, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const here = fileURLToPath(new URL('.', import.meta.url));
const target = await mkdtemp(join(tmpdir(), 'yz-g3-local-'));
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const {metafile} = await build({
  entryPoints: [join(here, 'replay.ts')], outfile: join(target, 'replay.js'),
  bundle: true, platform: 'browser', globalName: 'g3Evidence', sourcemap:'inline',metafile:true,
});
const modules=Object.keys(metafile.inputs).map(p=>p.replaceAll('\\','/'));
assert.ok(modules.some(p=>p.endsWith('src/background/jobs.ts')), 'Original queue absent from browser replay');
const externalAdapters=modules.filter(p=>/(^|\/)(native\/|src\/background\/(index|native|chatgpt|evolink)\.ts$)/.test(p));
assert.deepEqual(externalAdapters, [], 'External provider/production host bundled into isolated evidence');
const entry = join(target, 'index.html');
await writeFile(entry, `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; connect-src 'none'; img-src blob: data:"><script src="replay.js"></script>`);
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking']});
try {
  const ctx = await browser.newContext({offline:true, serviceWorkers:'block'});
  const requests = [], sockets = [], pageErrors = [];
  ctx.on('request', req => {if (/^https?:/.test(req.url())) requests.push(req.url());});
  const page = await ctx.newPage();
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('websocket', socket => sockets.push(socket.url()));
  page.on('console', msg => {if (msg.type()==='error') console.error(msg.text());});
  await page.goto(pathToFileURL(entry).href);
  const evidence = await page.evaluate(() => window.g3Evidence.run());
  assert.deepEqual(requests, []);
  assert.deepEqual(sockets, []);
  assert.deepEqual(pageErrors, []);
  const report = {
    browser:browser.version(), runtime:'native IndexedDB / original JobManager / in-process synthetic bridge',
    externalHttpRequests:requests.length, externalWebSockets:sockets.length, pageErrors:pageErrors.length,
    bundledExternalProviders:externalAdapters,normalDevelopmentSession:'not_connected',
    sourceSha256:Object.fromEntries(await Promise.all(['replay.ts','browser.mjs'].map(async file=>[basename(file),createHash('sha256').update(await readFile(join(here,file))).digest('hex')]))),
    ...evidence,
  };
  if(process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
} finally {
  await browser.close();
}

