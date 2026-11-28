// Reproduce the existing storyboard RPC's identity boundary in a fresh Chromium profile.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [extension, evidence, mode] = process.argv.slice(2);
assert.ok(extension && evidence && process.env.CHROMIUM_PATH && process.env.PLAYWRIGHT_CORE,
  'Usage: node p08-readonly.mjs EXTENSION EVIDENCE; set CHROMIUM_PATH and PLAYWRIGHT_CORE');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const root = await mkdtemp(join(tmpdir(), 'p06-s1-p08-'));
const mount = join(root, 'extension');
await cp(resolve(extension), mount, { recursive: true });
const manifestPath = join(mount, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const extensionId = [...sha256(Buffer.from(manifest.key, 'base64')).slice(0, 32)]
  .map(nibble => 'abcdefghijklmnop'[Number.parseInt(nibble, 16)]).join('');
const workerFile = manifest.background.service_worker;
const workerDigest = sha256(await readFile(join(mount, workerFile)));
const uiDigest = sha256(await readFile(join(mount, 'ui.js')));
manifest.permissions = manifest.permissions.filter(permission => permission !== 'nativeMessaging');
manifest.background.service_worker = 'worker-' + workerDigest.slice(0, 20) + '.js';
await copyFile(join(mount, workerFile), join(mount, manifest.background.service_worker));
await writeFile(manifestPath, JSON.stringify(manifest));
const outbound = [];
const pageErrors = [];
const context = await chromium.launchPersistentContext(join(root, 'profile'), {
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ['--disable-background-networking', '--disable-sync', '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + mount, '--load-extension=' + mount],
});
try {
  await context.route(/^https?:/, route => {
    outbound.push(new URL(route.request().url()).origin);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('chrome-extension://' + extensionId + '/index.html?standalone=1');
  await page.getByRole('textbox', { name: '创作提示词', exact: true }).first().waitFor({ timeout: 15000 });
  const worker = context.serviceWorkers().find(entry => entry.url().endsWith('/' + manifest.background.service_worker))
    ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
  assert.ok(worker.url().endsWith('/' + manifest.background.service_worker));
  const actualUi = await page.evaluate(async () => {
    const bytes = await (await fetch(chrome.runtime.getURL('ui.js'), { cache: 'no-store' })).arrayBuffer();
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      value => value.toString(16).padStart(2, '0')).join('');
  });
  assert.equal(actualUi, uiDigest);
  const rpc = (op, args = {}) => page.evaluate(([op, args]) =>
    chrome.runtime.sendMessage({ portraitStudio: 1, op, ...args }), [op, args]);
  const ok = async (op, args) => {
    const result = await rpc(op, args);
    assert.equal(result.ok, true, result.error);
    return result.data;
  };
  const shot = (id, camera) => ({ id, camera, purpose: '记录镜头', performance: '', focus: '',
    continuity: '', exceptions: {}, omit: [] });
  const shots = [shot('shot-a', '近景'), shot('shot-b', '半身'), shot('shot-c', '远景')];
  const priorPlan = { schema: 1, id: 'plan-fixture', revision: 3,
    brief: { name: '合成计划', theme: '只读定位核验', ratioLocked: false, facts: {} }, shots };
  const currentPlan = { ...priorPlan, revision: 4, shots: [shots[2], shots[1], shots[0]] };
  const original = await ok('state');
  const seeded = await ok('draft.save', {
    ...original.draft, storyboard: currentPlan, batch: 'series', expectedDraft: original.draft,
  });
  assert.equal(seeded.saved, true);
  const before = await ok('state');
  assert.equal(before.draft.storyboard.revision, 4);

  const preview = storyboard => rpc('storyboard.preview', { request: {
    kind: 'generate', operation: 'create', provider: 'codex', mode: 'prompt', batch: 'series',
    prompt: '本机合成，只测试镜头定位', storyboardShotIds: ['shot-c'],
    inputs: { recipe: true, identity: false, source: false, decompose: false, white: false },
    storyboard,
  } });
  const current = await preview(currentPlan);
  const prior = await preview(priorPlan);
  const invalid = await preview({ ...currentPlan, revision: 0 });
  assert.equal(current.ok, true, current.error);
  assert.equal(prior.ok, true, prior.error);
  assert.equal(invalid.ok, false);
  assert.deepEqual(current.data.map(row => [row.shotId, row.position]), [['shot-c', 1]]);
  assert.deepEqual(prior.data.map(row => [row.shotId, row.position]), [['shot-c', 3]]);
  assert.ok(current.data.every(row => !Object.hasOwn(row, 'planRevision')));
  const after = await ok('state');
  for (const key of ['draft', 'assets', 'jobs', 'creations']) assert.deepEqual(after[key], before[key], key);
  const stages = ['--s1', '--s1-revised', '--s1-buffers', '--s1-rollback', '--s1-selection', '--s1-ingress', '--s1-reopened'];
  const stage = stages.indexOf(mode);
  const s1 = stage >= 0 ? await (await import('./s1-target-probe.mjs')).probeS1({
    ok, rpc, context, page, worker, currentPlan, priorPlan, revised: stage >= 1, buffers: stage >= 2,
    rollback: stage >= 3, selection: stage >= 4, ingress: stage >= 5, reopened: stage >= 6,
  }) : undefined;
  assert.deepEqual(outbound, []);
  assert.deepEqual(pageErrors, []);
  await writeFile(evidence, JSON.stringify({
    exercise: 'existing standalone workbench RPC, synthetic fixture',
    chromium: context.browser().version(), workerDigest, uiDigest, extensionId,
    heldPlan: { id: after.draft.storyboard.id, revision: after.draft.storyboard.revision },
    currentPreview: current.data.map(({ shotId, position }) => ({ shotId, position })),
    suppliedOldPlanPreview: prior.data.map(({ shotId, position }) => ({ shotId, position })),
    revisionZeroRejected: !invalid.ok,
    unchanged: ['draft', 'assets', 'jobs', 'creations'],
    externalRequestCount: outbound.length, pageErrorCount: pageErrors.length,
    ...(s1 ? { s1 } : {}),
  }, null, 2) + '\n');
} finally {
  await context.close();
}
