// 只读指定 Git 对象，或显式选择工作副本。只加载段落纯函数。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {transformSync} = require('esbuild');
const root = path.resolve(__dirname, '../../../..');
const rev = process.argv[2];
if (rev !== '--working' && !/^[0-9a-f]{40}$/.test(rev || '')) throw Error('请指定完整源码 SHA，或 --working');
const allowed = new Set(['src/shared/draft-paragraphs.ts', 'src/shared/draft-comparison.ts', 'src/background/paragraph-edit.ts']);
const hashes = {};
function load(file) {
  if (!allowed.has(file)) throw Error('探针未核准读取依赖 ' + file);
  const raw = rev === '--working' ? fs.readFileSync(path.join(root, file))
    : execFileSync('git', ['show', rev + ':' + file], {cwd:root});
  hashes[file] = createHash('sha256').update(raw).digest('hex');
  const code = transformSync(raw.toString('utf8'), {loader:'ts',format:'cjs',target:'node24'}).code;
  const mod = {exports:{}};
  const localRequire = id => load(path.posix.normalize(path.posix.join(path.posix.dirname(file), id + '.ts')));
  vm.runInNewContext(code, {module:mod,exports:mod.exports,require:localRequire,structuredClone}, {filename:file});
  return mod.exports;
}
const {fromLegacy,applyParagraph,updateSources} = load('src/background/paragraph-edit.ts');
const {effectiveText} = load('src/shared/draft-paragraphs.ts');
const adopted = (version,text) => ({source:{kind:'professional',objectId:'synthetic-ledger',
  version,contributionKey:'lighting'},text});
const first = adopted('r7','人物光比采用2:1。');
const next = adopted('r8','人物光比采用4:1。');
const doc = fromLegacy(undefined, 'old');
updateSources(doc, [first], 'professional', 1, 'add');
const p = doc.paragraphs[0];
let revision = 1;
function act(action, props = {}, candidates) {
  return applyParagraph(doc, {action,paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision,...props},
    ++revision, 'op-' + revision, candidates);
}
const checks = [];
function check(label, value, wanted) {
  checks.push({label,pass:JSON.stringify(value) === JSON.stringify(wanted),value:value ?? null,wanted});
}
const unknown = fromLegacy(first.text, 'legacy').paragraphs[0];
check('旧同文保留未知来源',unknown.source.kind,'unknown');
act('edit',{text:'保留左侧补光'});
updateSources(doc, [next], 'professional', ++revision, 'sync');
check('未确认候选时保留用户文字',[p.currentText,p.manuallyEdited],['保留左侧补光',true]);
check('可区分旧基线与候选文字及版本',[p.originalText,p.latestText,p.latestVersion],[first.text,next.text,'r8']);
// 如宿主另存 baseSource，应核对那个确切对象；不可从文本反推版本。
check('基线版本与原文成对保存', (p.baseSource ?? p.originalSource ?? p.source).version, 'r7');
act('lock',{value:true});
let rejected;
try { act('restoreAuto',{},[next]); } catch (error) { rejected = error.message; }
check('锁定拒绝恢复',rejected,'LOCKED');
act('lock',{value:false});
rejected = undefined;
try { act('restoreAuto',{},[]); } catch (error) { rejected = error.message; }
check('无有效来源拒绝恢复',rejected,'SOURCE_STALE');
act('participate',{value:false});
act('restoreAuto',{},[next]);
check('显式恢复后原值、现值及来源版一致',
  [p.originalText,p.currentText,p.source.version,p.manuallyEdited],[next.text,next.text,'r8',false]);
check('恢复自动不重开参与',[p.participates,effectiveText(doc)],[false,'']);
console.log(JSON.stringify({source:rev,hashes,checks}, null, 2));
process.exitCode = checks.every(c=>c.pass) ? 0 : 1;
