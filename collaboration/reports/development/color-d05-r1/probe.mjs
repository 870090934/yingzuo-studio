// Offline test draft. Run with node --import tsx; no application registration.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {unzipSync, strFromU8} from 'fflate';
import {blank, fromPreset, initialConfig, preview, readLibrary, validateChoice} from '../../../../src/shared/configurator.ts';
import {builtinLibraries, parameterGroups, validateSavedParameters} from '../../../../src/shared/parameter-catalog.ts';
import {retainLockedFields} from '../../../../src/shared/parameter-locks.ts';
import {validateTemplate} from '../../../../src/shared/domain.ts';
import {applyCreativeColor} from '../../../../src/shared/color/creation.ts';
import {DraftStore} from '../../../../src/background/draft.ts';

const sha = data => createHash('sha256').update(data).digest('hex');
const [zipPath, mode, ...extra] = process.argv.slice(2);
if (!zipPath || extra.length || (mode !== undefined && mode !== '--s01-baseline')) {
  throw Error('Usage: node --import tsx probe.mjs archive.zip [--s01-baseline]');
}
const baseline = mode === '--s01-baseline';
const zip = readFileSync(zipPath);
assert.equal(sha(zip), '1c9f3cd4f148b900e4b323700b23b59ca1955d2ab6dcccc1b9ff378833f573a4');
const files = unzipSync(zip);
const json = name => JSON.parse(strFromU8(files[name]));
const raw = json('photographic_color.d05.r1.proposal.json');
const metadata = json('preset_metadata.d05.r1.proposal.json');
const semantic = json('semantic_contract.d05.r1.json');
const bindings = json('color_binding_contract.d05.r1.json');
const examples = json('render_examples.d05.r1.json');
const declared = json('validation_report.d05.r1.json');
const lib = readLibrary(raw);
const ids = lib.presets.map(p => p.id).sort();
const variables = lib.variables;
const options = variables.flatMap(v => v.options);
const stats = [new Set(variables.map(v => v.group)).size, variables.length, options.length, ids.length];
assert.deepEqual(stats, [30,37,146,6]);
assert.deepEqual(stats, [declared.groups,declared.variables,declared.options,declared.presets]);
assert.deepEqual(metadata.groups.flatMap(g => g.variables).sort(), variables.map(v => v.id).sort());
for (const group of metadata.groups) for (const id of group.variables) {
  assert.equal(variables.find(v => v.id === id).group.split(' · ')[0], group.id);
}
for (const map of [metadata.presets, semantic.presets, bindings.preset_palette_candidates]) {
  assert.deepEqual(Object.keys(map).sort(), ids);
}
assert.deepEqual(examples.map(p => p.preset_id).sort(), ids);
assert.deepEqual(bindings.sample_object_bindings, []);
if (baseline) assert.equal(builtinLibraries[lib.library_id], undefined);

let silent = 0;
for (const variable of variables) for (const option of variable.options) {
  const choice = blank();
  choice.selections[variable.id] = [option.id];
  validateChoice(lib, choice);
  for (const short of [false,true]) {
    const result = preview(lib, choice, short);
    assert.deepEqual(result.codes, [option.id]);
    if (option.emit_prompt === false) assert.equal(result.text, '');
    else if (baseline) assert.ok(result.text.includes((short && option.short_prompt) || option.prompt));
    else assert.ok(result.text.trim());
  }
  if (option.emit_prompt === false) silent++;
}
const tone = variables.find(v => v.id === 'PC_A01_TONE');
const hue = variables.find(v => v.id === 'PC_A01_HUE_BIAS');
const rows = [];
for (const [i,p] of lib.presets.entries()) {
  const original = fromPreset(p);
  validateChoice(lib, original);
  const full = preview(lib, original);
  const short = preview(lib, original, true);
  assert.deepEqual(full.missing, []);
  assert.deepEqual(full.issues, []);
  const example = examples.find(row => row.preset_id === p.id);
  assert.equal(example.selected_variable_count,Object.keys(original.selections).length);
  const edited = fromPreset(p);
  const nextTone = tone.options.find(o => !edited.selections[tone.id]?.includes(o.id));
  edited.selections[tone.id] = [nextTone.id];
  validateChoice(lib, edited);
  for (const compact of [false,true]) {
    const changed = preview(lib, edited, compact).text;
    assert.notEqual(changed, preview(lib, original, compact).text);
    if (baseline) assert.ok(changed.includes(compact ? nextTone.short_prompt : nextTone.prompt));
  }
  const hand = '测试自定义：保留这句话的原文。';
  edited.custom_values[hue.id] = hand;
  const target = lib.presets[(i+1)%lib.presets.length];
  const switched = retainLockedFields(lib, edited, fromPreset(target), [tone.id,hue.id]);
  validateChoice(lib, switched);
  assert.deepEqual(switched.selections[tone.id], edited.selections[tone.id]);
  assert.equal(switched.custom_values[hue.id], hand);
  for (const variable of variables.filter(v => v !== tone && v !== hue)) {
    assert.deepEqual(switched.selections[variable.id],target.selections[variable.id]);
  }
  for (const compact of [false,true]) assert.ok(preview(lib,switched,compact).text.includes(hand));
  const record = {id:lib.library_id,version:1,config:{...initialConfig(lib),library:lib,choice:switched,lockedVariables:[tone.id,hue.id]}};
  validateSavedParameters(JSON.parse(JSON.stringify(record)));
  if (baseline) assert.throws(()=>validateSavedParameters({...record,config:{...record.config,library:undefined}}),/参数库编号/);
  assert.deepEqual(original,fromPreset(p));
  const block = {id:lib.library_id,name:lib.name,text:full.text};
  let memory = {};
  const drafts = new DraftStore({get:async()=>structuredClone(memory),set:async value=>{memory=structuredClone(value);}});
  const base = (await drafts.save({prompt:'蓝色陶杯放在木桌上。',inputs:{source:false,identity:false}})).draft;
  const applied = applyCreativeColor(base,base.inputs,block,false);
  const first = await drafts.save(applied,base);
  assert.ok(first.saved);
  const replacement = {...block,text:preview(lib,edited).text};
  const revised = applyCreativeColor(first.draft,first.draft.inputs,replacement,false);
  assert.ok((await drafts.save(revised,first.draft)).saved);
  assert.equal(memory.draft.prompt,base.prompt);
  assert.deepEqual(memory.draft.inputs,{...base.inputs,parameters:[replacement]});
  assert.equal((await drafts.save(base,first.draft)).saved,false);
  assert.ok((await drafts.save(base,revised)).saved);
  assert.deepEqual(memory.draft,base);

  const candidate = metadata.presets[p.id].palette_candidate;
  const roleDifferences = bindings.preset_palette_candidates[p.id].filter(c =>
    !candidate.some(m => m.hex === c.hex && m.role === c.role));
  rows.push({id:p.id,name:p.name,codes:full.codes,lines:full.text.split('\n').length,
    lengths:[full.text.length,short.text.length,example.full.length,example.short.length],
    matches:[full.text===example.full,short.text===example.short],roleDifferences,
    actual:{full:full.text,short:short.text},example:{full:example.full,short:example.short}});
}
const fashion = rows.find(r=>r.name==='黑红时尚');
assert.ok(fashion.codes.includes('PC_A01_HUE_BIAS_WINE_RED'));
assert.match(fashion.actual.full,/酒红/);
assert.throws(()=>validateChoice(lib,{...blank(),selections:{[tone.id]:[hue.options[0].id]}}),/选项引用/);
const scheme = modules => ({kind:'generation',mode:'prompt',count:1,ratio:'3:4',change:[],preserve:[],variables:[],name:'隔离组合',instruction:'测试场景',photography:{schema:1,modules}});
const moduleOf = l => ({id:l.library_id,libraryVersion:l.version,preset:l.presets[0].id,choice:fromPreset(l.presets[0])});
const legacyIds = ['lighting','skin_surface','female_body','camera_variation','image_quality'];
const oldFive = legacyIds.map(id => moduleOf(builtinLibraries[id]));
validateTemplate(scheme(oldFive));
if (baseline) {
  assert.equal(Object.keys(builtinLibraries).length,5);
  for (const modules of [[moduleOf(lib)],[...oldFive,moduleOf(lib)]]) {
    assert.throws(()=>validateTemplate(scheme(modules)),/摄影组合快照无效/);
  }
}
console.log(JSON.stringify({sha256:sha(zip),files:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,sha(v)])),
  stats,silent,uiRows:parameterGroups(lib).length,rows},null,2));
