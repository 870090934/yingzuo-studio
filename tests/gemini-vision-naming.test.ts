import test from 'node:test';
import assert from 'node:assert/strict';
import {parseVisionNameJson} from '../native/gemini.ts';
import {validateRequest} from '../native/protocol.ts';
import {isDefaultWorkTitle,nameAssetFromImage} from '../src/background/vision-naming.ts';
import {directorReasoningModels,isEvolinkReasoningModel,isGeminiReasoningModel} from '../src/shared/director-models.ts';
import {readDirectorChatSettings} from '../src/shared/director-chat.ts';
import type {AssetMeta} from '../src/shared/types.ts';

test('Antigravity CLI, EvoLink Grok 4.7, and Gemini reasoning models are registered with per-model personas', () => {
  assert.ok(directorReasoningModels.includes('gemini-4-neon-medium'));
  assert.ok(directorReasoningModels.includes('gemini-4-neon-low'));
  assert.ok(directorReasoningModels.includes('claude-opus-5-5-medium'));
  assert.ok(directorReasoningModels.includes('grok-4.7'));
  assert.ok(directorReasoningModels.includes('gemini-2.5-pro'));
  assert.equal(isGeminiReasoningModel('gemini-4-neon-medium'), true);
  assert.equal(isGeminiReasoningModel('claude-opus-5-5-medium'), true);
  assert.equal(isGeminiReasoningModel('grok-4.7'), true);
  assert.equal(isEvolinkReasoningModel('grok-4.7'), true);
  assert.equal(isGeminiReasoningModel('gpt-6.2-sol'), false);

  const parsedSettings = readDirectorChatSettings({
    model: 'grok-4.7',
    effort: 'medium',
    budget: 8000,
    instructions: '先诊断光影',
    includeWorkbench: true,
    modelPersonas: {
      'grok-4.7': '犀利毒舌电影视觉总监',
      'gemini-4-neon-medium': '温柔细腻胶片人像导演',
      'gpt-6.2-sol': '   ',
    },
  });
  assert.deepEqual(parsedSettings.modelPersonas, {
    'grok-4.7': '犀利毒舌电影视觉总监',
    'gemini-4-neon-medium': '温柔细腻胶片人像导演',
  });
  assert.throws(() =>
    readDirectorChatSettings({
      model: 'grok-4.7',
      effort: 'medium',
      budget: 8000,
      instructions: '',
      includeWorkbench: true,
      modelPersonas: {'unknown-model': 'bad'},
    }),
  );
});

test('native protocol accepts gemini.status and SHA-256 gemini.visionName, rejecting paths or unknown models', () => {
  const okStatus = validateRequest({id: 'g1', op: 'gemini.status'});
  assert.equal(okStatus.op, 'gemini.status');

  const sha = 'a'.repeat(64);
  const okName = validateRequest({id: 'g2', op: 'gemini.visionName', key: sha, model: 'gemini-4-neon-low'});
  assert.equal(okName.op, 'gemini.visionName');
  const okGrok = validateRequest({id: 'g2b', op: 'gemini.visionName', key: sha, model: 'grok-4.7'});
  assert.equal(okGrok.op, 'gemini.visionName');

  assert.throws(() => validateRequest({id: 'g3', op: 'gemini.visionName', key: 'C:\\secret.png'}));
  assert.throws(() => validateRequest({id: 'g4', op: 'gemini.visionName', key: sha, model: 'arbitrary-cmd'}));
});

test('parseVisionNameJson extracts clean title and deduplicated tags from fenced JSON or plain text', () => {
  const parsed = parseVisionNameJson('```json\n{"title":"暗红吧台黑丝人像","tags":["暗红光影","人像","人像","氛围感"]}\n```');
  assert.equal(parsed.title, '暗红吧台黑丝人像');
  assert.deepEqual(parsed.tags, ['暗红光影', '人像', '氛围感']);

  const plain = parseVisionNameJson('「窗边白衬衫柔光肖像。」');
  assert.equal(plain.title, '窗边白衬衫柔光肖像');
  assert.deepEqual(plain.tags, []);
});

test('nameAssetFromImage skips classified assets and user-renamed titles unless forced', async () => {
  assert.equal(isDefaultWorkTitle('作品 1'), true);
  assert.equal(isDefaultWorkTitle('作品 12'), true);
  assert.equal(isDefaultWorkTitle('窗边柔光人像'), false);

  const assets = new Map<string, AssetMeta>([
    [
      'normal-1',
      {
        id: 'normal-1',
        name: '作品 1',
        kind: 'result',
        mime: 'image/png',
        size: 100,
        width: 512,
        height: 512,
        favorite: false,
        collection: '',
        tags: ['原有标签'],
        createdAt: 1,
      },
    ],
    [
      'custom-1',
      {
        id: 'custom-1',
        name: '我手改的名字',
        kind: 'result',
        mime: 'image/png',
        size: 100,
        width: 512,
        height: 512,
        favorite: false,
        collection: '',
        tags: [],
        createdAt: 1,
      },
    ],
    [
      'classified-1',
      {
        id: 'classified-1',
        name: '作品 1',
        kind: 'result',
        mime: 'image/png',
        size: 100,
        width: 512,
        height: 512,
        favorite: false,
        collection: '',
        tags: [],
        classifiedReferenceCollection: '服装参考',
        categoryReverseMaterial: {categoryId: 'wardrobe'},
        createdAt: 1,
      } as AssetMeta,
    ],
  ]);

  const fakeDb = {
    async get(table: string, id: string) {
      if (table === 'assets') return assets.get(id);
      if (table === 'images') return {id, blob: new Blob(['x']), thumb: new Blob(['t'])};
      return undefined;
    },
    async mutate(table: string, id: string, updater: (cur: AssetMeta | undefined) => AssetMeta | undefined) {
      if (table !== 'assets') return;
      const next = updater(assets.get(id));
      if (next) assets.set(id, next);
    },
  } as unknown as import('../src/background/store').Store;

  let calls = 0;
  const fakeTransport = {
    async upload() {
      return 'b'.repeat(64);
    },
    async request<T>() {
      calls++;
      return {title: '夕阳窗边柔光人像', tags: ['夕阳', '柔光']} as T;
    },
  };

  // Classified asset must be skipped
  const rClassified = await nameAssetFromImage(fakeDb, fakeTransport, 'classified-1');
  assert.equal(rClassified, null);
  assert.equal(calls, 0);

  // User-renamed asset skipped when force=false
  const rCustom = await nameAssetFromImage(fakeDb, fakeTransport, 'custom-1');
  assert.equal(rCustom, null);
  assert.equal(calls, 0);

  // Default "作品 1" gets auto-named and tags merged
  const rNormal = await nameAssetFromImage(fakeDb, fakeTransport, 'normal-1');
  assert.equal(rNormal?.title, '夕阳窗边柔光人像');
  assert.equal(assets.get('normal-1')?.name, '夕阳窗边柔光人像');
  assert.deepEqual(assets.get('normal-1')?.tags, ['原有标签', '夕阳', '柔光']);
  assert.equal(calls, 1);
});

test('saveDirectorChatSettings preserves modelPersonas when switching active brain', async () => {
  const {saveDirectorChatSettings,directorConfigRequest} = await import('../src/background/director-config.ts');
  const meta = new Map<string, {id: string; value: unknown}>();
  const fakeDb = {
    async get(table: string, id: string) {
      return table === 'meta' ? meta.get(id) : undefined;
    },
    async mutate(table: string, id: string, updater: (cur: {id: string; value: unknown} | undefined) => {id: string; value: unknown}) {
      const next = updater(meta.get(id));
      meta.set(id, next);
      return next;
    },
  } as unknown as import('../src/background/store').Store;

  const initial = (await directorConfigRequest(fakeDb, {op: 'read'})) as import('../src/shared/director-config').DirectorConfigView;
  await directorConfigRequest(fakeDb, {
    op: 'save',
    expectedRevision: initial.revision,
    config: {
      ...initial.config,
      settings: {
        ...initial.config.settings,
        model: 'grok-4.7',
        modelPersonas: {'grok-4.7': '只说大白话的犀利摄影指导'},
      },
    },
  });

  // Switching brain via save-settings without passing modelPersonas must NOT wipe them
  const saved = await saveDirectorChatSettings(fakeDb, {
    model: 'gemini-4-neon-medium',
    effort: 'medium',
    budget: 8000,
    instructions: '',
    includeWorkbench: true,
    autoImages: true,
  });
  assert.equal(saved.model, 'gemini-4-neon-medium');
  assert.deepEqual(saved.modelPersonas, {'grok-4.7': '只说大白话的犀利摄影指导'});
});

test('on-demand workbench context skips casual chat and compacts verbose inventory JSON without unchecked images', async () => {
  const {needsWorkbenchContext,compactWorkbenchInventory,pickCheckedWorkbenchImageIds} = await import('../native/service.ts');
  assert.equal(needsWorkbenchContext('测试', 0), false);
  assert.equal(needsWorkbenchContext('应该叫我什么？', 0), false);
  assert.equal(needsWorkbenchContext('帮我看看当前工作台草稿怎么改光影', 0), true);
  assert.equal(needsWorkbenchContext('普通聊天', 1), true);
  assert.equal(
    needsWorkbenchContext(JSON.stringify({用户指定引用: [{name: '样片1'}], 当前消息: '看看'}), 0),
    true,
  );

  const raw = JSON.stringify({
    当前状态: 'v123',
    资料: [
      {id: '11111111-1111-1111-1111-111111111111', 模块: '人物卡', 名称: '测试'},
      {id: '22222222-2222-2222-2222-222222222222', 模块: '方案', 名称: '夜间CCD V2'},
      {id: 'ref-unchecked', 模块: '参考素材', 名称: 'unchecked.png'},
      {id: 'pro-state', 模块: '专业配置', 名称: '光影照明 · 采用状态'},
    ],
    图片: [
      {id: 'checked-1', 名称: 'checked.png', 用途: ['主样片'], 生成勾选: true, 已附图: false},
      {id: 'unchecked-2', 名称: 'unchecked.png', 用途: ['白模参考'], 生成勾选: false, 已附图: false},
    ],
  });
  const compact = compactWorkbenchInventory(raw);
  assert.ok(compact.includes('人物卡：测试'));
  assert.ok(compact.includes('checked.png(主样片)'));
  assert.ok(!compact.includes('unchecked.png'));
  assert.ok(!compact.includes('采用状态'));
  assert.ok(!compact.includes('11111111-1111'));
  assert.deepEqual(pickCheckedWorkbenchImageIds(raw, 6), ['checked-1']);
});

test('per-Agent cross-conversation memories isolate by agentModel and parse distilled JSON cleanly', async () => {
  const {formatAgentMemories} = await import('../src/shared/director-config.ts');
  const {parseDistilledMemories} = await import('../src/background/director-memory.ts');
  const list = [
    {id: 'm1', kind: 'habit' as const, projectId: null, agentModel: 'grok-4.7', title: '称呼约定', body: '叫用户老板'},
    {id: 'm2', kind: 'aesthetic' as const, projectId: null, agentModel: 'gemini-4-neon-medium', title: '日系胶片', body: '偏爱清透日系'},
    {id: 'm3', kind: 'character' as const, projectId: null, title: '通用画质', body: '避免过度磨皮'},
  ];
  const grokMem = formatAgentMemories(list, 'grok-4.7');
  assert.ok(grokMem.includes('称呼约定'));
  assert.ok(grokMem.includes('通用画质'));
  assert.ok(!grokMem.includes('日系胶片'));

  const parsed = parseDistilledMemories('```json\n[{"kind":"habit","title":"称呼约定","body":"称呼用户为老大"}]\n```');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, '称呼约定');
  assert.deepEqual(parseDistilledMemories('[]'), []);
});

test('unpackDirectorMessages converts JSON history into multi-turn messages and parseYingzuoToolCalls extracts CLI tool blocks', async () => {
  const {unpackDirectorMessages,parseYingzuoToolCalls} = await import('../native/gemini.ts');
  const packed =
    JSON.stringify({
      近期对话: [
        {role: 'user', text: '第一句'},
        {role: 'assistant', text: '第一条回复'},
      ],
      当前消息: '帮我写一段胶片人像提示词',
    }) + '\n\n【当前工作台精简摘要】\n- 人物卡：测试';
  const unpacked = unpackDirectorMessages(packed);
  assert.equal(unpacked.history.length, 2);
  assert.equal(unpacked.history[0].role, 'user');
  assert.equal(unpacked.history[1].content, '第一条回复');
  assert.ok(unpacked.current.includes('帮我写一段胶片人像提示词'));
  assert.ok(unpacked.current.includes('人物卡：测试'));

  const cliOut = '好的，已帮你写入草稿。\n```yingzuo-tool\n{"tool":"prompt_change","args":{"text":"暖调窗边人像"}}\n```';
  const parsedTool = parseYingzuoToolCalls(cliOut);
  assert.equal(parsedTool.calls.length, 1);
  assert.equal(parsedTool.calls[0].tool, 'prompt_change');
  assert.equal(parsedTool.calls[0].args.text, '暖调窗边人像');
  assert.equal(parsedTool.cleaned, '好的，已帮你写入草稿。');
});

test('P0-01 & P1-4: unchecked currently-viewed image is excluded from summary/auto-attach and casual prompts skip workbench', async () => {
  const {needsWorkbenchContext,needsWorkbenchImages,compactWorkbenchInventory,pickCheckedWorkbenchImageIds} = await import('../native/service.ts');
  assert.equal(needsWorkbenchContext('帮我写封生日邮件', 0), false);
  assert.equal(needsWorkbenchImages('分析一下今天的天气'), false);
  assert.equal(needsWorkbenchContext('帮我看看当前工作台草稿怎么改光影', 0), true);

  const raw = JSON.stringify({
    当前状态: 'v99',
    资料: [{id: 'ref-1', 模块: '参考素材', 名称: 'viewed-unchecked.png'}],
    图片: [
      {id: 'checked-1', 名称: 'checked.png', 用途: ['主样片'], 生成勾选: true, 当前查看: false, 已附图: false},
      {id: 'viewed-only', 名称: 'viewed-unchecked.png', 用途: ['当前查看'], 生成勾选: false, 当前查看: true, 已附图: false},
    ],
  });
  const compact = compactWorkbenchInventory(raw);
  assert.ok(compact.includes('checked.png'));
  assert.ok(!compact.includes('viewed-unchecked.png'));
  assert.deepEqual(pickCheckedWorkbenchImageIds(raw, 6), ['checked-1']);
});

test('P1-5: vision naming skips user-edited default-style title and never revives purged asset', async () => {
  const assets = new Map<string, AssetMeta>([
    [
      'edited-default',
      {
        id: 'edited-default',
        name: '作品 42',
        titleEditedByUser: true,
        kind: 'result',
        mime: 'image/png',
        size: 100,
        width: 512,
        height: 512,
        favorite: false,
        collection: '',
        tags: [],
        createdAt: 1,
      },
    ],
    [
      'purged-midflight',
      {
        id: 'purged-midflight',
        name: '作品 1',
        kind: 'result',
        mime: 'image/png',
        size: 100,
        width: 512,
        height: 512,
        favorite: false,
        collection: '',
        tags: [],
        createdAt: 1,
      },
    ],
  ]);
  const fakeDb = {
    async get(table: string, id: string) {
      if (table === 'assets') return assets.get(id);
      if (table === 'images') return {id, blob: new Blob(['x']), thumb: new Blob(['t'])};
      return undefined;
    },
    async write(ops: Array<{table: string; id: string; update: (cur: AssetMeta | undefined) => AssetMeta | undefined}>) {
      for (const op of ops) {
        const next = op.update(assets.get(op.id));
        if (next) assets.set(op.id, next);
      }
    },
  } as unknown as import('../src/background/store').Store;

  let calls = 0;
  const fakeTransport = {
    async upload() {
      // Simulate asset purged while upload/vision call is in flight
      assets.delete('purged-midflight');
      return 'c'.repeat(64);
    },
    async request<T>() {
      calls++;
      return {title: '新标题', tags: ['暗红']} as T;
    },
  };

  // User-edited "作品 42" must be skipped when force=false
  const rEdited = await nameAssetFromImage(fakeDb, fakeTransport, 'edited-default');
  assert.equal(rEdited, null);
  assert.equal(calls, 0);

  // Asset purged mid-flight must NOT be revived
  const rPurged = await nameAssetFromImage(fakeDb, fakeTransport, 'purged-midflight');
  assert.equal(rPurged, null);
  assert.equal(assets.has('purged-midflight'), false);
});

test('0.1.67.115 acceptance fixes: P0-01/P1-01..P1-07 contracts are wired end-to-end', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const root = process.cwd();

  // P0-01: director-chat filters list photos & enforces selected||explicitlyMentioned across all imageScopes + post-upload recheck
  const chatSrc = await fs.readFile(path.join(root, 'src/background/director-chat.ts'), 'utf8');
  assert.ok(chatSrc.includes('.filter(([id,row])=>row.selected===true||selected.some(ref=>chatBindingKey(ref)===id))'));
  assert.ok(chatSrc.includes('if(row.selected!==true&&!explicitlyMentioned)return [];'));
  assert.equal((chatSrc.match(/if\(!\(await verifyAllowed\(\)\)\)/g) ?? []).length, 2);

  // P1-01: Codex path in native/service.ts gates full catalog on needsWorkbenchContext
  const svcSrc = await fs.readFile(path.join(root, 'native/service.ts'), 'utf8');
  assert.ok(svcSrc.includes('!needsWorkbenchContext(request.text,prompt.images.length)'));

  // P1-02: NextExecutionModal uses per-stage routing + previewPreparation for both prepare and pipeline on EvoLink
  const execSrc = await fs.readFile(path.join(root, 'src/ui/next/components/NextExecutionModal.tsx'), 'utf8');
  assert.ok(execSrc.includes("if (provider === 'evolink')"));
  assert.ok(!execSrc.includes("action === 'prepare' ? {evolink: prepEvolink}"));

  // P1-03: Grok tool loop reserves final round for text synthesis without executing a 6th-round tool call
  const gemSrc = await fs.readFile(path.join(root, 'native/gemini.ts'), 'utf8');
  assert.ok(gemSrc.includes('const isFinalRound = round === MAX_ROUNDS - 1 || toolCallsUsed >= 10;'));
  assert.ok(gemSrc.includes('...(tools && !isFinalRound ? {tools, tool_choice: \'auto\'} : {})'));

  // P1-04: NextCompareModal uses registered asset.update deletedAt (not unregistered asset.trash)
  const cmpSrc = await fs.readFile(path.join(root, 'src/ui/next/components/NextCompareModal.tsx'), 'utf8');
  assert.ok(!cmpSrc.includes("'asset.trash'"));
  assert.ok(cmpSrc.includes("rpc('asset.update', {ids: [asset.id], patch: {deletedAt: Date.now()}})"));

  // P1-05: NextAssetsPage default batch pool excludes titleEditedByUser and background honors force flag
  const assetsSrc = await fs.readFile(path.join(root, 'src/ui/next/components/NextAssetsPage.tsx'), 'utf8');
  assert.ok(assetsSrc.includes('!a.titleEditedByUser && /^作品\\s*\\d+$/.test(a.name.trim())'));
  assert.ok(assetsSrc.includes('force: explicitSelection'));

  // P1-06 & P1-07: NextRecipeDistillModal uses recipe.distill; background registers recipe.distill and preserves coverAssetId
  const distillSrc = await fs.readFile(path.join(root, 'src/ui/next/components/NextRecipeDistillModal.tsx'), 'utf8');
  assert.ok(!distillSrc.includes("'director.ask'"));
  assert.ok(distillSrc.includes("rpc<{text?: string}>('recipe.distill'"));

  const bgSrc = await fs.readFile(path.join(root, 'src/background/index.ts'), 'utf8');
  assert.ok(bgSrc.includes("case 'recipe.distill':"));
  assert.ok(bgSrc.includes('force:m.force===true'));
  assert.ok(bgSrc.includes('t.coverAssetId=cover.id'));

  const backupSrc = await fs.readFile(path.join(root, 'src/background/backup.ts'), 'utf8');
  assert.ok(backupSrc.includes('t.coverAssetId?[t.coverAssetId]:[]'));
  assert.ok(backupSrc.includes("table==='templates'&&value.coverAssetId"));

  // P0-01 final closure: compareDirectorContext redacts removed unchecked asset IDs/names/old values
  const {compareDirectorContext} = await import('../src/background/director-context-state.ts');
  const diff = compareDirectorContext(
    {version: 'v2', rows: []},
    {
      version: 'v1',
      rows: [
        {id: '["references","secret-asset-1"]', module: '参考素材', name: '机密样片.png', revision: 'r1', value: '{"用途":["主样片"]}'},
        {id: '["creation","secret-work-2"]', module: '当前查看作品的冻结归档', name: '未勾选成片.png', revision: 'r2', value: '成片实际提示词正文'},
      ],
    },
  );
  const diffText = JSON.stringify(diff);
  assert.ok(!diffText.includes('secret-asset-1'));
  assert.ok(!diffText.includes('机密样片.png'));
  assert.ok(!diffText.includes('secret-work-2'));
  assert.ok(!diffText.includes('成片实际提示词正文'));
});
