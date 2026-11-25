import {test} from 'node:test';import assert from 'node:assert/strict';
import {cleanPrefs} from '../src/background/backup';
import {legacyPreserveSelection,normalizePreserveSelection,validatePreserveSelection,normalizeModificationReferences,modificationText} from '../src/shared/requirements';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {buildPrompt} from '../native/codex';

test('creative preferences survive normalization including disabled custom labels and attachments',()=>{
 const input:any=structuredClone(DEFAULT_PREFS);input.quick.preserveOptions={identity:['发型','眼型'],reference:['服装','背景色']};input.quick.preserveFrom={identity:['发型'],reference:['背景色']};input.quick.modifications='粉红色头发';input.quick.modificationReferences=[{assetId:'glasses',instruction:'使用这副眼镜'}];const p=cleanPrefs(input);assert.deepEqual(p.quick.preserveOptions,input.quick.preserveOptions);assert.deepEqual(p.quick.preserveFrom,input.quick.preserveFrom);assert.equal(p.quick.modifications,input.quick.modifications);assert.deepEqual(p.quick.modificationReferences,input.quick.modificationReferences);
});
test('legacy preserve entries get explicit sources while new labels are normalized',()=>{assert.deepEqual(legacyPreserveSelection(['发型','人物','服装']),{identity:['发型','人物'],reference:['服装']});assert.deepEqual(normalizePreserveSelection({identity:[' 发型 ','发型',''],reference:[' 眼镜 ']}),{identity:['发型'],reference:['眼镜']});assert.throws(()=>validatePreserveSelection({identity:['发型'],reference:['发型']}),/来源冲突/);assert.throws(()=>validatePreserveSelection({identity:['长'.repeat(81)],reference:[]}),/80/);});
test('reference inputs preserve literal text and reject oversized or duplicate attachments',()=>{assert.deepEqual(normalizeModificationReferences([{assetId:'shirt',instruction:' ${notCode} '}]),[{assetId:'shirt',instruction:'${notCode}'}]);assert.throws(()=>normalizeModificationReferences([{assetId:'x',instruction:'a'},{assetId:'x',instruction:'b'}]),/重复/);assert.throws(()=>modificationText('字'.repeat(8001)),/8000/);});
test('native prompt defers non-identity image purposes to the task instead of treating glasses as a scene',()=>{const text=buildPrompt({jobId:'job',kind:'generate',prompt:'第1张为编辑底图，第2张仅使用眼镜',ratio:'3:4',images:[{key:'a',role:'source'},{key:'b',role:'source'}]});assert.match(text,/逐图|每张.*用途/);assert.doesNotMatch(text,/画面样片；参考其构图、动作、服装、场景和光线/);});
