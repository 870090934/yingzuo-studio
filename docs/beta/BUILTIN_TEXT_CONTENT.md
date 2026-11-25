# 内测版保留的通用文本

首次打开仅预置产品模板和参数。下列模板来自 `src/shared/defaults.ts` 的 `DEFAULT_TEMPLATES`，由 `src/background/store.ts` 初始化。

| ID | 名称 |
| --- | --- |
| reverse-photo | 写真配方 |
| reverse-detail | 细节拆解 |
| reverse-visual-structure | 画面结构反推 |
| continue-series | 拍一套 |
| continue-scene | 换个场景 |
| continue-outfit | 换套穿搭 |
| continue-camera | 镜头变化 |
| body-natural | 自然匀称 |

其他通用文本来自 `src/shared/preparation-defaults.ts`、`src/shared/visual-analysis.ts`、`src/shared/defaults.ts` 中的三视图模板，以及 `src/ui/WebChannelCheck.tsx` 中的双图诊断模板。诊断的静物预览在本机绘制。五套摄影参数来自 `src/shared/parameter-libraries/` 下的 `lighting.json`、`skin.json`、`female-body.json`、`camera.json`、`image-quality.json`，由 `src/shared/parameter-catalog.ts` 加载。Color Studio 的基础模板来自随程序发布的色彩模块和参数定义。

用户自己的配方、后台会话、图片、人物卡、资产、历史作品和任务从各自 Chrome 资料或本机连接器接入，初始包没有这些记录。
