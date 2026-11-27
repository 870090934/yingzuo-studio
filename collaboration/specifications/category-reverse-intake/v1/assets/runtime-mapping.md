# A05–A07 已有宿主与新增缺口

坐标固定于 0.1.67.4 / `82ec1f7c88c88d96b453fc0f1deac2726a323784`。表中的现有函数和 RPC 已从此提交读取；候选字段和触点需要在统一实施包准入之后落地。

| 位置和实存接口 | 可以复用 | 缺口与禁止借道 |
| --- | --- | --- |
| `src/background/index.ts:85` `getState`；`src/ui/Assets.tsx` `AssetDetail`；`src/shared/types.ts:26` `AssetMeta`、`Creation` | 现有图片、集合、标签、收藏及详情。可在原资产入口展示已确认的分类图片。 | `getState` 目前读取整个 `assets` 表；分类待确认和仅引用不能按旧路径落到该表后只在单个页面隐藏。原下载、作样片、快照、续创等可见性及权限入口同时审计。不存在分类图文的跨产物关联、独立文字素材保存或来源权限记录。 |
| `src/background/index.ts:91` `add`、`:286` `asset.add`；`src/background/images.ts:5` `sha256`、`:10` `makeAsset`；`src/background/store.ts` `saveAsset` | 解码、大小、缩略图、摘要、图片与元数据分表事务。 | `setDraft:false` 仍写入可见库；`source-<hash>` 匹配的是原始字节且索引写在另一事务，未限制权利与来源，不能当新业务唯一键。实际保存授权、图文独立记录和来源关联需要新增记录及并发守卫。 |
| `src/background/jobs.ts:437–469` `finish` / `finishInner`；`applyReverseResult` / 专业回执 | 已有白模／线稿生成回收必须返回一张可解码图片，输出去重、创建记录与失败保护可作参考；专业文本有专用解析及任务记录。 | 现有处理写 `assets/images/creations/meta/jobs`，完成时图片已入库；分类路径必须分开待确认与上架。现有 `output-<jobId>-<outputKey>` 标记只防回收重复，现有 `professionalRaw/Result` 也没有任何同意入库语义。保持旧通路及确认输出不变。 |
| `src/ui/preparationReferences.ts:8` `preparationReferences`、`src/ui/App.tsx:178` `selectReference`；`src/shared/preparation.ts:12` `normalizeGenerationInputs` | 白模、线稿已支持显式手选，现有槽为 `inputs.white/whiteId`、`inputs.sketch/sketchId`；手选只对目标栏位并解除该槽自动绑定，空闲原样片不动。 | 当前槽只接受稳定资产 ID，手选列表从已保存资产与完成加工取图。待确认及临时引用要用新分类限定作用域的解析；禁伪装普通资产 ID、禁拿历史结果自动代填。文字不进图槽；按分类文字结果走独立的专业参数预览。新 ID 若加入草稿、请求预算或附件须同查归一化、任务冻结与原上限。 |
| `src/background/draft.ts:46` `DraftStore.save`、`bindPreparationJobs`；`src/background/look-draft.ts:56` `start`、`:100` `set`；`src/background/store.ts:23` `Store.write` | 旧 `expectedDraft`、source 变化清理、人物锁、权威草稿版本；迁到既有权威账本后可用同一事务及守卫更新。 | legacy Chrome storage 和 IndexedDB 不能顺序拼成原子提交。不能绕开精确 source、实际稿，或调用 `parameters.list` 的升级路径来预检。组合动作、去重和确认／撤销收据需要同一已定义事务，无跨存储原子性则拒绝组合。调用保存前验证所有进入应用的 ID。 |
| `src/background/index.ts:354` `professionalReverse.preview/apply`；`src/background/professional-reverse-adoption.ts:79` `ProfessionalReverseAdoption` | 复用来源样片、锁、owner 版本、选择项、可写／仅观察判定和草稿 CAS 的边界。实际编译只走对应 owner。 | 现有方法固定处理原 `reverseMode:'professional'`、`jobId` 与观察行，token 单次有时效，返回 `{saved:true}`。不能直接收新分类的输出或当作持久分类收据。分类提取得到的原文可独立保存，匹配和显式确认才能采用结构化字段；需要结果适配、权利及回执，不能与旧 `Job.professionalResult`、旧模板或库定义合并。 |
| `src/shared/domain.ts:26` `snapshotReferences`、`makeSnapshot`；`src/background/jobs.ts` 生成前检查和最终图片角色；`src/background/index.ts:292` `asset.purge` | 原输入掩码与通道预算、阶段快照、已选引用和实际附件、回收站及既有引用阻断。 | 需增加新输出实际用途、授权修订、活动草稿、已冻结用法和历史收据检查。只限制正向的新发送，历史记录保持只读。清理按闭包判断，避免撤销或软删删掉共享资产。 |
| `src/background/index.ts:393–403` `backup.export/uploadBegin/uploadChunk/downloadChunk/release/inspect/import`；`src/background/backup.ts:140` `exportBackup`、`:173` `validateManifest`、`:274` `readBackup`、`:348` `importBackup` | 现有分块、原图和缩略图摘要、检查与导入事务、keep/copy ID 映射、权威草稿在空资料恢复。 | 全量现读取全部图片并且清单 M1 没有分类、权利与确认索引；新增闭包、短时引用是否导出、限制资产的声明及旧读者的可审核阻断。不可用旧备份功能「能导入」等同新资料保真；不得恢复时重启原任务。 |
| `src/background/look-write.ts` 的撤销用后值、依赖和版本；`asset.update` 只改常规元数据与回收站 | 可借鉴撤销预检、活性与重放；直接使用库原有合并方法保持其他专业字段。 | 现有收据与 Look owner 范围独立，不能扩权为资产权限管理或冒用 Look 的收据主键。普通 `asset.update` 不是有权利和依赖语义的撤销。 |

## 分类对应

| 分类 ID | 既有能力与图片待映射 | 合法当前目标或限制 |
| --- | --- | --- |
| `white` | 校验图像 | 白模参考槽。保持原线稿、拆解和主样片。 |
| `sketch` | 校验图像 | 线稿参考槽。保持原白模、拆解和主样片。 |
| `wardrobe` | 独立图片待映射 | 文字候选归 `wardrobe_styling`，衣装／配饰与保留边界逐项映射；图片用途待核。 |
| `hair`、`makeup` | 各自独立图片待映射 | 文字候选分别归 `makeup_styling` 发、妆分区，按原锁和保留范围核对。 |
| `pose` | 独立图片待映射 | `pose_expression` 的实际接触对象、侧别和保留姿态需原宿主核实，文字不建接触对象。 |
| `scene`、`prop` | 各自独立图片待映射 | `scene_styling` 的观察限于真实可辨对象，无证据不建实体，图片用途待核。 |
| `lighting` | 独立图片待映射 | `lighting` 分层灯与目标不能从描述虚构，图片用途待核。 |
| `composition` | 独立图片待映射 | `camera_variation` 只核可真实映射的构图字段；不确定的设备或精确焦距留未知。 |

## 查重及证据

- [#63](https://github.com/870090934/yingzuo-studio/pull/63) 的固定配置 `380fe105badced48161c61e4aaca1ae55d11c758` 和 [#68](https://github.com/870090934/yingzuo-studio/pull/68) 的实装 `1fb343f3b7f1e7a120f19ea91281453c54169df5` 是已有原图逐项专业反推，沿已有匹配和显式采用，分类批量、图文分类记录无同等写入。
- [#109](https://github.com/870090934/yingzuo-studio/pull/109) `ae75cd5295efbb5026c73818cf752d88d3ff720c` 给出 A1/B1 与 B2/P03 的产品边界，[#112](https://github.com/870090934/yingzuo-studio/pull/112) `896134649e5e874b783e5ede56e55c615c941c89` 证明前者实际接口。A1 可借版本锁，但不产素材。B1 的临时三槽与分类图像两种业务隔离。B1 的临时参考不构成分类资产来源。
- [#104](https://github.com/870090934/yingzuo-studio/pull/104) 证据 `e26dca58fbcbbf079b0b5e48c70d8588b1f55efa` 只证明隔离候选旧新 ZIP 往返、图片哈希、旧草稿和旧历史的回读。新分类/来源授权/撤销/临时图生命周期仍待实现后回归。

主包新版提案为 `preview-actions/confirm-actions/preview-undo-actions/undo-actions`。每项 `rows[]` 绑定 `outputId/outputRevision`、`targetId` 及目标修订，值为独立的 `selections:{saveAsset:boolean,referenceImage:boolean,adoptParameters:boolean}`。专业采用另含逐键选中清单。旧 `disposition` 收据只读。见 [双向联动增量](bidirectional-adoption.md)，专业库 ID 继续从基线读取。

首次打开先 `discover-actions(outputId, outputRevision)` 读取可披露目标及版本，用户选定后才作批量预览。已打开发送的槽位换成不同图时，单纯引用必须阻断。共同写入的 mutationGroupId 须整组撤销；只选一个贡献项则零写并保留其他来源。already-present 无字段回滚权。详见[完整裁决](../bidirectional.md)。
