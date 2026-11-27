# 完整版体验版 · 前端首批编包

P01 品牌主题与通用组件，P02 四主页面／五栏／五专业空间，沿现有单一工作台。P06／P07／P09／P13 登记已映射迁移和后续依赖。

- [P01 主题与交互](P01/README.md) · [P02 状态、入口和文件](P02/README.md) · [候选组件类型](P02/experience-contract.d.ts)
- [P06／P07／P09／P13 后续迁移矩阵](migration.md) · [正反验收](acceptance.csv)
- [HTML/CSS 原型](prototype/index.html) · [Chromium 实测回执](prototype/result.json)
- [深色五栏](prototype/evidence/工作台-深色-1440.png) · [浅色专业空间](prototype/evidence/专业创作编辑-浅色-1440.png) · [窄窗](prototype/evidence/工作台-浅色-375.png)

## 固定输入和权限

| 输入 | 固定版本和职责 |
| --- | --- |
| [唯一登记](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7222299590) · [负责人授权](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795793737349859) | 先编包、审核后成熟工程、最后一次完整隔离候选 |
| [#115](https://github.com/870090934/yingzuo-studio/tree/8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560) · [现装来源](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784) | 候选起点和历史 A 验收，现用程序仍 v0.1.67.4 |
| [#116 B15/B18](https://github.com/870090934/yingzuo-studio/tree/d94f389099186983d5a1be1bc0cc0d679adc3f9b/collaboration/specifications/creation-system-b/v1) · [原规格首批](https://github.com/870090934/yingzuo-studio/tree/6d4e2f4bfc86aa7436d0a6d83fb3f0f4a7463b14/collaboration/experience/spec) | 保留共同契约和验收。P00/P13/P14 的 12 个产品用例仍待跑 |
| [主开发 P00/P03/P05/P14](https://github.com/870090934/yingzuo-studio/tree/58d2a292518b2affa9fcec85af8d68fb72f6a7ad/collaboration/experience/host) | App 唯一正常顶层挂载、RPC、权限和调度由主开发单写 |
| [总控包索引](https://github.com/870090934/yingzuo-studio/blob/9ad0c8eca010615ee2709c51d2de576bf74185d5/collaboration/experience/PACKAGES.md) · [窗口适配决定](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795790249782739) · [全局交互决定](https://w1795649760-tta207140.slack.com/archives/C0CM3TC7JF3/p1795790343573329) | 固定栏序、尺寸草案、拖拽/右键/快捷和权限边界 |

前端独占本目录、待准入的 `src/ui/experience/` 和本岗验收目录。候选主题样式经主开发在 `src/ui/main.tsx` 正常入口显式加载，不能由原 App 的通用组件侧载 CSS。P01/P02 首片只呈现真实已有能力；未接数据如新稿目录、全局索引和批量事务均保持阻断理由。启用界面时仍只存在一个 Workbench、一个权威草稿和一组原队列。

## 浏览器复现

Node 24，已存在的 Playwright Core 和 Chromium 路径通过环境变量传入。从候选工作树根运行：

~~~powershell
$env:PLAYWRIGHT_CORE='D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core'
$env:CHROMIUM_PATH='C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe'
node collaboration/experience/frontend/prototype/verify.mjs D:/YingzuoStudio/verification/full-experience-fe/prototype-r1
~~~

脚本只开启临时本地只读 HTTP 与无界面 Chromium，不启用扩展或真实账号。截图在同一证据目录。首次实测发现深色控件轮廓 2.97∶1，调整后实测 3.45∶1；其余断言和阈值见机器回执。原型可验证视觉、键盘、窗口、布局偏好和本地展示态。真实草稿事务、授权、生成、历史回收和产品接线必须在固定隔离制品上另验。

## 首片估时口径

已完成的 HTML 原型及断言单次运行约 3 秒，适合快速重复验证。按同一候选、P00 挂载签收后估前端净工时，P01 将一组语义 tokens 与基础控件接入并跑两主题约 1–2 小时；P02 薄壳、四页并行入口、五栏/五空间和首轮真工作台键盘／多宽回归约 4–7 小时。依据是 1 个挂载点、5 个常驻区域、3 个宿主页面、7 个独立布局 scope，以及 8 个原型宽度；实际构建、前端接线与失败修正耗时需在第一轮再校准。P06/P07/P09/P13 的工程尚未计入，待真实接缝签收与单次捕获再估。无整版交付或装载日期。
