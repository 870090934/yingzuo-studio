import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Window} from 'happy-dom';
import {applyDocumentTheme} from '../src/ui/next/state/useWorkspaceLayout';
import {extensionTransport,getTransport,setTransport,type StudioTransport} from '../src/ui/next/state/transport';

const entrySource = readFileSync(new URL('../src/ui/frontend-entry.js', import.meta.url), 'utf8');
const nextCssSource = readFileSync(new URL('../src/ui/next/styles/next.css', import.meta.url), 'utf8');

test('next.css declares Astryx + Tailwind v4 layer order and rose-white theme tokens', () => {
  const firstLine = nextCssSource.split(/\r?\n/)[0]?.trim();
  assert.equal(
    firstLine,
    '@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;',
  );
  assert.match(nextCssSource, /@import "@astryxdesign\/core\/tailwind-theme\.css";/);
  assert.match(nextCssSource, /--color-background-body:\s*light-dark\(#fcf6f8/);
  assert.match(nextCssSource, /--color-accent:\s*light-dark\(#ec4879/);
});

test('frontend-entry routes standalone default to next-ui, ?ui=legacy to workbench-v2, and ?ui=connected&hostTool to #yz-live-layer', () => {
  assert.match(entrySource, /params\.get\('ui'\) !== 'connected' && params\.get\('ui'\) !== 'legacy'/);
  assert.match(entrySource, /style\.href = 'next-ui\.css'/);
  assert.match(entrySource, /program\.src = 'next-ui\.js'/);
  assert.match(entrySource, /else if \(extensionPage && standalone && params\.get\('ui'\) === 'legacy'\)/);
  assert.match(entrySource, /params\.get\('ui'\) === 'connected' && params\.has\('hostTool'\)/);
});

test('StudioTransport supports swapping host adapter without touching UI components', async () => {
  const calls: {op: string; args?: Record<string, unknown>}[] = [];
  const custom: StudioTransport = {
    kind: 'http',
    async rpc<T = unknown>(op: string, args?: Record<string, unknown>): Promise<T> {
      calls.push({op, args});
      return {ok: true} as T;
    },
    subscribe() {
      return () => {};
    },
    getVersion() {
      return 'test-http';
    },
    isExtensionHost() {
      return false;
    },
  };
  try {
    setTransport(custom);
    assert.equal(getTransport().kind, 'http');
    assert.equal(getTransport().isExtensionHost(), false);
    await getTransport().rpc('state');
    assert.deepEqual(calls, [{op: 'state', args: undefined}]);
  } finally {
    setTransport(extensionTransport);
  }
  assert.equal(getTransport().kind, 'extension');
});

test('applyDocumentTheme syncs data-theme and colorScheme for light and dark modes', () => {
  const win = new Window({url: 'https://yingzuo.invalid/'});
  const previousDocument = globalThis.document;
  (globalThis as {document?: unknown}).document = win.document;
  try {
    applyDocumentTheme('light');
    assert.equal(win.document.documentElement.dataset.theme, 'light');
    assert.equal(win.document.documentElement.style.colorScheme, 'light');

    applyDocumentTheme('dark');
    assert.equal(win.document.documentElement.dataset.theme, 'dark');
    assert.equal(win.document.documentElement.style.colorScheme, 'dark');
  } finally {
    (globalThis as {document?: unknown}).document = previousDocument;
  }
});

test('hostTool auto-close observer ignores data-live-tool-startup loading modal', () => {
  assert.match(
    entrySource,
    /layer\.querySelector\('dialog\[open\]:not\(:has\(\[data-live-tool-startup\]\)\)'\)/,
    'hostTool observer must ignore startup loading modal so quick-recipes/reference/fixed-prompt tools do not flash and close',
  );
});

test('NextApp uses real backend RPC contracts (wrapped prefs.save, card.applySelection, template.quickConfigure, relations)', () => {
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../src/ui/App.tsx', import.meta.url), 'utf8');
  const editorSource = readFileSync(new URL('../src/ui/next/components/EditorColumn.tsx', import.meta.url), 'utf8');
  const worksSource = readFileSync(new URL('../src/ui/next/components/WorksColumn.tsx', import.meta.url), 'utf8');
  const materialsSource = readFileSync(new URL('../src/ui/next/components/MaterialsColumn.tsx', import.meta.url), 'utf8');

  // Every prefs.save call in NextApp and useStudioStore must pass { prefs: ... } and never spread ...state.prefs
  const storeSource = readFileSync(new URL('../src/ui/next/state/useStudioStore.ts', import.meta.url), 'utf8');
  const prefsSaveCalls = [...(nextAppSource + '\n' + storeSource).matchAll(/\.rpc\('prefs\.save',\s*\{([\s\S]*?)\}\)/g)];
  assert.ok(prefsSaveCalls.length >= 3, 'expected wrapped prefs.save calls in NextApp/useStudioStore');
  for (const match of prefsSaveCalls) {
    assert.match(match[1], /\bprefs\s*:/, 'prefs.save payload must wrap patch inside { prefs: ... }');
    assert.doesNotMatch(match[1], /\.\.\.state\.prefs/, 'prefs.save must not spread full state.prefs (would include restricted keys)');
  }

  // Card selection & quick recipes use authoritative backend RPCs
  const quickRecipesSource = readFileSync(new URL('../src/ui/next/components/QuickRecipesModal.tsx', import.meta.url), 'utf8');
  assert.match(nextAppSource, /\.rpc\('card\.applySelection',\s*\{ids:\s*nextIds,\s*expectedIds\}\)/);
  assert.match(quickRecipesSource, /\.rpc\('template\.quickConfigure',\s*\{/);
  assert.match(materialsSource, /selectedWorkbenchCardIds\(state\)/);

  // hostTool iframe preserves experienceWindow so ReferencePicker shows unifiedHistory / historical prep assets
  assert.match(appSource, /const hostToolFrame=!embedded&&/);

  // Relations entry wired end-to-end
  assert.match(appSource, /layer\?\.dataset\.tool==='relations'/);
  assert.match(nextAppSource, /setRelationsAssetId/);
  assert.match(worksSource, /onOpenRelations\(featured\.assetId\)/);
  assert.match(materialsSource, /onOpenRelations\(targetId\)/);

  // Fixed extra prompt UX & native quick recipes entry
  assert.match(editorSource, /generationExtraPromptAutomatic/);
  assert.match(editorSource, /if \(checked && !extraPromptText\)\s*\{\s*onOpenTool\('editor-fixed-prompt'\)/);
  assert.match(editorSource, /onClick=\{onOpenQuickRecipes\}/);
});

test('NextAssetsPage implements native 2K waterfall, B1 RPC contracts, classified guards, and unified image gestures', () => {
  const assetsSource = readFileSync(new URL('../src/ui/next/components/NextAssetsPage.tsx', import.meta.url), 'utf8');
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');

  assert.match(nextAppSource, /<NextAssetsPage/);
  assert.match(assetsSource, /fit="contain"/);
  assert.match(assetsSource, /isClassifiedAsset\(/);
  assert.match(assetsSource, /classifiedReferenceCollection/);
  assert.match(assetsSource, /referenceCollectionIndex/);
  assert.match(assetsSource, /\.rpc\('asset\.update'/);
  assert.match(assetsSource, /\.rpc\('asset\.recycleMany'/);
  assert.match(assetsSource, /\.rpc\('asset\.purge'/);
  assert.match(assetsSource, /onDoubleClick=\{event =>/);
  assert.match(assetsSource, /if \(isSelected\)\s*\{\s*onOpenDetail\(asset\.id\);/);
  assert.match(assetsSource, /IntersectionObserver/);
});

test('NextCharactersPage and inline EditorColumn preserve/summary meet B2 contracts and single-screen layout', () => {
  const charsSource = readFileSync(new URL('../src/ui/next/components/NextCharactersPage.tsx', import.meta.url), 'utf8');
  const editorSource = readFileSync(new URL('../src/ui/next/components/EditorColumn.tsx', import.meta.url), 'utf8');
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');

  assert.match(nextAppSource, /<NextCharactersPage/);
  assert.match(charsSource, /\.rpc<CharacterCard>\('card\.save'/);
  assert.match(charsSource, /\.rpc\('card\.confirm'/);
  assert.match(charsSource, /\.rpc\('card\.trash'/);
  assert.match(charsSource, /kind:\s*'character'/);
  assert.match(charsSource, /referenceAssetIds/);

  // Main editor puts preserve tags, modifications, and execution summary inline without redundant sub-tabs
  assert.match(editorSource, /明确保留/);
  assert.match(editorSource, /希望修改/);
  assert.match(editorSource, /本次执行摘要/);
  assert.match(editorSource, /editingPreserveTags/);
  assert.doesNotMatch(editorSource, /type EditorTab/);
});

test('M1 (0.1.67.80): WorksColumn unlimited scroll + native ReferencePicker & AssetDetail modals', () => {
  const worksSource = readFileSync(new URL('../src/ui/next/components/WorksColumn.tsx', import.meta.url), 'utf8');
  const pickerSource = readFileSync(new URL('../src/ui/next/components/NextReferencePickerModal.tsx', import.meta.url), 'utf8');
  const detailSource = readFileSync(new URL('../src/ui/next/components/NextAssetDetailModal.tsx', import.meta.url), 'utf8');
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');

  // WorksColumn must not hard-cap creations to 48
  assert.doesNotMatch(worksSource, /\.sort\([^)]*\)\s*\.slice\(0,\s*48\)/);
  assert.match(worksSource, /IntersectionObserver/);

  // Native ReferencePicker & AssetDetail wired into NextApp
  assert.match(nextAppSource, /<NextReferencePickerModal/);
  assert.match(nextAppSource, /<NextAssetDetailModal/);
  assert.match(pickerSource, /preparationReferences/);
  assert.match(pickerSource, /classifiedReferenceCollection/);
  assert.match(detailSource, /\.rpc\('job\.regenerate'/);
  assert.match(detailSource, /isClassifiedAsset\(/);
});

test('M2 (0.1.67.81): Native 2K LibraryPage, RelationsModal & ContinueModal meet B1/B3 contracts', () => {
  const libSource = readFileSync(new URL('../src/ui/next/components/NextLibraryPage.tsx', import.meta.url), 'utf8');
  const relSource = readFileSync(new URL('../src/ui/next/components/NextRelationsModal.tsx', import.meta.url), 'utf8');
  const contSource = readFileSync(new URL('../src/ui/next/components/NextContinueModal.tsx', import.meta.url), 'utf8');
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');

  assert.match(nextAppSource, /<NextLibraryPage/);
  assert.match(nextAppSource, /<NextRelationsModal/);
  assert.match(nextAppSource, /<NextContinueModal/);
  assert.match(libSource, /professionalNavigationOperation/);
  assert.match(libSource, /professional\.quickCombination/);
  assert.match(libSource, /professionalReferenceUrl/);
  assert.match(nextCssSource, /vertical-configurator\.css" layer\(components\)/);
  assert.match(nextCssSource, /studio\.css" layer\(components\)/);
  assert.match(nextCssSource, /storyboard\.css" layer\(components\)/);
  assert.match(relSource, /assetRelationsOperation/);
  assert.match(relSource, /asset\.quickApply/);
  assert.match(contSource, /operation:\s*'edit'/);
  assert.match(contSource, /parentCreationId:\s*creation\.id/);
});

test('M3 (0.1.67.82): Native 2K Queue, Settings & Recipes modals meet B3/B5 contracts', () => {
  const queueSource = readFileSync(new URL('../src/ui/next/components/NextQueueModal.tsx', import.meta.url), 'utf8');
  const settingsSource = readFileSync(new URL('../src/ui/next/components/NextSettingsModal.tsx', import.meta.url), 'utf8');
  const recipesSource = readFileSync(new URL('../src/ui/next/components/NextRecipesModal.tsx', import.meta.url), 'utf8');
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');

  assert.match(nextAppSource, /<NextQueueModal/);
  assert.match(nextAppSource, /<NextSettingsModal/);
  assert.match(nextAppSource, /<NextRecipesModal/);
  assert.match(queueSource, /job\.cancel/);
  assert.match(queueSource, /job\.reconcile/);
  assert.match(queueSource, /job\.switchProvider/);
  assert.match(settingsSource, /backup\.import/);
  assert.match(settingsSource, /template\.exportText/);
  assert.match(recipesSource, /template\.adoptExact/);
  assert.match(recipesSource, /generationExtraPromptAutomatic/);
});

test('M4 (0.1.67.83/89): Native Search, Execution, Budget, Structure, Storyboard & Drafts run with zero iframes', () => {
  const execSource = readFileSync(new URL('../src/ui/next/components/NextExecutionModal.tsx', import.meta.url), 'utf8');
  const budgetSource = readFileSync(new URL('../src/ui/next/components/NextBudgetModal.tsx', import.meta.url), 'utf8');
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');

  assert.match(nextAppSource, /<NextSearchModal/);
  assert.match(nextAppSource, /<NextExecutionModal/);
  assert.match(nextAppSource, /<NextBudgetModal/);
  assert.match(nextAppSource, /<CategoryReversePanel/);
  assert.match(nextAppSource, /<NextStructureModal/);
  assert.match(nextAppSource, /<NextDraftsModal/);
  assert.match(execSource, /job\.prepare/);
  assert.match(budgetSource, /evolinkPromptTokenBudget/);
});

test('M5 (0.1.67.84/89): ColorStudio, Native Storyboard, Rose-White VerticalConfigurator/ArtStyle/PortraitLook & CharacterProduction run in-process with zero iframes', () => {
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');
  assert.match(nextAppSource, /<ColorStudio/);
  assert.match(nextAppSource, /<NextStoryboardModal/);
  assert.match(nextAppSource, /<VerticalConfigurator/);
  assert.match(nextAppSource, /<ArtStyleEditor/);
  assert.match(nextAppSource, /<PortraitLookReadOnly/);
  assert.match(nextAppSource, /<LegacyCharactersProduction/);
  assert.match(nextCssSource, /\.yz-native-tool-surface \.vc-workspace/);
});

test('M6 (0.1.67.85/96): NextApp has zero LegacyToolHost, zero iframes, and satisfies Codex P0/P1 acceptance fixes', () => {
  const nextAppSource = readFileSync(new URL('../src/ui/next/NextApp.tsx', import.meta.url), 'utf8');
  const buildScript = readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  const storyboardSource = readFileSync(new URL('../src/ui/next/components/NextStoryboardModal.tsx', import.meta.url), 'utf8');
  const settingsSource = readFileSync(new URL('../src/ui/next/components/NextSettingsModal.tsx', import.meta.url), 'utf8');
  const draftsSource = readFileSync(new URL('../src/ui/next/components/NextDraftsModal.tsx', import.meta.url), 'utf8');
  const budgetSource = readFileSync(new URL('../src/ui/next/components/NextBudgetModal.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(nextAppSource, /LegacyToolHost/);
  assert.doesNotMatch(nextAppSource, /<iframe\b/);
  assert.match(buildScript, /loader:\s*\{'\.css':\s*'empty'\}/);
  assert.match(nextCssSource, /\.yz-native-tool-surface \.category-reverse-panel/);
  assert.match(nextCssSource, /\.yz-native-tool-surface \.cs-studio/);
  // Codex P0/P1 fixes:
  assert.match(nextAppSource, /artNeedsApproval/);
  assert.match(nextAppSource, /artApprovalKey/);
  assert.match(nextAppSource, /<NextPosewareModal/);
  assert.match(storyboardSource, /storyboardShotIds:/);
  assert.match(storyboardSource, /if \(!res\.saved\)/);
  assert.match(settingsSource, /useState<'keep' \| 'copy'>\('keep'\)/);
  assert.match(draftsSource, /'create'/);
  assert.match(draftsSource, /'read'/);
  assert.match(budgetSource, /一键清除/);
});
