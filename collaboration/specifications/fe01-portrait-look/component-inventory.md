# FE01 · 组件归属与复用清单

适用基线 `409e7c39e34d990653bb12a5e8b753d386678f45`。直接复用项供获准的 React 集成阶段使用。当前离线原型自带 HTML、CSS 和模拟数据。

| 组件／样式 | 现有所有者与依赖 | 建议 |
| --- | --- | --- |
| `Icon`、`Field`、`Empty`、`ImageButton`、按钮与输入样式 | 公共 UI · `src/ui/common.tsx` 与 `styles.css`。图标靠按钮名称表达行为。 | 可直接复用。`Empty` 提供明确原因和下一步，文本输入仍用 `Field`。 |
| `AssetImage`、`ImagePreviewProvider` / `ImagePreview` | 工作台资产预览 · `api.ts` 取资产，预览有独立焦点与关闭逻辑。 | 有真实合法资产时复用。目录说明图使用独立图例组件，由内容登记来源和许可。 |
| `Modal` | 公共 UI · `dialog.showModal()` 与 cancel 事件，分派和返回由宿主管理。 | 可先沿用外观和原生 dialog 模式。正式复用前补可访问名称、关闭后焦点和二级弹窗测试。 |
| `Characters`、`GenerationReferences`、`ReferencePicker`、`PreserveEditor` | 人物 / 参考 / 保留项由工作台草稿和人物库驱动。使用 `AppState`、槽位回调、资产 RPC。 | 实体管理继续用现有入口；编排界面只消费当前人物与用途摘要。现有勾选语义供参考。 |
| `Assets` / `AssetDetail`、`Templates` | 资产与方案管理。读写 RPC、恢复前表位置、影像详情和继续创作。 | 既有管理入口可复用。研究目录或授权说明采用独立只读卡。 |
| `StudioRail`、`Queue`、`JobDetail`、`JobProgress` | 任务/相册。依赖后台任务状态、排序与进度。 | 继续复用既有任务入口。采用回执属于创作草稿，单独展示。 |
| `VerticalConfigurator` | 六库交互宿主，直接拥有选择、锁、预设、保存及单库编译预览，依赖共享配置器与 RPC。 | 完整组件继续服务单库。获准后可局部抽取展示层的预设列表、参数行及完整/精简切换。 |
| `ParameterHelp`、`ParameterReference`、`ParameterDataEditor` | 单库讲解、图例和数据编辑，依赖库 ID、图例和编辑校验。 | 有适配的专业入口时复用讲解；库编辑仍保持现有入口。 |
| `CandidatePalette`、`ParameterColor`、`LightPlot` | S02 候选色板、目标色彩、灯位可视化。 | 留在现有专业域；Look 展示它们的变更摘要。 |
| `StudioDialog`、`Studio`、`SourcePicker`、`CreationBar`、`LinkPanel` | Color Studio · 来源、配色、图片分析、调色、资产库、本次预览与配置器联动。 | 复用入口和返回体验，借鉴只读预览与明确确认。色彩写回仍走该模块。 |
| `api.ts`、`shared/configurator`、`parameter-catalog`、`parameter-locks` | 后台通信与共享专业规则。共享编译和冻结边界由核心工程拥有。 | 待契约确认后通过已核准的适配调用。前端只做显示、选择、焦点与反馈。 |

## 候选抽取顺序

1. **弹窗与区域导航。** 先封装可访问标题、入口回焦层级和窄窗跳转。保证现有资产返回路径和浏览器原生键盘行为。
2. **预设目录的展示。** 统一搜索、过滤、收藏按钮、空列表和卡片/列表切换。各专业保留预设实体、持久化和自己的卡片说明。
3. **参数差异与正文。** 将原值、建议值、作用目标、原因、选择和完整／精简预览作为受控展示。当草稿已有配置需替换或移除时再加入显式差异行。
4. **状态与回执。** 提取可操作的非模态提示、提交中、冲突恢复和事务回执视图。前端保持各写入动作之间的作用域区别。

每项抽取需保留单库操作、编辑器持久和历史只读语义。测试范围见 [验收矩阵](acceptance.md)。
