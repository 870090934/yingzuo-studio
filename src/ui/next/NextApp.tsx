import {useCallback,useEffect,useMemo,useState} from 'react';
import {Banner,Button,Theme} from '@astryxdesign/core';
import {neutralTheme} from '@astryxdesign/theme-neutral';
import {AlertTriangle,RefreshCw} from 'lucide-react';
import type {AppState,AssetMeta,Batch,CreateRequest,Creation,GenerationInputs,ModificationReference,PreparationKind,Provider,Ratio} from '../../shared/types';
import {ACTIVE_STATUSES,identitySnapshot} from '../../shared/domain';
import {normalizeGenerationInputs,normalizeOutputs} from '../../shared/preparation';
import {DEFAULT_PRESERVE_OPTIONS,effectivePreserveSelection,normalizePreserveSelection} from '../../shared/requirements';
import {shootingPreserve} from '../../shared/shooting-sheet';
import {selectedWorkbenchCardIds} from '../../shared/workbench-reference';
import {hasStructureResult,mergeStructurePrompt} from '../../shared/structure-analysis';
import {
  artApprovalKey,
  artChoices,
  artContextIssue,
  artNeedsApproval,
  artTargetLabel,
  type ArtContext,
} from '../../shared/art-style/recipe';
import type {EvolinkOptions} from '../../shared/evolink';
import type {StoryboardPlan} from '../../shared/storyboard';

const SCENE_ID = 'scene_styling';
import type {ImagePreparationKind} from '../preparationReferences';
import {fileDataUrl} from '../api';
import {getTransport} from './state/transport';
import {useStudioStore} from './state/useStudioStore';
import {useWorkspaceLayout,type NextTopPage} from './state/useWorkspaceLayout';
import {TopBar} from './components/TopBar';
import {DirectorRail} from './components/DirectorRail';
import {MaterialsColumn} from './components/MaterialsColumn';
import {EditorColumn} from './components/EditorColumn';
import {WorksColumn} from './components/WorksColumn';
import {NextAssetsPage} from './components/NextAssetsPage';
import {NextCharactersPage} from './components/NextCharactersPage';
import {NextLibraryPage} from './components/NextLibraryPage';
import {NextReferencePickerModal,type NextReferenceSlot} from './components/NextReferencePickerModal';
import {NextAssetDetailModal} from './components/NextAssetDetailModal';
import {NextRelationsModal} from './components/NextRelationsModal';
import {NextContinueModal} from './components/NextContinueModal';
import {NextQueueModal} from './components/NextQueueModal';
import {NextSettingsModal} from './components/NextSettingsModal';
import {NextRecipesModal,type RecipesTab} from './components/NextRecipesModal';
import {NextSearchModal} from './components/NextSearchModal';
import {NextExecutionModal} from './components/NextExecutionModal';
import {NextBudgetModal} from './components/NextBudgetModal';
import {NextToolModal} from './components/NextToolModal';
import {NextAssetPickerDialog} from './components/NextAssetPickerDialog';
import {NextStructureModal} from './components/NextStructureModal';
import {NextStoryboardModal} from './components/NextStoryboardModal';
import {NextDraftsModal} from './components/NextDraftsModal';
import {NextPosewareModal} from './components/NextPosewareModal';
import {NextDirectorConfigModal} from './components/NextDirectorConfigModal';
import {NextCompareModal} from './components/NextCompareModal';
import {NextRecipeDistillModal} from './components/NextRecipeDistillModal';
import {QuickRecipesModal} from './components/QuickRecipesModal';
import {CategoryReversePanel} from '../category-reverse/CategoryReversePanel';
import {Studio as ColorStudio} from '../color-studio/Studio';
import {VerticalConfigurator} from '../VerticalConfigurator';
import {ArtStyleEditor} from '../ArtStyleEditor';
import {PortraitLookReadOnly} from '../portrait-look/PortraitLookReadOnly';
import {Characters as LegacyCharactersProduction} from '../Characters';
import {ART_STYLE_ID} from '../../shared/art-style/catalog';
import {ResizeHandle} from './components/ResizeHandle';

export function NextApp() {
  const {layout, toggleTheme, toggleDirector, setColumnWidth} = useWorkspaceLayout();
  const {state, bridgeStatus, loading, error, savingDraft, refresh, saveDraft, patchQuickPrefs, patchEvolink} =
    useStudioStore();
  const [page, setPage] = useState<NextTopPage>('workbench');
  const [visitedPages, setVisitedPages] = useState<Set<Exclude<NextTopPage, 'workbench'>>>(() => new Set());
  const [focusCardId, setFocusCardId] = useState<string | undefined>();
  const [selectedAssetId, setSelectedAssetId] = useState<string | undefined>();
  const [quickRecipesOpen, setQuickRecipesOpen] = useState(false);
  const [refPicker, setRefPicker] = useState<{slot: NextReferenceSlot; group?: string} | undefined>();
  const [detailAssetId, setDetailAssetId] = useState<string | undefined>();
  const [detailOrderedIds, setDetailOrderedIds] = useState<string[] | undefined>();
  const [compareIds, setCompareIds] = useState<string[] | undefined>();
  const [distillTarget, setDistillTarget] = useState<{asset: AssetMeta; creation?: Creation} | undefined>();
  const [relationsAssetId, setRelationsAssetId] = useState<string | undefined>();
  const [continueTarget, setContinueTarget] = useState<{creation: Creation; mode: 'continue' | 'edit'} | undefined>();
  const [queueModal, setQueueModal] = useState<{open: boolean; jobId?: string}>({open: false});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recipesModal, setRecipesModal] = useState<{open: boolean; tab: RecipesTab; draftPrompt?: string}>({
    open: false,
    tab: 'generation',
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [executionModal, setExecutionModal] = useState<{action: 'prepare' | 'pipeline'; batch: Batch} | undefined>();
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [posewareOpen, setPosewareOpen] = useState(false);
  const [directorConfigOpen, setDirectorConfigOpen] = useState(false);
  const [directorConfigRev, setDirectorConfigRev] = useState(0);
  const [directorReview, setDirectorReview] = useState<
    {assetId: string; assetName: string; revision: string; seq: number} | undefined
  >();
  const [artReview, setArtReview] = useState<
    {approval: string; targets: string[]; storyboard?: StoryboardPlan} | undefined
  >();
  const [inProcessTool, setInProcessTool] = useState<
    | {
        kind:
          | 'category-reverse'
          | 'structure'
          | 'draft'
          | 'color-studio'
          | 'series'
          | 'professional-owner'
          | 'characters-production';
        sourceId?: string;
        jobId?: string;
        owner?: string;
        cardId?: string;
      }
    | undefined
  >();
  const [toast, setToast] = useState<{text: string; error?: boolean} | undefined>();
  const [generating, setGenerating] = useState(false);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({text, error: isError});
    window.setTimeout(() => {
      setToast(current => (current?.text === text ? undefined : current));
    }, isError ? 8000 : 4200);
  }, []);

  const handlePageChange = useCallback((next: NextTopPage) => {
    setPage(next);
    if (next !== 'workbench') {
      setVisitedPages(prev => {
        if (prev.has(next)) return prev;
        const copy = new Set(prev);
        copy.add(next);
        return copy;
      });
    }
  }, []);

  const openDrawer = useCallback((tool: string, extra?: Record<string, string>) => {
    if (tool.startsWith('reference-')) {
      const slot = tool.slice('reference-'.length) as NextReferenceSlot;
      setRefPicker({slot, group: extra?.group});
      return;
    }
    if (tool === 'relations' && extra?.id) {
      setRelationsAssetId(extra.id);
      return;
    }
    if (tool === 'queue') {
      setQueueModal({open: true});
      return;
    }
    if (tool === 'job-detail') {
      setQueueModal({open: true, jobId: extra?.id});
      return;
    }
    if (tool === 'settings') {
      setSettingsOpen(true);
      return;
    }
    if (tool === 'recipes') {
      setRecipesModal({open: true, tab: 'generation'});
      return;
    }
    if (tool === 'editor-recipe') {
      setRecipesModal({open: true, tab: 'generation', draftPrompt: state?.draft.prompt ?? ''});
      return;
    }
    if (tool === 'editor-reverse') {
      setRecipesModal({open: true, tab: 'reverse'});
      return;
    }
    if (tool === 'editor-fixed-prompt') {
      setRecipesModal({open: true, tab: 'fixed'});
      return;
    }
    if (tool === 'search') {
      setSearchOpen(true);
      return;
    }
    if (tool === 'budget') {
      setBudgetOpen(true);
      return;
    }
    if (tool === 'prepare' || tool === 'pipeline') {
      setExecutionModal({
        action: tool,
        batch: extra?.batchMode === 'series' ? 'series' : 'variants',
      });
      return;
    }
    if (tool === 'category-reverse' || tool === 'structure' || tool === 'draft') {
      setInProcessTool({kind: tool, sourceId: extra?.source});
      return;
    }
    if (tool === 'color-studio') {
      setInProcessTool({kind: 'color-studio', sourceId: extra?.source});
      return;
    }
    if (tool === 'series') {
      setInProcessTool({kind: 'series'});
      return;
    }
    if (tool === 'professional-owner') {
      setInProcessTool({kind: 'professional-owner', owner: extra?.owner || extra?.id});
      return;
    }
    if (tool === 'characters') {
      if (extra?.id) setFocusCardId(extra.id);
      handlePageChange('people');
      return;
    }
    if (tool === 'assets') {
      if (extra?.id) setDetailAssetId(extra.id);
      else handlePageChange('assets');
      return;
    }
    if (tool === 'libraries') {
      handlePageChange('library');
      return;
    }
    showToast(`未识别的工具入口：${tool}`, true);
  }, [state?.draft.prompt, handlePageChange, showToast]);

  // Respond to webpage hover quick-capture-settings query so webpage capture never times out (P0).
  useEffect(() => {
    const runtime = globalThis.chrome?.runtime;
    if (!runtime?.onMessage) return;
    const listener = (
      message: {portraitStudio?: number; event?: string; target?: string; kind?: string},
      sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void,
    ) => {
      if (
        message?.portraitStudio !== 1 ||
        message.event !== 'quick-capture-settings' ||
        sender?.id !== runtime.id ||
        message.target !== 'standalone' ||
        !state
      ) {
        return;
      }
      const mode = state.prefs.quick.mode;
      const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
      const outputs = normalizeOutputs(state.draft.outputs ?? state.prefs.quick.outputs);
      sendResponse({
        ok: true,
        data: {
          provider: state.prefs.quick.provider ?? 'evolink',
          reverseProvider: state.prefs.quick.reverseProvider,
          mode,
          ratio: state.prefs.quick.ratio ?? '3:4',
          count: state.prefs.quick.count ?? 1,
          batch: state.draft.batch ?? state.prefs.quick.batch ?? 'variants',
          characterId: inputs.identity ? state.prefs.quick.characterId : '',
          reverseTemplateId: state.prefs.quick.reverseTemplateId,
          prompt: state.draft.prompt ?? '',
          inputs,
          outputs,
          variables: state.prefs.quick.variables ?? {},
          preserveFrom: state.prefs.quick.preserveFrom,
          modifications: state.prefs.quick.modifications,
          modificationReferences: state.prefs.quick.modificationReferences,
        },
      });
      return true;
    };
    runtime.onMessage.addListener(listener);
    return () => {
      try {
        runtime.onMessage.removeListener(listener);
      } catch {
        // Ignore invalidated context.
      }
    };
  }, [state]);

  // Keyboard shortcuts (Ctrl+K search, layered Esc respecting top-most native <dialog>)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.isComposing) {
        event.preventDefault();
        openDrawer('search');
      } else if (event.key === 'Escape') {
        if (document.querySelector('dialog[open]')) return;
        if (searchOpen) {
          setSearchOpen(false);
        } else if (executionModal) {
          setExecutionModal(undefined);
        } else if (budgetOpen) {
          setBudgetOpen(false);
        } else if (inProcessTool) {
          setInProcessTool(undefined);
        } else if (continueTarget) {
          setContinueTarget(undefined);
        } else if (relationsAssetId) {
          setRelationsAssetId(undefined);
        } else if (detailAssetId) {
          setDetailAssetId(undefined);
        } else if (refPicker) {
          setRefPicker(undefined);
        } else if (queueModal.open) {
          setQueueModal({open: false});
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (recipesModal.open) {
          setRecipesModal(prev => ({...prev, open: false}));
        } else if (quickRecipesOpen) {
          setQuickRecipesOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, executionModal, budgetOpen, inProcessTool, continueTarget, relationsAssetId, detailAssetId, refPicker, queueModal.open, settingsOpen, recipesModal.open, quickRecipesOpen, openDrawer]);

  const activeTaskCount = useMemo(
    () => (state?.jobs ?? []).filter(job => ACTIVE_STATUSES.has(job.status)).length,
    [state?.jobs],
  );
  const attentionTaskCount = useMemo(
    () => (state?.jobs ?? []).filter(job => job.status === 'interrupted' || job.status === 'failed').length,
    [state?.jobs],
  );

  const batch: Batch = state?.draft.batch ?? state?.prefs.quick.batch ?? 'variants';

  const handleBatchChange = useCallback(
    async (nextBatch: Batch) => {
      const res = await saveDraft(draft => ({...draft, batch: nextBatch}));
      if (!res.saved && res.error) showToast(res.error, true);
      if (nextBatch === 'series') {
        openDrawer('series');
      }
    },
    [saveDraft, showToast, openDrawer],
  );

  const handleUpdateInputs = useCallback(
    async (updater: (inputs: GenerationInputs) => GenerationInputs) => {
      if (!state) return;
      const mode = state.prefs.quick.mode;
      let nextIdentity: boolean | undefined;
      const res = await saveDraft(draft => {
        const current = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
        const updated = updater(current);
        if (updated.identity !== current.identity) nextIdentity = updated.identity;
        return {...draft, inputs: updated};
      });
      if (!res.saved && res.error) {
        showToast(res.error, true);
        return;
      }
      // Sync identity toggle to prefs.quick.inputs per AGENTS.md 0.1.30
      if (nextIdentity !== undefined) {
        const prevQuickInputs = normalizeGenerationInputs(state.prefs.quick.inputs, mode);
        if (prevQuickInputs.identity !== nextIdentity) {
          await getTransport()
            .rpc('prefs.save', {
              prefs: {
                quick: {
                  inputs: {...prevQuickInputs, identity: nextIdentity},
                },
              },
            })
            .catch(() => {});
        }
      }
    },
    [state, saveDraft, showToast],
  );

  const handleApplyCards = useCallback(
    async (nextIds: string[]) => {
      if (!state) return;
      try {
        const expectedIds = selectedWorkbenchCardIds(state);
        await getTransport().rpc('card.applySelection', {ids: nextIds, expectedIds});
        await refresh(true);
      } catch (reason) {
        showToast(reason instanceof Error ? reason.message : '更新人物卡选择失败', true);
      }
    },
    [state, refresh, showToast],
  );

  const handleSavePrompt = useCallback(
    async (nextPrompt: string, autoCheckRecipe: boolean): Promise<boolean> => {
      if (!state) return false;
      const mode = state.prefs.quick.mode;
      const res = await saveDraft(draft => {
        const current = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
        return {
          ...draft,
          prompt: nextPrompt,
          promptEdited: true,
          inputs: autoCheckRecipe ? {...current, recipe: true} : current,
        };
      });
      if (!res.saved && res.error) showToast(res.error, true);
      return res.saved;
    },
    [state, saveDraft, showToast],
  );

  const handleRemoveParameterBlock = useCallback(
    async (ownerId: string) => {
      await handleUpdateInputs(prev => ({
        ...prev,
        parameters: (prev.parameters ?? []).filter(block => block.id !== ownerId),
      }));
    },
    [handleUpdateInputs],
  );

  const handleToggleOutput = useCallback(
    async (kind: PreparationKind) => {
      if (!state) return;
      const res = await saveDraft(draft => {
        const current = normalizeOutputs(draft.outputs ?? state.prefs.quick.outputs);
        const next = current.includes(kind) ? current.filter(k => k !== kind) : [...current, kind];
        return {...draft, outputs: next};
      });
      if (!res.saved && res.error) showToast(res.error, true);
    },
    [state, saveDraft, showToast],
  );

  // Adding/dropping sample images: appends to extraSourceIds when sourceId already exists;
  // setting a brand-new first sample clears old auto-bound preparation jobs & auto-generated reverse prompt (AGENTS.md 0.1.23).
  const handleDropSourceFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      try {
        const addedIds: string[] = [];
        for (const file of files) {
          const dataUrl = await fileDataUrl(file);
          const added = await getTransport().rpc<{id: string}>('asset.add', {
            dataUrl,
            name: file.name || '本地样片',
            setDraft: false,
          });
          addedIds.push(added.id);
        }
        const mode = state?.prefs.quick.mode ?? 'reference';
        const res = await saveDraft(draft => {
          const current = normalizeGenerationInputs(draft.inputs ?? state?.prefs.quick.inputs, mode);
          if (draft.sourceId) {
            const existing = new Set([draft.sourceId, ...(current.extraSourceIds ?? [])]);
            const nextExtra = [...(current.extraSourceIds ?? [])];
            for (const id of addedIds) {
              if (!existing.has(id)) {
                existing.add(id);
                nextExtra.push(id);
              }
            }
            return {
              ...draft,
              inputs: {
                ...current,
                source: true,
                extraSourceIds: nextExtra.length ? nextExtra : undefined,
              },
            };
          }
          const [firstId, ...restIds] = addedIds;
          const clearAutoPrompt = Boolean(draft.promptSourceId && !draft.promptEdited);
          return {
            ...draft,
            sourceId: firstId,
            ...(clearAutoPrompt ? {prompt: '', promptSourceId: undefined} : {}),
            preparationJobs: undefined,
            inputs: {
              ...current,
              source: true,
              extraSourceIds: restIds.length ? restIds : undefined,
              decomposeId: draft.preparationJobs?.decompose ? undefined : current.decomposeId,
              whiteId: draft.preparationJobs?.white ? undefined : current.whiteId,
              sketchId: draft.preparationJobs?.sketch ? undefined : current.sketchId,
            },
          };
        });
        if (!res.saved && res.error) showToast(res.error, true);
        else
          showToast(
            addedIds.length > 1
              ? `已导入 ${addedIds.length} 张样片`
              : `已导入样片「${files[0].name || '剪贴板图片'}」`,
          );
      } catch (reason) {
        showToast(reason instanceof Error ? reason.message : '导入样片失败', true);
      }
    },
    [state, saveDraft, showToast],
  );

  const anyModalOpen = Boolean(
    searchOpen ||
      executionModal ||
      budgetOpen ||
      inProcessTool ||
      continueTarget ||
      relationsAssetId ||
      detailAssetId ||
      refPicker ||
      queueModal.open ||
      settingsOpen ||
      recipesModal.open ||
      quickRecipesOpen,
  );

  // Global workbench Ctrl+V image paste -> sample (supports multi-image append, never swallows plain text, yields to DirectorChat / modals)
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (page !== 'workbench' || anyModalOpen || document.querySelector('dialog[open]')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('aside[aria-label="导演助手"]')) return;
      const files = Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      event.preventDefault();
      void handleDropSourceFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [page, anyModalOpen, handleDropSourceFiles]);

  const handleChangeQuickPrefs = useCallback(
    async (patch: {provider?: Provider; ratio?: Ratio; count?: number}) => {
      const res = await patchQuickPrefs(() => patch);
      if (!res.saved && res.error) showToast(res.error, true);
    },
    [patchQuickPrefs, showToast],
  );

  const handleChangeEvolink = useCallback(
    async (patch: Partial<EvolinkOptions>) => {
      const res = await patchEvolink(patch);
      if (!res.saved && res.error) showToast(res.error, true);
    },
    [patchEvolink, showToast],
  );

  const handleSaveModifications = useCallback(
    async (modifications: string): Promise<boolean> => {
      const res = await patchQuickPrefs(() => ({modifications}));
      if (!res.saved && res.error) showToast(res.error, true);
      return res.saved;
    },
    [patchQuickPrefs, showToast],
  );

  const handleTogglePreserve = useCallback(
    async (group: 'identity' | 'reference', tag: string) => {
      const res = await patchQuickPrefs(quick => {
        const current = normalizePreserveSelection(quick.preserveFrom);
        const list = current[group];
        const nextList = list.includes(tag) ? list.filter(item => item !== tag) : [...list, tag];
        return {preserveFrom: {...current, [group]: nextList}};
      });
      if (!res.saved && res.error) showToast(res.error, true);
    },
    [patchQuickPrefs, showToast],
  );

  const handleUpdatePreserveOptions = useCallback(
    async (group: 'identity' | 'reference', nextTags: string[]) => {
      const res = await patchQuickPrefs(quick => {
        const currentOptions = {
          identity: quick.preserveOptions?.identity ?? [...DEFAULT_PRESERVE_OPTIONS.identity],
          reference: quick.preserveOptions?.reference ?? [...DEFAULT_PRESERVE_OPTIONS.reference],
        };
        const currentSelected = normalizePreserveSelection(quick.preserveFrom);
        const filteredSelected = currentSelected[group].filter(tag => nextTags.includes(tag));
        return {
          preserveOptions: {...currentOptions, [group]: nextTags},
          preserveFrom: {...currentSelected, [group]: filteredSelected},
        };
      });
      if (!res.saved && res.error) showToast(res.error, true);
    },
    [patchQuickPrefs, showToast],
  );

  const handleUpdateModificationRefs = useCallback(
    async (nextRefs: ModificationReference[]) => {
      if (!state) return;
      try {
        await getTransport().rpc('prefs.save', {
          prefs: {quick: {modificationReferences: nextRefs}},
        });
        await refresh(true);
      } catch (reason) {
        showToast(reason instanceof Error ? reason.message : '更新修改参考图失败', true);
      }
    },
    [state, refresh, showToast],
  );

  const handleAddModificationRefs = useCallback(
    async (assetIds: string[]) => {
      if (!state || !assetIds.length) return;
      const existing = state.prefs.quick.modificationReferences ?? [];
      const existingSet = new Set(existing.map(item => item.assetId));
      const added: ModificationReference[] = [];
      for (const id of assetIds) {
        if (!existingSet.has(id)) {
          existingSet.add(id);
          added.push({assetId: id, instruction: ''});
        }
      }
      if (!added.length) return;
      await handleUpdateModificationRefs([...existing, ...added]);
      showToast(`已添加 ${added.length} 张修改参考图`);
    },
    [state, handleUpdateModificationRefs, showToast],
  );

  const handleUseAssetAsReference = useCallback(
    async (assetId: string, kind: ImagePreparationKind) => {
      if (!state) return;
      const mode = state.prefs.quick.mode;
      const res = await saveDraft(draft => {
        const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
        const nextPrep = draft.preparationJobs ? {...draft.preparationJobs} : undefined;
        if (nextPrep) delete nextPrep[kind];
        if (kind === 'white') return {...draft, preparationJobs: nextPrep, inputs: {...cur, white: true, whiteId: assetId}};
        if (kind === 'sketch') return {...draft, preparationJobs: nextPrep, inputs: {...cur, sketch: true, sketchId: assetId}};
        return {...draft, preparationJobs: nextPrep, inputs: {...cur, decompose: true, decomposeId: assetId}};
      });
      if (!res.saved && res.error) showToast(res.error, true);
      else showToast(kind === 'white' ? '已设为白模参考' : kind === 'sketch' ? '已设为线稿参考' : '已设为拆解参考');
    },
    [state, saveDraft, showToast],
  );

  const handleSaveDefaultQuick = useCallback(async () => {
    if (!state) return;
    try {
      const mode = state.prefs.quick.mode;
      const inputs = normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, mode);
      const outputs = normalizeOutputs(state.draft.outputs ?? state.prefs.quick.outputs);
      await getTransport().rpc('prefs.save', {
        prefs: {quick: {inputs, outputs, batch}},
      });
      await refresh(true);
      showToast('已保存为默认快捷设置，网页悬浮生成将同步使用');
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : '保存默认快捷设置失败', true);
    }
  }, [state, batch, refresh, showToast]);

  const buildArtContext = useCallback((current: AppState, inputs: GenerationInputs): ArtContext => {
    const main = current.prefs.quick.characterId;
    const ids = inputs.identity && main ? [...new Set([main, ...(inputs.additionalCardIds ?? [])])] : [];
    const people = ids.flatMap(id => {
      const card = current.cards.find(item => item.id === id && !item.deletedAt);
      try {
        return card ? [identitySnapshot(card)] : [];
      } catch {
        return [];
      }
    });
    return {
      baseId: inputs.source ? current.draft.sourceId : undefined,
      scene: inputs.parameters?.find(block => block.id === SCENE_ID)?.scene,
      people,
    };
  }, []);

  const handleGenerate = useCallback(
    async (
      action: 'prepare' | 'pipeline' | 'generate',
      overrides?: {storyboard?: StoryboardPlan; artStyleApproval?: string},
    ): Promise<boolean> => {
      if (!state) return false;
      if (action === 'prepare' || action === 'pipeline') {
        openDrawer(action, {batchMode: batch});
        return false;
      }
      setGenerating(true);
      try {
        // Authoritative readback from background so post-save generation never uses stale React closure state (P0).
        const live = await getTransport().rpc<AppState>('state');
        const mode = live.prefs.quick.mode;
        const inputs = normalizeGenerationInputs(live.draft.inputs ?? live.prefs.quick.inputs, mode);
        const liveBatch: Batch = overrides?.storyboard ? 'series' : (live.draft.batch ?? live.prefs.quick.batch ?? 'variants');
        const storyboard = overrides?.storyboard ?? (liveBatch === 'series' ? live.draft.storyboard : undefined);
        const rawPreserve = normalizePreserveSelection(live.prefs.quick.preserveFrom);
        const activePreserve = shootingPreserve(effectivePreserveSelection(rawPreserve, inputs.identity), inputs);
        const usePanel = inputs.generationRecipeId ? inputs.includePanelPrompt !== false : true;

        // Art style approval check (P1)
        const art = inputs.parameters?.find(block => block.id === ART_STYLE_ID)?.artStyle;
        let artStyleApproval: string | undefined;
        if (art) {
          const ctx = buildArtContext(live, inputs);
          const issue = artContextIssue(art.choice, ctx);
          if (issue) throw new Error(issue);
          if (storyboard && artNeedsApproval(art.choice)) {
            throw new Error('需要确认范围的艺术转译请从单图工作台生成');
          }
          if (artNeedsApproval(art.choice)) {
            const approval = artApprovalKey(art.choice, ctx);
            if (overrides?.artStyleApproval !== approval) {
              setArtReview({
                approval,
                targets: [...new Set(artChoices(art.choice).map(([, layer]) => artTargetLabel(layer.target)))],
                storyboard: overrides?.storyboard,
              });
              return false;
            }
            artStyleApproval = approval;
          }
        }

        const req: CreateRequest = {
          kind: 'generate',
          provider: live.prefs.quick.provider ?? 'evolink',
          mode,
          ratio: live.prefs.quick.ratio ?? '3:4',
          count: live.prefs.quick.count ?? 1,
          batch: liveBatch,
          prompt: usePanel ? (live.draft.prompt ?? '').trim() : '',
          sourceId: live.draft.sourceId,
          characterId: live.prefs.quick.characterId,
          reverseTemplateId: live.prefs.quick.reverseTemplateId,
          inputs,
          variables: live.prefs.quick.variables ?? {},
          preserve: [...new Set([...activePreserve.identity, ...activePreserve.reference])],
          preserveFrom: activePreserve,
          modifications: live.prefs.quick.modifications,
          modificationReferences: live.prefs.quick.modificationReferences,
          ...(storyboard ? {storyboard} : {}),
          ...(artStyleApproval ? {artStyleApproval} : {}),
        };
        if (live.lookGeneration?.active) {
          const view = await getTransport().rpc<{binding: unknown} | null>('portraitLook.generationPreview', {
            schema: 1,
            request: req,
          });
          if (!view) {
            await refresh(true);
            throw new Error('人像风格草稿已变化，请重新点击生成');
          }
          await getTransport().rpc('job.create', {request: req, lookBinding: view.binding});
        } else {
          await getTransport().rpc('job.create', {request: req});
        }
        showToast(
          storyboard
            ? `系列分镜已派发（${storyboard.shots.length} 镜），可在右侧作品区与任务中心查看进度`
            : '生成任务已提交，可在右侧作品区与任务中心查看进度',
        );
        await refresh(true);
        return true;
      } catch (reason) {
        showToast(reason instanceof Error ? reason.message : '提交生成任务失败', true);
        return false;
      } finally {
        setGenerating(false);
      }
    },
    [state, batch, buildArtContext, openDrawer, refresh, showToast],
  );

  const handleUseAssetAsSource = useCallback(
    async (assetId: string) => {
      if (!state) return;
      const mode = state.prefs.quick.mode;
      const res = await saveDraft(draft => {
        const current = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, mode);
        const clearAutoPrompt = Boolean(draft.promptSourceId && !draft.promptEdited);
        return {
          ...draft,
          sourceId: assetId,
          ...(clearAutoPrompt ? {prompt: '', promptSourceId: undefined} : {}),
          preparationJobs: undefined,
          inputs: {
            ...current,
            source: true,
            extraSourceIds: undefined,
            decomposeId: draft.preparationJobs?.decompose ? undefined : current.decomposeId,
            whiteId: draft.preparationJobs?.white ? undefined : current.whiteId,
            sketchId: draft.preparationJobs?.sketch ? undefined : current.sketchId,
          },
        };
      });
      if (!res.saved && res.error) {
        showToast(res.error, true);
      } else {
        showToast('已设为当前样片，并切换回主工作台');
        setPage('workbench');
      }
    },
    [state, saveDraft, showToast],
  );

  const handleReviewWithDirector = useCallback(
    (assetId: string) => {
      if (!state) return;
      const asset = state.assets.find(a => a.id === assetId && !a.deletedAt);
      if (!asset) return;
      setPage('workbench');
      if (!layout.directorOpen) toggleDirector();
      setDirectorReview(prev => ({
        assetId: asset.id,
        assetName: asset.name,
        revision: String(asset.createdAt),
        seq: (prev?.seq ?? 0) + 1,
      }));
      showToast(`已将「${asset.name}」送入左侧导演台准备复盘`);
    },
    [state, layout.directorOpen, toggleDirector, showToast],
  );

  const handleVisionNameAsset = useCallback(
    async (assetId: string) => {
      showToast('正在用 Gemini CLI 看图起名…');
      try {
        const res = await getTransport().rpc<{title: string; tags: string[]} | null>('asset.visionName', {id: assetId});
        if (res?.title) {
          await refresh(true);
          showToast(`已命名：${res.title}${res.tags.length ? `（${res.tags.join(' / ')}）` : ''}`);
        } else {
          showToast('未获取到新标题', true);
        }
      } catch (reason) {
        showToast(reason instanceof Error ? reason.message : 'AI 看图命名失败', true);
      }
    },
    [refresh, showToast],
  );

  const handleSwitchLegacy = useCallback(() => {
    const url = new URL(location.href);
    url.searchParams.set('ui', 'legacy');
    location.href = url.toString();
  }, []);

  return (
    <Theme theme={neutralTheme} mode={layout.theme}>
      <div
        data-astryx-theme="neutral"
        className="w-full h-full flex flex-col bg-body text-primary overflow-hidden"
      >
        <TopBar
          page={page}
          onPageChange={handlePageChange}
          batch={batch}
          onBatchChange={next => void handleBatchChange(next)}
          directorOpen={layout.directorOpen}
          onToggleDirector={toggleDirector}
          activeTaskCount={activeTaskCount}
          attentionTaskCount={attentionTaskCount}
          bridgeConnected={bridgeStatus?.connected}
          theme={layout.theme}
          onToggleTheme={toggleTheme}
          onOpenSearch={() => openDrawer('search')}
          onOpenQueue={() => openDrawer('queue')}
          onOpenSettings={() => openDrawer('settings')}
          onOpenTool={tool => openDrawer(tool)}
          onSwitchLegacy={handleSwitchLegacy}
        />

        {error && (
          <div className="px-4 py-2 bg-surface border-b border-[var(--color-border)]">
            <Banner
              status="error"
              title="本机资料读取异常"
              description={error}
              endContent={<Button variant="secondary" size="sm" label="重试读取" onClick={() => void refresh()} />}
            />
          </div>
        )}

        {loading && !state ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-secondary">
            <RefreshCw className="w-5 h-5 animate-spin text-accent" />
            <span className="text-xs">正在加载映作工作台资料…</span>
          </div>
        ) : !state ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertTriangle className="w-8 h-8 text-accent" />
            <div className="text-sm font-semibold text-primary">暂时无法连接到映作后台</div>
            <p className="text-xs text-secondary max-w-md">{error || '请确认扩展处于启用状态，或点击重试。'}</p>
            <div className="flex items-center gap-2">
              <Button variant="primary" size="md" label="重新连接" onClick={() => void refresh()} />
              <Button variant="secondary" size="md" label="切回旧版界面" onClick={handleSwitchLegacy} />
            </div>
          </div>
        ) : (
          <>
            {/* Native Rose-White 2K Professional Library Page (kept alive once visited) */}
            {(page === 'library' || visitedPages.has('library')) && (
              <NextLibraryPage
                state={state}
                hidden={page !== 'library'}
                onRefresh={() => refresh(true)}
                onOpenConfigurator={ownerId => openDrawer('professional-owner', {owner: ownerId})}
                onRemoveOwner={handleRemoveParameterBlock}
                onNotify={showToast}
              />
            )}

            {/* Native Rose-White 2K Characters Page (kept alive once visited) */}
            {(page === 'people' || visitedPages.has('people')) && (
              <NextCharactersPage
                state={state}
                hidden={page !== 'people'}
                focusCardId={focusCardId}
                onRefresh={() => refresh(true)}
                onApplyCards={handleApplyCards}
                onOpenLegacyCharacters={cardId => setInProcessTool({kind: 'characters-production', cardId})}
                onNotify={showToast}
              />
            )}

            {/* Native Rose-White 2K Assets Page (kept alive once visited) */}
            {(page === 'assets' || visitedPages.has('assets')) && (
              <NextAssetsPage
                state={state}
                hidden={page !== 'assets'}
                onRefresh={() => refresh(true)}
                onOpenAsset={(assetId, ordered) => {
                  setDetailOrderedIds(ordered);
                  setDetailAssetId(assetId);
                }}
                onOpenCompare={ids => setCompareIds(ids)}
                onOpenRelations={assetId => setRelationsAssetId(assetId)}
                onOpenContinue={(creation, mode) => setContinueTarget({creation, mode})}
                onOpenColorStudio={assetId => setInProcessTool({kind: 'color-studio', sourceId: assetId})}
                onUseAsSource={handleUseAssetAsSource}
                onOpenLegacyAssets={() => setPosewareOpen(true)}
                onNotify={showToast}
              />
            )}

            {/* Main Workbench */}
            <main
              hidden={page !== 'workbench'}
              className={`flex-1 min-h-0 flex overflow-hidden ${page !== 'workbench' ? 'hidden' : ''}`}
            >
              {/* Far Left: Collapsible Director Rail */}
              <DirectorRail
                open={layout.directorOpen}
                width={layout.directorWidth}
                contextKey={`workbench:${state.draft.sourceId ?? 'none'}:${state.prefs.quick.characterId}`}
                reviewRequest={directorReview}
                configRevision={directorConfigRev}
                onOpenConfig={() => setDirectorConfigOpen(true)}
                onToggle={toggleDirector}
                onPrepare={async () => {
                  await refresh(true);
                }}
                onOpenAsset={assetId => setDetailAssetId(assetId)}
                onOpenRelations={assetId => openDrawer('relations', {id: assetId})}
              />

              {layout.directorOpen && (
                <ResizeHandle
                  label="调整导演栏宽度"
                  onDelta={dx => setColumnWidth('directorWidth', layout.directorWidth + dx)}
                />
              )}

              {/* Core Area 1: Materials */}
              <MaterialsColumn
                state={state}
                width={layout.materialsWidth}
                selectedAssetId={selectedAssetId}
                onSelectAsset={setSelectedAssetId}
                onOpenAsset={assetId => setDetailAssetId(assetId)}
                onOpenRelations={assetId => openDrawer('relations', {id: assetId})}
                onUpdateInputs={handleUpdateInputs}
                onApplyCards={handleApplyCards}
                onOpenTool={openDrawer}
                onDropSourceFiles={handleDropSourceFiles}
                onRemoveSource={async assetId => {
                  const res = await saveDraft(draft => {
                    const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);
                    const allIds = [
                      ...(draft.sourceId ? [draft.sourceId] : []),
                      ...(cur.extraSourceIds ?? []),
                    ].filter(id => id !== assetId);
                    const [nextPrimary, ...nextExtra] = allIds;
                    const primaryChanged = nextPrimary !== draft.sourceId;
                    const clearAutoPrompt = primaryChanged && Boolean(draft.promptSourceId && !draft.promptEdited);
                    return {
                      ...draft,
                      sourceId: nextPrimary,
                      ...(clearAutoPrompt ? {prompt: '', promptSourceId: undefined} : {}),
                      ...(primaryChanged ? {preparationJobs: undefined} : {}),
                      inputs: {
                        ...cur,
                        source: allIds.length > 0 ? cur.source : false,
                        extraSourceIds: nextExtra.length ? nextExtra : undefined,
                        ...(primaryChanged
                          ? {
                              decomposeId: draft.preparationJobs?.decompose ? undefined : cur.decomposeId,
                              whiteId: draft.preparationJobs?.white ? undefined : cur.whiteId,
                              sketchId: draft.preparationJobs?.sketch ? undefined : cur.sketchId,
                            }
                          : {}),
                      },
                    };
                  });
                  if (!res.saved && res.error) showToast(res.error, true);
                }}
              />

              <ResizeHandle
                label="调整素材区宽度"
                onDelta={dx => setColumnWidth('materialsWidth', layout.materialsWidth + dx)}
              />

              {/* Core Area 2: Creation Editor */}
              <EditorColumn
                state={state}
                savingDraft={savingDraft}
                generating={generating}
                selectedAssetId={selectedAssetId}
                onSelectAsset={setSelectedAssetId}
                onOpenAsset={assetId => setDetailAssetId(assetId)}
                onSavePrompt={handleSavePrompt}
                onUpdateInputs={handleUpdateInputs}
                onToggleOutput={handleToggleOutput}
                onTogglePreserve={handleTogglePreserve}
                onUpdatePreserveOptions={handleUpdatePreserveOptions}
                onSaveModifications={handleSaveModifications}
                onUpdateModificationRefs={handleUpdateModificationRefs}
                onOpenModificationPicker={() => setRefPicker({slot: 'modification'})}
                onSaveDefaultQuick={handleSaveDefaultQuick}
                onOpenQuickRecipes={() => setQuickRecipesOpen(true)}
                onOpenProfessional={ownerId => {
                  if (ownerId) {
                    openDrawer('professional-owner', {owner: ownerId});
                  } else {
                    handlePageChange('library');
                  }
                }}
                onRemoveParameterBlock={handleRemoveParameterBlock}
                onOpenTool={openDrawer}
                onGenerate={async action => {
                  await handleGenerate(action);
                }}
                onChangeQuickPrefs={handleChangeQuickPrefs}
                onChangeEvolink={handleChangeEvolink}
                onNotify={msg => showToast(msg)}
              />

              <ResizeHandle
                label="调整作品区宽度"
                onDelta={dx => setColumnWidth('worksWidth', layout.worksWidth - dx)}
              />

              {/* Core Area 3: Works & Tasks */}
              <WorksColumn
                state={state}
                width={layout.worksWidth}
                onOpenQueue={() => openDrawer('queue')}
                onOpenAsset={(assetId, ordered) => {
                  setDetailOrderedIds(ordered);
                  setDetailAssetId(assetId);
                }}
                onOpenCompare={ids => setCompareIds(ids)}
                onOpenRelations={assetId => openDrawer('relations', {id: assetId})}
                onOpenAssetsPage={() => handlePageChange('assets')}
                onOpenJob={jobId => openDrawer('job-detail', {id: jobId})}
                onReviewWithDirector={handleReviewWithDirector}
                onVisionName={assetId => void handleVisionNameAsset(assetId)}
              />
            </main>
          </>
        )}

        {/* Native 0ms Quick Recipes Modal */}
        {state && quickRecipesOpen && (
          <QuickRecipesModal
            state={state}
            onClose={() => setQuickRecipesOpen(false)}
            onApplied={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Reference Picker Modal */}
        {state && refPicker && (
          <NextReferencePickerModal
            state={state}
            slot={refPicker.slot}
            initialGroup={refPicker.group}
            onClose={() => setRefPicker(undefined)}
            onSaveDraft={saveDraft}
            onAddModificationRefs={handleAddModificationRefs}
            onRefresh={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Asset & Creation Detail Modal */}
        {state && detailAssetId && (
          <NextAssetDetailModal
            state={state}
            assetId={detailAssetId}
            orderedIds={detailOrderedIds}
            onClose={() => {
              setDetailAssetId(undefined);
              setDetailOrderedIds(undefined);
            }}
            onSelectAsset={setDetailAssetId}
            onRefresh={() => refresh(true)}
            onUseAsSource={async id => {
              await handleUseAssetAsSource(id);
              setDetailAssetId(undefined);
            }}
            onUseAsReference={handleUseAssetAsReference}
            onOpenRelations={id => {
              setDetailAssetId(undefined);
              setRelationsAssetId(id);
            }}
            onOpenColorStudio={id => {
              setDetailAssetId(undefined);
              openDrawer('color-studio', {source: id});
            }}
            onOpenContinue={(creation, mode) => {
              setDetailAssetId(undefined);
              setContinueTarget({creation, mode});
            }}
            onDistillRecipe={(asset, creation) => {
              setDetailAssetId(undefined);
              setDistillTarget({asset, creation});
            }}
            onNotify={showToast}
          />
        )}

        {/* Native 2K Realistic Portrait Compare Lightbox */}
        {state && compareIds && compareIds.length >= 2 && (
          <NextCompareModal
            state={state}
            initialIds={compareIds}
            onClose={() => setCompareIds(undefined)}
            onRefresh={() => refresh(true)}
            onOpenContinue={(creation, mode) => setContinueTarget({creation, mode})}
            onSendToDirector={asset => handleReviewWithDirector(asset.id)}
            onNotify={showToast}
          />
        )}

        {/* Native Distill Creation to Realistic Photography Recipe Modal */}
        {state && distillTarget && (
          <NextRecipeDistillModal
            asset={distillTarget.asset}
            creation={distillTarget.creation}
            onClose={() => setDistillTarget(undefined)}
            onSaved={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Relations Modal */}
        {state && relationsAssetId && (
          <NextRelationsModal
            state={state}
            assetId={relationsAssetId}
            onClose={() => setRelationsAssetId(undefined)}
            onChangeSubject={setRelationsAssetId}
            onOpenAsset={id => {
              setRelationsAssetId(undefined);
              setDetailAssetId(id);
            }}
            onOpenJob={jobId => {
              setRelationsAssetId(undefined);
              const job = state.jobs.find(j => j.id === jobId);
              if (job && (job.snapshot.structureAnalysis || hasStructureResult(job))) {
                setInProcessTool({kind: 'structure', sourceId: job.snapshot.sourceId, jobId: job.id});
                return;
              }
              openDrawer('job-detail', {id: jobId});
            }}
            onRefresh={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Continue / Edit Modal */}
        {state && continueTarget && (
          <NextContinueModal
            state={state}
            creation={continueTarget.creation}
            initialMode={continueTarget.mode}
            onClose={() => setContinueTarget(undefined)}
            onSubmitted={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Queue & Job Detail Modal */}
        {state && queueModal.open && (
          <NextQueueModal
            state={state}
            initialJobId={queueModal.jobId}
            onClose={() => setQueueModal({open: false})}
            onOpenAsset={id => {
              setQueueModal({open: false});
              setDetailAssetId(id);
            }}
            onRefresh={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Settings & Backup Modal */}
        {state && settingsOpen && (
          <NextSettingsModal
            state={state}
            onClose={() => setSettingsOpen(false)}
            onRefresh={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Recipes & Fixed Extra Prompt Modal */}
        {state && recipesModal.open && (
          <NextRecipesModal
            state={state}
            initialTab={recipesModal.tab}
            initialDraftPrompt={recipesModal.draftPrompt}
            onClose={() => setRecipesModal(prev => ({...prev, open: false}))}
            onRefresh={() => refresh(true)}
            onSaveDraftExtraToggle={async enabled => {
              await handleUpdateInputs(prev => ({...prev, useExtraPrompt: enabled}));
            }}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Global Search Modal */}
        {state && searchOpen && (
          <NextSearchModal
            state={state}
            onClose={() => setSearchOpen(false)}
            onOpenAsset={id => setDetailAssetId(id)}
            onOpenCharacter={() => handlePageChange('people')}
            onOpenRecipe={kind => setRecipesModal({open: true, tab: kind})}
            onOpenJob={jobId => setQueueModal({open: true, jobId})}
          />
        )}

        {/* Native 0ms 2K Prepare / Pipeline Execution Modal */}
        {state && executionModal && (
          <NextExecutionModal
            state={state}
            action={executionModal.action}
            batch={executionModal.batch}
            onClose={() => setExecutionModal(undefined)}
            onSubmitted={() => refresh(true)}
            onNotify={showToast}
          />
        )}

        {/* Native 0ms 2K Execution Preview & Token Budget Modal */}
        {state && budgetOpen && (
          <NextBudgetModal
            state={state}
            onClose={() => setBudgetOpen(false)}
            onUpdateInputs={handleUpdateInputs}
            onRemoveParameterBlock={handleRemoveParameterBlock}
            onUpdateModificationRefs={handleUpdateModificationRefs}
            onNotify={showToast}
          />
        )}

        {/* In-Process Zero-Iframe Specialized Tools (M4: CategoryReverse / Structure / Drafts) */}
        {state && inProcessTool?.kind === 'category-reverse' && (
          <NextToolModal
            title="分类反推"
            subtitle="按类目拆解并收录参考素材，支持多轨派发与一键归库采用"
            flush
            onClose={() => setInProcessTool(undefined)}
          >
            <CategoryReversePanel
              state={state}
              initialSourceId={inProcessTool.sourceId ?? state.draft.sourceId}
              alwaysAdvanced
              onStructure={(srcId, jobId) => {
                setInProcessTool({kind: 'structure', sourceId: srcId, jobId});
              }}
              onRelations={id => {
                setInProcessTool(undefined);
                setRelationsAssetId(id);
              }}
              onDraftChanged={() => void refresh(true)}
              onAssetsChanged={() => void refresh(true)}
              renderAssetPicker={({activeId, onSelect, onClose}) => (
                <NextAssetPickerDialog
                  title="选择分类反推来源"
                  state={state}
                  activeId={activeId}
                  onSelect={onSelect}
                  onClose={onClose}
                />
              )}
            />
          </NextToolModal>
        )}

        {state && inProcessTool?.kind === 'structure' && (
          <NextStructureModal
            state={state}
            initialSourceId={inProcessTool.sourceId ?? state.draft.sourceId}
            initialJobId={inProcessTool.jobId}
            onClose={() => setInProcessTool(undefined)}
            onOpenAsset={id => setDetailAssetId(id)}
            onApplyPrompt={async trimmed => {
              let duplicate = false;
              const res = await saveDraft(draft => {
                const {merged, duplicate: isDup} = mergeStructurePrompt(draft.prompt, trimmed);
                duplicate = isDup;
                if (isDup) return draft;
                const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);
                return {...draft, prompt: merged, promptEdited: true, inputs: {...cur, recipe: true}};
              });
              if (duplicate && res.saved) {
                showToast('当前草稿已包含此结构分析正文，无需重复追加');
                return {saved: true, duplicate: true};
              }
              if (res.saved) {
                showToast('结构分析结果已应用到当前草稿');
                return {saved: true};
              }
              const errMsg = res.error || '草稿已在其他窗口更新，请刷新后再试';
              showToast(errMsg, true);
              return {saved: false, error: errMsg};
            }}
            onRefresh={async () => {
              await refresh(true);
            }}
            onNotify={showToast}
          />
        )}

        {state && inProcessTool?.kind === 'draft' && (
          <NextDraftsModal
            state={state}
            onClose={() => setInProcessTool(undefined)}
            onRefresh={async () => {
              await refresh(true);
            }}
            onResetCurrentDraft={async () => {
              const res = await saveDraft(draft => ({
                ...draft,
                prompt: '',
                promptEdited: undefined,
                promptSourceId: undefined,
                sourceId: undefined,
                preparationJobs: undefined,
                storyboard: undefined,
                batch: 'variants',
              }));
              if (!res.saved && res.error) showToast(res.error, true);
            }}
            onNotify={showToast}
          />
        )}

        {/* In-Process Zero-Iframe Specialized Tools (M5: ColorStudio / Storyboard / Professional Configurators / Character Production) */}
        {state && inProcessTool?.kind === 'color-studio' && (
          <NextToolModal
            title="色彩工作室"
            subtitle="独立色卡提取、图片色彩分析与摄影调色管理"
            flush
            onClose={() => setInProcessTool(undefined)}
          >
            <ColorStudio
              sourceId={inProcessTool.sourceId ?? state.draft.sourceId}
              startPhoto={Boolean(inProcessTool.sourceId)}
              mainPalette
              allowRecipe
              onApply={result => {
                if (result.kind === 'recipe' && result.text.trim()) {
                  void saveDraft(draft => {
                    const base = (draft.prompt ?? '').trim();
                    const merged = base ? `${base}\n\n${result.text.trim()}` : result.text.trim();
                    const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);
                    return {...draft, prompt: merged, promptEdited: true, inputs: {...cur, recipe: true}};
                  }).then(res => {
                    if (res.saved) {
                      showToast('摄影调色配方已应用到当前草稿');
                      setInProcessTool(undefined);
                    } else if (res.error) showToast(res.error, true);
                  });
                } else if (result.kind === 'palette') {
                  const summary = result.palette.colors
                    .map(c => `${c.name || c.hex}(${c.hex})`)
                    .join('、');
                  void saveDraft(draft => {
                    const line = `配色方案「${result.palette.name}」：${summary}`;
                    const base = (draft.prompt ?? '').trim();
                    const merged = base ? `${base}\n\n${line}` : line;
                    const cur = normalizeGenerationInputs(draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode);
                    return {...draft, prompt: merged, promptEdited: true, inputs: {...cur, recipe: true}};
                  }).then(res => {
                    if (res.saved) {
                      showToast(`配色「${result.palette.name}」已应用到当前草稿`);
                      setInProcessTool(undefined);
                    } else if (res.error) showToast(res.error, true);
                  });
                }
              }}
              onClose={() => setInProcessTool(undefined)}
            />
          </NextToolModal>
        )}

        {state && inProcessTool?.kind === 'series' && (
          <NextStoryboardModal
            state={state}
            onClose={() => setInProcessTool(undefined)}
            onSaveDraft={saveDraft}
            onShoot={async savedPlan => {
              const ok = await handleGenerate('generate', {storyboard: savedPlan});
              if (ok) setInProcessTool(undefined);
              return ok;
            }}
            onNotify={showToast}
          />
        )}

        {/* Native 2K POSEWARE Reference Catalogue Modal (preserves NextAssetsPage scroll & filters) */}
        {posewareOpen && <NextPosewareModal onClose={() => setPosewareOpen(false)} />}

        {/* Native 2K Director Config Center Modal */}
        {directorConfigOpen && (
          <NextDirectorConfigModal
            onClose={() => setDirectorConfigOpen(false)}
            onSaved={() => setDirectorConfigRev(v => v + 1)}
            onNotify={showToast}
          />
        )}

        {/* Art Style Approval Modal (P1) */}
        {artReview && (
          <div
            className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
            onMouseDown={e => {
              if (e.target === e.currentTarget) setArtReview(undefined);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label="确认艺术转译范围"
              className="w-[min(480px,92vw)] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl p-5 space-y-4"
            >
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-primary">确认艺术转译范围</h2>
                <p className="text-xs text-secondary leading-relaxed">
                  当前艺术表现包含需要授权的转译范围，确认后将按当前对象与范围提交本次生成；若更换人物或样片需重新确认。
                </p>
              </div>
              <div className="p-3 rounded-xl bg-muted border border-[var(--color-border)] text-xs text-primary">
                转译作用范围：{artReview.targets.join('、') || '当前指定对象'}
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button variant="secondary" size="sm" label="取消" onClick={() => setArtReview(undefined)} />
                <Button
                  variant="primary"
                  size="sm"
                  label="确认范围并生成"
                  onClick={() => {
                    const current = artReview;
                    setArtReview(undefined);
                    void handleGenerate('generate', {
                      storyboard: current.storyboard,
                      artStyleApproval: current.approval,
                    });
                  }}
                />
              </div>
            </section>
          </div>
        )}

        {state && inProcessTool?.kind === 'professional-owner' && inProcessTool.owner && (
          <NextToolModal
            title={`专业参数配置 · ${inProcessTool.owner}`}
            subtitle="实时调整专业参数并采用到当前草稿"
            flush
            onClose={() => setInProcessTool(undefined)}
          >
            {inProcessTool.owner === 'portrait-look' ? (
              <PortraitLookReadOnly
                onDraftChanged={() => void refresh(true)}
                onOpenOwner={owner => setInProcessTool({kind: 'professional-owner', owner})}
              />
            ) : inProcessTool.owner === ART_STYLE_ID ? (
              <ArtStyleEditor
                context={{baseId: state.draft.sourceId}}
                adoption={
                  normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode)
                    .parameters?.find(b => b.id === ART_STYLE_ID)?.artStyle
                }
                onApply={block => {
                  void handleUpdateInputs(prev => ({
                    ...prev,
                    parameters: [...(prev.parameters ?? []).filter(b => b.id !== ART_STYLE_ID), block],
                  })).then(() => {
                    showToast('艺术表现配置已采用');
                    setInProcessTool(undefined);
                  });
                }}
                onRemove={() => {
                  void handleRemoveParameterBlock(ART_STYLE_ID).then(() => {
                    showToast('已停用艺术表现配置');
                    setInProcessTool(undefined);
                  });
                }}
              />
            ) : (
              <VerticalConfigurator
                initialId={inProcessTool.owner}
                templates={state.templates}
                activeBlocks={
                  normalizeGenerationInputs(state.draft.inputs ?? state.prefs.quick.inputs, state.prefs.quick.mode)
                    .parameters ?? []
                }
                notify={showToast}
                onApply={block => {
                  void handleUpdateInputs(prev => ({
                    ...prev,
                    parameters: [...(prev.parameters ?? []).filter(b => b.id !== block.id), block],
                  })).then(() => {
                    showToast(`已采用「${block.name ?? block.id}」到当前草稿`);
                    setInProcessTool(undefined);
                  });
                }}
              />
            )}
          </NextToolModal>
        )}

        {state && inProcessTool?.kind === 'characters-production' && (
          <NextToolModal
            title="人物卡制作与全身参考预审"
            subtitle="管理人物原照制作流程与正/侧/背全身参考本地预审"
            onClose={() => setInProcessTool(undefined)}
          >
            <LegacyCharactersProduction
              state={state}
              initialView="production"
              initialCardId={inProcessTool.cardId}
              notify={showToast}
              onClose={() => setInProcessTool(undefined)}
              onApplySelection={handleApplyCards}
            />
          </NextToolModal>
        )}

        {/* Toast Notification */}
        {toast && (
          <div
            role={toast.error ? 'alert' : 'status'}
            className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl shadow-xl border text-xs font-medium flex items-center gap-2.5 max-w-[min(640px,90vw)] ${
              toast.error
                ? 'bg-rose-600 text-white border-rose-700'
                : 'bg-inverted text-[var(--color-background-surface)] border-[var(--color-border-emphasized)]'
            }`}
          >
            <span className="break-words">{toast.text}</span>
            {toast.error && (
              <button
                type="button"
                onClick={() => setToast(undefined)}
                className="text-white/80 hover:text-white text-[11px] underline shrink-0 cursor-pointer"
              >
                关闭
              </button>
            )}
          </div>
        )}
      </div>
    </Theme>
  );
}
