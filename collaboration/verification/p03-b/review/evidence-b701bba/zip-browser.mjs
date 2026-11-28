import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [extension, evidence, candidate, cases = './s2-cases.mjs'] = process.argv.slice(2);
assert.ok(extension && evidence && /^[a-f0-9]{40}$/.test(candidate ?? '') &&
  process.env.CHROMIUM_PATH && process.env.PLAYWRIGHT_CORE,
'Usage: node s2-browser.mjs EXTENSION EVIDENCE FIXED_SHA [CASES]; set CHROMIUM_PATH and PLAYWRIGHT_CORE');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const root = await mkdtemp(join(tmpdir(), 'yingzuo-p06-s2-scope-'));
const mount = join(root, 'extension');
await cp(resolve(extension), mount, { recursive: true });
const manifestPath = join(mount, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const extensionId = [...digest(Buffer.from(manifest.key, 'base64')).slice(0, 32)]
  .map(nibble => 'abcdefghijklmnop'[Number.parseInt(nibble, 16)]).join('');
const workerDigest = digest(await readFile(join(mount, manifest.background.service_worker)));
const uiDigest = digest(await readFile(join(mount, 'ui.js')));
const workerFile = 'worker-' + workerDigest.slice(0, 20) + '.js';
await copyFile(join(mount, manifest.background.service_worker), join(mount, workerFile));
manifest.background.service_worker = workerFile; manifest.host_permissions=[]; manifest.content_scripts=[];
manifest.permissions = manifest.permissions.filter(permission => permission !== 'nativeMessaging');
await writeFile(manifestPath, JSON.stringify(manifest));

const report = { candidate, workerDigest, uiDigest, extensionId, externalRequests: [], pageErrors: [], cases: {} };
const browser = await chromium.launchPersistentContext(join(root, 'profile'), {
  executablePath: process.env.CHROMIUM_PATH,
  headless: true, offline: true,
  args: ['--disable-background-networking', '--disable-sync', '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + mount, '--load-extension=' + mount],
});
try {
  report.chromium = browser.browser().version();
  browser.on('page', page => page.on('pageerror', error => report.pageErrors.push(error.message)));
  await browser.route(/^https?:/, route => {
    report.externalRequests.push(new URL(route.request().url()).origin);
    return route.abort();
  });
  const workbenchUrl = 'chrome-extension://' + extensionId + '/index.html?standalone=1';
  async function openWorkbench() {
    const page = await browser.newPage();
    await page.goto(workbenchUrl);
    await page.getByRole('textbox', { name: '创作提示词', exact: true }).first().waitFor({ timeout: 15000 });
    return page;
  }
  const page = await openWorkbench();
  const worker = browser.serviceWorkers().find(entry => entry.url().endsWith('/' + workerFile))
    ?? await browser.waitForEvent('serviceworker', { predicate: entry => entry.url().endsWith('/' + workerFile) });
  const loaded = await page.evaluate(async files => Promise.all(files.map(async file => {
    const raw = await (await fetch(chrome.runtime.getURL(file), { cache: 'no-store' })).arrayBuffer();
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)),
      byte => byte.toString(16).padStart(2, '0')).join('');
  })), [workerFile, 'ui.js']);
  assert.deepEqual(loaded, [workerDigest, uiDigest]);
  assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().permissions.includes('nativeMessaging')), false);
  const rpc = (op, args = {}, tab = page) => tab.evaluate(message => chrome.runtime.sendMessage(message),
    { portraitStudio: 1, op, ...args });
  const okay = async (op, args, tab) => {
    const result = await rpc(op, args, tab);
    assert.equal(result.ok, true, result.error);
    return result.data;
  };
  const target = ({ draftId, scope }) => ({ draftId, scope });
  const binding = view => ({ ...target(view), draftRevision: view.draftRevision });
  const command = (op, args = {}, tab) => okay('draft.target', { request: { op, ...args } }, tab);
  const read = (draft, tab) => command('read', { target: target(draft) }, tab);
  async function records(queries) {
    return worker.evaluate(async queries => {
      const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open('portrait-studio-v1');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        const tx = db.transaction([...new Set(queries.map(query => query.table))], 'readonly');
        return await Promise.all(queries.map(({ table, key }) => new Promise((resolve, reject) => {
          const store = tx.objectStore(table);
          const request = key === undefined ? store.getAll() : store.get(key);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        })));
      } finally { db.close(); }
    }, queries);
  }
  const { verify } = await import(cases);
  await verify({ assert, report, page, worker, openWorkbench, rpc, okay, target, binding, command, read, records });
  assert.deepEqual(report.externalRequests, []);
  assert.deepEqual(report.pageErrors, []);
} catch (error) {
  report.failure = { message: error.message, stack: error.stack?.split('\n').slice(1, 5) };
  throw error;
} finally {
  await writeFile(evidence, JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}

