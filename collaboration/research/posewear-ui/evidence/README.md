# 截图与复现索引

## 第一批

本机只读核对目录 `D:/YingzuoStudio/verification/posewear-ui-research/live`。以下是网页截屏，保留本机供审查。发布范围只包含重绘结构及 [结构化测量](batch-01.json)。

| 文件 | 证据 | SHA-256 |
| --- | --- | --- |
| 390-studio.png | 窄窗顶部 | `241903b8c1349012eb9483d955b857a1e7905527cbd3a9396d74c3f2679f97ab` |
| 1024-studio.png | 1024 三栏 | `8c4a2334f18ebad624b822655b25fc2ee2ad267b4446337467e24daf63530ddf` |
| 1440-studio.png | 1440 三栏 | `8b946b58810f31ef1579e580f9744a63427b404475bcd2ccab17a207858cd9e7` |
| 1920-studio.png | 1920 栏宽上限 | `7c42c82e4bfcbfae5a0be597f6d43eb542977ef83c82c31cecade357d45a6356` |
| 1440-open-library.png | 顶栏分类菜单 | `a9d5193cf8d6f66492dc22d6ea658f0cf1145c1c4c8832d27f1ea9a4ef128014` |
| 1440-undo.png | 合成输入清空后的撤销提示 | `332ff2ccff2b410f0e8a511a77ba8370a89b8dff77230a0806ca0e4845d8b549` |

### 复现

使用现有 Playwright Core 和 Chromium 148，启动 headless Chromium，每组使用全新上下文并禁用 Service Worker。只访问 `https://posewear.pages.dev/#studio` 的同源公共 GET，拦截外部请求、模型路径、图像、媒体和字体。上传测试使用进程内 canvas 生成的 12×18 PNG。选中服装后按 Enter 回工作台，再后退。逐宽采集 DOMRect 和文档 scrollWidth，记录点击、悬停、斜向移动及键盘操作。导入两张合成图后填写合成文本，清空、撤销，再清空等待过期。记录撤销经过 4527ms 后进入指针禁用状态。未做辅助技术和触控实测。

本机复跑脚本位于证据目录的上层，分别为 `probe-first.mjs`、`probe-undo.mjs` 和 `fingerprints.py`。前两者用 Node 运行，环境变量 `PLAYWRIGHT_CORE` 指向已存在的包，`CHROMIUM_PATH` 指向已存在的 Chromium，唯一位置参数为输出目录。第三个脚本从固定 Git 对象读取 blob，只保存摘要；必须在取证目录运行。

### 版本识别

上游 CHANGELOG 当前起始条目为 v1.4.0。远端 v1.4.0 是另一个 Git 对象。固定研究与在线响应分别记录。采样的 15 个 JS/CSS URL 中，12 个摘要前缀等于固定源码字节。style.css、i18n.js 和 app.js 不直接相等。app.js 的构建步骤会注入目录地址。线上路由、菜单与断点采用实际行为描述，无法由资产摘要证明线上完整提交号。[上游版本记录](https://github.com/atuizz/posewear/blob/2dbaabc9cbf19521e0b4242af023884d9f8d1694/CHANGELOG.md) · [资产指纹构建逻辑](https://github.com/atuizz/posewear/blob/2dbaabc9cbf19521e0b4242af023884d9f8d1694/post.py#L77-L151)

### 素材与许可

记录软件许可证为 MIT。上游 README 另外列有素材来源、引用和来源方条件。版权状态按素材单独核对，研究不转用截图内的图像、图标或字体。服饰照片、人物、动作源、外链图集和第三方字体未取得本项目的分发结论。证据采集阻断图像网络请求。[许可证](https://github.com/atuizz/posewear/blob/2dbaabc9cbf19521e0b4242af023884d9f8d1694/LICENSE) · [上游素材规则](https://github.com/atuizz/posewear/blob/2dbaabc9cbf19521e0b4242af023884d9f8d1694/README.md#L187-L199)


## 第二批

结构图见 [素材和画板](../02-素材画板外观历史.md) 与 [映作对照](../03-映作映射与边界.md)。[机器观测](batch-02.json) 记录公开元数据选择、两张合成图、双语编号、主题、两条人造历史及重载读回。用第一批同一浏览器环境运行 `probe-second.mjs`。在新页面用画布生成 PNG 数据再设置文件输入；将两条记录只写入隔离浏览器的 IndexedDB，再重载历史页面。没有执行模型或真正生图。截图不随 PR 提交。

| 文件 | 证据 | SHA-256 |
| --- | --- | --- |
| 1440-picker.png | 模态选材器与所选状态 | `a712a780855b8b66e67143d40f72ac227da3c3ee291cf725a12852f02a98b9aa` |
| 1440-synthetic-board.png | 合成参考与场景元数据的同步序号 | `01c0c0605e6f4e896a2b8db8a163adae21a1b4c996a956ab83a17ea6457a68c` |
| 1440-dark.png | 显式深色重载后的工作台 | `c86217312c4c3446265891ed93527167476e7a9db041d3d0e92ea1d9b3b05b40` |
| 1440-history-trace.png | 合成历史的对比、来源和双正文 | `851994dacc476ad88de746dcce084857bf6553d8c7d7f40f3a5e36894275d113` |

### 素材登记

以下是上游自述分类，未取得任何素材的映作授权。记录来源用于计划审查。

| 范围 | 上游声明和研究处理 |
| --- | --- |
| 线稿、深度、真人服饰、动画服饰 | 商用或转载需向原作者确认。保留来源说明，图像请求拦截。 |
| AI 人像 | 声明 CC0，来源希望避免原样批量转载。不进入映作身份或测试资料。 |
| CharaDB 发型和部分动画服饰 | 标签声明 CC0，图像走来源站热链。研究无热链、下载或重新分发。 |
| 表情和头模 | 表情图与用于制图的 ICT-FaceKit 需分别核查，未引用素材。 |
| 历代服饰、场景、光线、道具、家具 | 上游对对应来源声明 CC0。实测仅使用场景条目的公开目录元数据，图像请求拦截。 |
| 图标、字体和示例组合 | 仅观察标签、尺寸和 CSS 计算值，不随私库交付。 |

## 第一批补充键盘复现

在第一批同一浏览器环境运行 `probe-undo-keyboard.mjs`。提示可见时先聚焦撤销按钮，等待样式显示到期，再用 Chromium 的键盘 Enter 激活，核对是否真的恢复序号及文字。[记录](undo-keyboard.json)
