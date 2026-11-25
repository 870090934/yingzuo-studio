import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';

const root = path.resolve(import.meta.dirname, '..');
const [destinationArgument, mode] = process.argv.slice(2);
if (!destinationArgument || destinationArgument.startsWith('--') || (mode && mode !== '--stage-only') || process.argv.length > 4) {
  throw new Error('用法：node scripts/package-release.mjs <新的输出目录> [--stage-only]');
}
if (process.platform !== 'win32' || process.arch !== 'x64' || !process.version.startsWith('v24.')) {
  throw new Error('Windows 内测包需要在 Windows x64 上使用 x64 Node.js 24 构建。');
}
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
if (git('status', '--porcelain', '--untracked-files=all')) {
  throw new Error('从干净的固定提交构建发布包。请勿使用含未提交修改的工作树。');
}
const commit = git('rev-parse', 'HEAD');
const manifestId = (await readFile(path.join(root, 'extension-id.txt'), 'utf8')).trim();
const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
if (lock.version !== version || lock.packages[''].version !== version) throw new Error('锁文件版本与项目版本不一致。');

const destination = path.resolve(destinationArgument);
const tempRoot = path.resolve(os.tmpdir());
const buildOutput = await mkdtemp(path.join(tempRoot, 'yingzuo-release-build-'));
const files = new Map();
const add = async (target, source) => files.set(target, await readFile(source));

async function addNativeDependencies(directory, relative = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const source = path.join(directory, entry.name);
    const target = relative + entry.name;
    if (entry.isSymbolicLink()) throw new Error('原生依赖包含符号链接：' + target);
    if (entry.isDirectory()) await addNativeDependencies(source, target + '/');
    if (entry.isFile()) await add('dist/native/node_modules/' + target, source);
  }
}

try {
  execFileSync(process.execPath, ['scripts/build.mjs', '--release-output', buildOutput], {
    cwd: root, stdio: 'inherit', windowsHide: true
  });
  const extensionFiles = ['background.js', 'chatgpt.js', 'color-worker.js', 'content.js', 'index.html', 'manifest.json', 'ui.css', 'ui.js'];
  for (const name of extensionFiles) await add('dist/extension/' + name, path.join(buildOutput, 'extension', name));
  for (const name of ['extension-id.txt', 'host.cjs', 'PortraitStudioHost.exe']) {
    await add('dist/native/' + name, path.join(buildOutput, 'native', name));
  }
  await add('dist/extension-id.txt', path.join(buildOutput, 'extension-id.txt'));
  await addNativeDependencies(path.join(buildOutput, 'native', 'node_modules'));

  const manifest = JSON.parse(files.get('dist/extension/manifest.json'));
  const id = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)
    .replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
  if (manifest.version !== version || id !== manifestId ||
      ['dist/extension-id.txt', 'dist/native/extension-id.txt'].some(file => files.get(file).toString().trim() !== id)) {
    throw new Error('扩展版本或固定 ID 不一致。');
  }

  const binding = path.join(buildOutput, 'native', 'node_modules', '@img', 'sharp-win32-x64');
  const bindingInfo = JSON.parse(await readFile(path.join(binding, 'package.json'), 'utf8'));
  const bindingVersions = JSON.parse(await readFile(path.join(binding, 'versions.json'), 'utf8'));
  const runtimeProbe = [
    'const sharp = require(process.argv[1]);',
    'const pixels = { width: 2, height: 2, channels: 3, background: "#4173a8" };',
    'sharp({ create: pixels }).png().toBuffer().then(image => sharp(image).metadata()).then(meta => {',
    '  if (meta.width !== 2 || meta.height !== 2) throw new Error("sharp PNG readback failed");',
    '  console.log(JSON.stringify(sharp.versions));',
    '});'
  ].join('\n');
  const runtime = JSON.parse(execFileSync(process.execPath, ['-e', runtimeProbe, path.join(buildOutput, 'native', 'node_modules', 'sharp')], {
    encoding: 'utf8', windowsHide: true
  }));
  if (bindingInfo.version !== lock.packages['node_modules/@img/sharp-win32-x64'].version ||
      runtime.sharp !== lock.packages['node_modules/sharp'].version ||
      runtime.vips !== bindingVersions.vips) throw new Error('sharp / libvips 运行版本与锁定依赖不一致。');
  const nativeArchivePrefix = 'dist/native/node_modules/@img/sharp-win32-x64/';
  const libraries = [...files.keys()].filter(file => file.startsWith(nativeArchivePrefix + 'lib/'));
  if (!libraries.some(file => /\/libvips-\d+\.dll$/.test(file)) ||
      !libraries.some(file => /\/libvips-cpp-.*\.dll$/.test(file)) ||
      !libraries.some(file => /\.node$/.test(file))) throw new Error('原生运行库不完整。');

  for (const name of ['install-host.ps1', 'uninstall-host.ps1']) await add('scripts/' + name, path.join(root, 'scripts', name));
  for (const name of [
    'BETA_START_HERE.md', 'CODEX_INSTALL_PROMPT.md', 'BETA_TEST_CHECKLIST.md', 'BETA_RELEASE_NOTES.md', 'FEEDBACK_TEMPLATE.md',
    'BUILTIN_TEXT_CONTENT.md', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_COMPONENTS.tsv', 'WIN_LIBVIPS_NOTICES.txt', 'WINDOWS_DEPENDENCY_REVIEW.md'
  ]) {
    await add(name, path.join(root, 'docs', 'beta', name));
  }
  for (const name of ['fflate', 'react', 'react-dom', 'scheduler']) {
    const directory = path.join(root, 'node_modules', name);
    const license = (await readdir(directory)).find(file => /^LICENSE(?:\.[a-z]+)?$/i.test(file));
    if (!license) throw new Error('缺少许可原文：' + name);
    await add('licenses/' + name + '-' + license, path.join(directory, license));
  }
  await add('licenses/sharp-libvips-NOTICE.md', path.join(binding, 'README.md'));
  for (const name of ['GPL-3.0.txt', 'LGPL-3.0.txt', 'libvips-LGPL-2.1.txt']) {
    await add('licenses/' + name, path.join(root, 'docs', 'beta', 'licenses', name));
  }

  files.set('安装连接器.cmd', strToU8([
    '@echo off',
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\install-host.ps1" -PackageRoot "%~dp0dist"',
    'set "INSTALL_EXIT=%ERRORLEVEL%"', 'pause', 'exit /b %INSTALL_EXIT%', ''
  ].join('\r\n')));
  files.set('BUILD.json', strToU8(JSON.stringify({
    version, commit, extensionId: id, platform: 'win32-x64', node: process.version,
    sharp: runtime.sharp, libvips: runtime.vips
  }, null, 2) + '\n'));

  const paths = [...files.keys()].sort();
  const inventory = paths.map(file => createHash('sha256').update(files.get(file)).digest('hex') + '  ' + file);
  files.set('SHA256SUMS.txt', strToU8(inventory.join('\n') + '\n'));

  await mkdir(destination);
  for (const [file, bytes] of files) {
    const target = path.join(destination, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: 'wx' });
  }
  if (mode === '--stage-only') {
    console.log(JSON.stringify({ version, commit, files: files.size, stage: destination }));
  } else {
    const archive = path.join(path.dirname(destination), 'yingzuo-' + version + '-windows-x64-beta.zip');
    const bytes = zipSync(Object.fromEntries(files));
    await writeFile(archive, bytes, { flag: 'wx' });
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    await writeFile(archive + '.sha256', sha256 + '  ' + path.basename(archive) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ version, commit, files: files.size, archive, sha256 }));
  }
} finally {
  if (path.dirname(path.resolve(buildOutput)) === tempRoot && path.basename(buildOutput).startsWith('yingzuo-release-build-')) {
    await rm(buildOutput, { recursive: true, force: true });
  }
}
