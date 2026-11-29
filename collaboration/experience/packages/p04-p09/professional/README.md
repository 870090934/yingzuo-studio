# P04/P09 专业字段、影像参考和分片准入

配置起点 `47725967fb2facc2d418dba2472e5e7a5cdea686`，受测业务 `93dc2ba3f39c624a601c460f892b40f306f2c070`。本片引用原 75 项矩阵的子合同证据，整项状态沿用统一候选台账。公共 wire 以[现行宿主 Schema](../host/existing.schema.json)及[候选消息 Schema](../host/candidate.schema.json)为准。本文的清单和用例均供开发、独审核对；产品无需加载本目录。

## 字段如何定位

[完整登记](registered.json)可按库、变量或方案 ID 查询。[对象和来源](objects.json)逐库列出对象、实例规则、来源和保护。十二个库共 315 个变量；每个变量保留单／多选、选项 ID、作用层、父项及激活条件、原生数值范围、自由值开关，以及适用的 G2/P03 白名单。这里记录内置底本。读取实际用户自定义库时，必须重新核该库内容和修订。

| 注册对象 | 版本及叶键数 | 目标和原生字段示例 | 扩大操作前须证明 |
| --- | --- | --- | --- |
| 光影 lighting | 1.0 · 28 | 当前画面 CR 与光源层 LH 分属不同对象；灯光来源 LS、实例 ID 与启用状态共同定位灯层 | 重名、删灯、父锁、灯色绑定、镜头改版；无 ID 的旧层先回原配置器 |
| 肤质 skin_surface | 2.0 · 24 | 全局纹理 texture 与特定 material_layer 的 material、area 独立 | 重排层后仍取同一实例；旧层仅有槽位时不能推断 |
| 身材 female_body | 1.0.0 · 15 | physics 是可选物理约束，绑定 bodySubject.cardId 及 revision | 换人、换版和参创空选；Look 的保形建议需在原对象确认 |
| 镜头 camera_variation | 1.0.0 · 9 | aspect_ratio 影响原生画幅，focal_length 组织透视；按本镜作用 | 画幅派生、局改与系列范围不同；P03 构图字段另按观察结果确认 |
| 画质 image_quality | 2.0 · 56 | diffusion_strength 等按父项及库原生数值执行；gradingRecipe 归图像处理器 | 不把档位换算成未经映射的算力或供应商参数 |
| 摄影色彩 photographic_color | 1.0.0-s02 · 37 | PC_C04_CHROMA 等选择与 adoptedPalette 的来源分开 | 技法说明不能改衣装、灯源或人物肤色；旧色卡缺权时保留文字 |
| 妆造 makeup_styling | 1.0.0 · 14 | eyeliner 与 hair_color 为不同叶键，P03 发型/妆容各有限定白名单 | 当前人物、局部作用区及授权分开；服装头饰不随发型变更 |
| 姿态 pose_expression | 1.0.0 · 27 | 左右肢体、支撑、接触、视线、表情；场景接触沿 poseSceneTargets | 依当前人物及物件关联；姿态图例仅用于解释 |
| 面部 face_morphology | 1.0.0 · 51 | 局部调整有 subject 与 changes；人物设计来源含作品和资产 ID | 不能根据脸型名称创建身份，歧义多脸不作自动改写 |
| 衣装 wardrobe_styling | 1.0.0 · 27 | wa_top/wa_dress 与各自材质/饰边；使用 wardrobe.choice、version、locks | 保留角色服饰锚点，连衣裙和上下装互斥等规则在原配置器复核 |
| 场景 scene_styling | 1.0.0 · 16 | 已采用场景的物件用 hostInstances[].instanceId、field、anchorId | 同名物件、删除重建不沿用旧指向；姿态及特效的引用须重核 |
| 特效 visual_effects | 1.0.0 · 11 | effect、region、strength、protection；effectSceneBinding 按稳定场景实例 | 缺场景身份保留原建议；本库强度选项只在本库生效 |
| 艺术表现 art_style | 1.0.0 · 12 套预设 | [原生规则](../../../../../src/shared/art-style/recipe.ts)按 primary/aux1/aux2、target 和变量裁决。按目标、工艺叠加、属性借用各用自己的合法叶键 | V01–V34 是词汇范围；每套只有 registered.art.entries 中的选择可编辑。V34 是 low/medium/high；V10/V28 等词汇本身不给授权 |
| 人像风格 portrait-look | 49 可见，另保留 1 条归档身份 | 目录卡 ID、实际 revision、六库逐项字段及默认合成基线均列入 registered.look。修订由卡底版和六库摘要组合，归档示例按历史规则计算 | 人像、局部技法和版式分列；空 referenceAssetIds 保持。选卡、进入可见技术、真正选项采用分开核验 |

六个 Look owner 为光影、肤质、身材、镜头、画质、摄影色彩；八个 builtin 再含妆造和姿态。面部、衣装、场景和特效只增加工作台范围。原始材料为 [parameter-catalog](../../../../../src/shared/parameter-catalog.ts)、[Look 目录适配](../../../../../src/background/look-owners.ts)及[统一候选复验](../../../../verification/unified-p06-p11-p03/professional/专业联合复验与下一轮准入.md)。

## 来源、草稿与写入

- **读目录、保存库设置、采用草稿是三种动作。** 库定义用 library_id/version；原配置器编辑状态用 meta 中的 parameter-library:<id> 与 SavedParameters.version。parameters.save 比较旧版本。parameters.applyChoices 对已有摄影配置记录在一个事务内另验版本与锁；不能由此推断存在“跨任意 owner 写草稿并共同撤销”的事务。自定义设置、收藏、库封面也不能替代已采用的 ParameterBlock 或冻结记录。
- **单 owner 混合。** professionalMix.review 读取确切 generation Template.id/version 和 photography.modules，在一个 readonly 事务读 meta/templates。主来源恰好一个，最多八个来源；同键同值保留各个原来源，同键异值显式选择。来源带任意 strength 产生 unmapped-strength。现有 handoff 要求工作台、单 owner、所选结果能归到同一确切来源版本；绑定 creationKey、expectedDraftRevision、ownerVersions、原值及编辑器值。镜头 aspect_ratio/focal_length、光影 CR 与稳定灯层 LH 是现有四种映射。该范围的画幅已走真实确认和撤销；不按清单批量给写权。
- **段落编译。** P06 草稿使用 draftId/scope/draftRevision；seriesGlobal 绑定计划 ID/修订，seriesShot 还需稳定 shotId，localEdit 绑定作品 ID 和底图 ID。源记录保留 kind、owner、objectId、version、contributionKey，已采用建议另需 receiptId。有效键按目标、用途、owner、实例、人物修订和叶键分组。同源重放只贡献一次；同值异源保留归属。撤掉一份仍发射一次，撤到零仅撤自动贡献。手改、清空、排除与锁按原 paragraphId 和代次保护。未经确认的建议不参与。[编译器](../../../../../src/background/p06-professional.ts) · [已采用妆造撤回后保住手写和锁](../../../../verification/unified-p06-p11-p03/professional/evidence/adoption.json)
- **艺术与人物。** 原生艺术键由库、目标种类、目标 ID、叶区和变量形成。对象型目标另核 revision；人物衣服、头发、手的引用依人物卡、版本、选图、描述及底图生成。人物／完整／指定区域的授权根据具体 choice 和当前 context 核验。合成正例允许当前衣装石墨排线，反例分别更换人物卡修订、修改 V23 或不给本次凭据，原入口均拒绝。P06 对需原艺术入口授权的块保持 opaque，背景丝印可投影 V25；该例未给其他子项单独签发权利。

## 封面与同版回跳

普通参数库的 referencesOf 读取 reference_images，缺省回退到 preview_image。固定内置数据中，姿态的 30 个预设引用 **28** 张独立原创图；其余十一库没有以这些字段注册的预设封面，十二库的选项也没有此类封面。特效配置器单列 **2** 张静态技术对照。人像 Look 的展示目录包含原理示意与馆藏缩图共 **11** 张。原稿、出处明确的链接、内部审阅及可随包展示分别保留原用途。图库是否可展示、复制、随材保存、作为生成参考或发送模型由[资产岗合同](../assets/README.md)复核；不把文件存在当成用途许可。[姿态清单](../../../../specifications/pose-expression/sources-and-figures.json) · [人像图例实际字节](../../../../verification/unified-p06-p11-p03/professional/evidence/artifacts.json)

回跳有两份不同证据。A. 专业库选镜头和工作台第三栏打开同一原配置器，正文 SHA-256 相同，取消保全草稿。B. 方案库与工作台**底栏**采用同一合成模板 `2fda283a-1ee6-4008-9cf2-ae68e38a7267@2`，旧版和事务前并发换版均拒绝。A+B 尚不足以证明每套模板从方案库回第三栏时都保留原选中版本、叶键和焦点；这条必须在新切片用同一对象贯穿回跳后再签。[双配置器回放](../../../../verification/unified-p06-p11-p03/professional/evidence/library.json) · [精确采用与并发反例](../../../../verification/unified-p06-p11-p03/host/evidence-16b5e91/workbench.json)

## 五个切片的准入

以下目录均指未来获准后在 D:/YingzuoStudio/worktrees 下的独立工程树。每片的正例、反例、期望及锚点见[合成验收表](slice-cases.json)。已实现同版验收、部分、缺宿主、缺事务、权限阻塞、远端待验均按具体行为登记。

| 范围、编号与当前状态 | 唯一写入方及建议工作树 | 验收正反、退路与独审门槛 |
| --- | --- | --- |
| P04-01～04 单 owner，画幅已有同版验收，其他目标部分 | 主开发单写受信宿主，yingzuo-p04-single-owner；专业岗提供叶值，DEV-B 核范围 | 两个来源同值、冲突、取消、锁、旧窗、同号查回、撤销后值。若灯层或旧冻结缺身份只读未知。独审核原收据、代次、手写保全。 |
| P09-01/04 目录及返回，部分 | DEV-B 唯一写只读导航适配，yingzuo-p09-catalog-read；无持久写 | 新库首次访问和既有库分别验证零写，返回核原叶键、同版和焦点。取消不派发；旧版回原配置器。独审计数实际请求与表写入。 |
| P09-03 保存与恢复，缺新建原号宿主 | 主开发唯一持久写，yingzuo-p09-save-receipt | 原单模板更新可用；另存要求新 ID、来源关联、回包丢失后按原号恢复。未证先保未知，绝不二次创建；旧模板及旧冻结可读。独审中断事务并查原号。 |
| P09-02 封面与用途，依许可分别阻塞 | 资产岗维护权利映射；主开发唯一持久写，yingzuo-p09-media-rights | 精确图、修订、来源与用途；缺图文本回退；撤权及缓存迟到均拒绝。展示成功不关闭发送项。独审核真实禁止的用途、零出站与回退。 |
| P04-02～04 多 owner/逐镜，缺宿主及共同事务 | 主开发唯一协调落库，yingzuo-p04-multi-owner | 同库多目标和独立持久 owner 分开；用真实读写集、组/逐项收据、CAS 核原子提交或拒绝。错镜、漏权或任一前提缺失仅显示差异，禁止拆成循环写。旧端只读或退回单 owner。 |

## 复核方式

从本树运行 `node --import tsx collaboration/experience/packages/p04-p09/professional/verify.mjs`。它比较运行库登记和固定快照，对照原浏览器证据，执行 P06 贡献及 ArtStyle 作用域的纯函数正反例，并读取仓库内图例核对绑定和哈希。[本次输出](核查输出.txt) 可用于独立重放。候选切片的“预期”仅是准入门槛；真实跨库事务、通用同版回跳、逐图新许可和远端试拍须各自完成后续工程验收。
