import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import sharp from 'sharp';
import {blank, fromPreset, initialConfig, original} from '../src/shared/configurator';
import {generationPrompt, makeSnapshot, snapshotReferences} from '../src/shared/domain';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {photographyLibraries, validateSavedParameters, workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import {retainLockedFields} from '../src/shared/parameter-locks';
import {clearChangedVisualEffectTarget, makeVisualEffectBlock, previewVisualEffects, visualEffectEditorState, visualEffectUsesTarget, VISUAL_EFFECTS_ID, visualEffectsLibrary} from '../src/shared/visual-effects';
import type {Creation, CreateRequest} from '../src/shared/types';

const library = visualEffectsLibrary;
function preset(effect: string) {
  const item = library.presets.find(item => item.selections.effect[0] === effect);
  assert.ok(item, effect);
  return fromPreset(item);
}

test('all visual effect presets produce both forms from the same effective choices', () => {
  assert.equal(workspaceParameterLibraries[VISUAL_EFFECTS_ID], library);
  assert.equal(photographyLibraries[VISUAL_EFFECTS_ID], undefined);
  assert.equal(previewVisualEffects(initialConfig(library).choice).text, '');
  assert.equal(library.presets.length, 25);
  for (const item of library.presets) {
    for (const field of ['visual_effect', 'recommended_usage', 'technical_notes'] as const) assert.ok(item[field]);
    const choice = fromPreset(item);
    if (visualEffectUsesTarget(choice)) {
      assert.equal(previewVisualEffects(choice).text, '', item.name);
      assert.match(previewVisualEffects(choice).missing.join(), /现有对象/);
      choice.custom_values.target = '当前确认的 W01 左窗或道具外缘';
    }
    const full = previewVisualEffects(choice);
    const short = previewVisualEffects(choice, true);
    assert.deepEqual(full.missing, [], item.name);
    assert.deepEqual(short.missing, [], item.name);
    assert.deepEqual(full.codes, short.codes, item.name);
    for (const result of [full, short]) {
      assert.match(result.text, /作用区域：.*\n.*空间层：/s, item.name);
      assert.match(result.text, /身体|身体比例/);
      assert.match(result.text, /衣装标志/);
      assert.doesNotMatch(result.text, /{{|webp|蒙版/);
    }
    assert.ok(short.text.length < full.text.length, item.name);
  }
});

test('object loss and incompatible region produce no sendable prompt', () => {
  const trail = preset('prop_edge');
  assert.throws(() => makeVisualEffectBlock(trail, false), /请写明/);
  trail.custom_values.target = '原有折扇外缘';
  assert.match(makeVisualEffectBlock(trail, true).text, /原有折扇外缘/);
  const changed = fromPreset(trail);
  changed.selections.region = ['background'];
  clearChangedVisualEffectTarget(trail, changed);
  assert.equal(changed.custom_values.target, undefined);
  assert.match(previewVisualEffects(changed).missing.join(), /匹配的背景、窗区或已存在物件/);
  assert.throws(() => makeVisualEffectBlock(changed, false));
  const mist = preset('window_mist');
  mist.custom_values.target = 'W01 窗内左上角';
  mist.selections.depth = ['near'];
  assert.match(previewVisualEffects(mist).missing.join(), /空间层/);
  assert.equal(previewVisualEffects(mist, true).text, '');
});

test('disabled, preserved and hidden fields never resend an old effect or target', () => {
  const echo = preset('bounded_overlay');
  echo.custom_values.target = 'W01 窗区';
  echo.custom_values.protection = '窗外白线';
  for (const compact of [false, true]) {
    for (const value of [[], [original]]) {
      const disabled = fromPreset(echo);
      disabled.selections.effect = value;
      assert.equal(previewVisualEffects(disabled, compact).text, '');
      assert.throws(() => makeVisualEffectBlock(disabled, compact));
    }
    const background = preset('background_echo');
    background.custom_values.target = echo.custom_values.target;
    assert.doesNotMatch(previewVisualEffects(background, compact).text, /W01/);
    assert.equal(makeVisualEffectBlock(background, compact).lookChoice?.custom_values.target, undefined);
  }
  assert.equal(previewVisualEffects(blank()).text, '');
});

test('existing field locks and selection round-trip keep the adopted effect text', () => {
  const backHalo = preset('back_halo');
  backHalo.selections.strength = ['strong'];
  const choice = retainLockedFields(library, backHalo, preset('dust'), ['strength']);
  assert.deepEqual(choice.selections.strength, ['strong']);
  const record = {...initialConfig(library), choice, compact:true, lockedVariables:['strength']};
  validateSavedParameters({id:VISUAL_EFFECTS_ID,version:2,config:JSON.parse(JSON.stringify(record))});
  const [saved] = parameterBlocks(JSON.parse(JSON.stringify([makeVisualEffectBlock(choice, true)])))!;
  assert.deepEqual(saved.lookChoice, choice);
  assert.deepEqual(visualEffectEditorState(saved), {choice, compact:true, preset:''});
  assert.match(saved.text, /局部加密/);
  assert.ok(saved.optionIds?.includes('strong'));
  assert.doesNotMatch(saved.text, /线芯明亮/);
});

test('normal generation freezes visual effects, retains neighboring choices and keeps attachments explicit', () => {
  const choice = preset('window_mist');
  choice.custom_values.target = '左侧 W01 窗区';
  const effect = makeVisualEffectBlock(choice, false);
  const neighbors = [
    {id:'lighting',name:'光影',text:'原单侧窗光',optionIds:['FX10']},
    {id:'image_quality',name:'画质',text:'原 CCD 成像'},
    {id:'photographic_color',name:'摄影色彩',text:'原偏粉配色'},
    {id:'camera_variation',name:'镜头',text:'原 50mm',ratio:'3:4' as const},
  ];
  const request: CreateRequest = {kind:'generate',sourceId:'explicit-sample',prompt:'同一真人坐姿与深色衣服',
    inputs:{recipe:true,source:true,identity:false,white:false,whiteId:'unused-white',decompose:false,parameters:[...neighbors,effect]}};
  const shot = makeSnapshot(request, [], [], DEFAULT_PREFS, []);
  assert.deepEqual(snapshotReferences(shot), ['explicit-sample']);
  assert.deepEqual(shot.inputs?.parameters,[...neighbors,effect]);
  const prompt = generationPrompt(shot);
  assert.match(prompt, /左侧 W01 窗区/);
  for (const neighbor of neighbors) assert.ok(prompt.includes(neighbor.text));
  const plain = makeSnapshot({...request,inputs:{...request.inputs!,parameters:neighbors}}, [], [], DEFAULT_PREFS, []);
  assert.doesNotMatch(generationPrompt(plain), /视觉特效|W01|空间雾/);
  assert.equal(shot.inputs?.parameters?.at(-1)?.text, effect.text);
});

test('edit compilation uses the current work and selected modification attachments only', () => {
  const parentSnapshot = makeSnapshot({kind:'generate',prompt:'保留在前作的专有正文',mode:'prompt'}, [], [], DEFAULT_PREFS, []);
  const parent: Creation = {id:'parent',assetId:'current-picture',jobId:'original-job',createdAt:0,
    prompt:parentSnapshot.prompt,actualReferenceIds:['old-source','old-face'],snapshot:{...parentSnapshot, sourceId:'old-source', identity:{cardId:'old',name:'旧人物',referenceIds:['old-face'],description:'旧人物描述'}}};
  const choice = preset('window_refraction');
  choice.custom_values.target = '原左窗玻璃偏上';
  const effect = makeVisualEffectBlock(choice, true);
  const edit = makeSnapshot({kind:'generate',operation:'edit',parentCreationId:parent.id,modifications:effect.text,
    modificationReferences:[{assetId:'chosen-reference',instruction:'仅参考折射外观'}]}, [], [], DEFAULT_PREFS, [parent]);
  assert.deepEqual(snapshotReferences(edit), ['current-picture','chosen-reference']);
  assert.equal(edit.inputs, undefined);
  const prompt = generationPrompt(edit);
  assert.match(prompt, /原左窗玻璃偏上/);
  assert.doesNotMatch(prompt, /保留在前作的专有正文|旧人物描述/);
});

test('bundled original comparison boards decode as WebP', async () => {
  for (const [name,width] of [['spatial-media',1078],['local-effects',1430]] as const) {
    const bytes = await readFile(new URL('../src/assets/visual-effects/'+name+'.webp',import.meta.url));
    const result = await sharp(bytes).metadata();
    assert.equal(result.format,'webp');
    assert.equal(result.width,width);
    assert.equal(result.height,586);
  }
});
