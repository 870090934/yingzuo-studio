# 人像创作导演与专业入口离线复核

复核基线为主开发的候选 b950dff7e2826b46cfc9beecc1664ce1027d6183。浏览器使用同一源码树的独立构建、移除 Native Messaging 的离线测试副本及空 Chromium 资料。candidate-pin.json 固定 manifest、worker、UI 三件哈希。browser-integrated.json 是本轮记录；browser-result.json 保留 a6371f5 旧入口的原记录。

|核对对象|实测和适用范围|
|---|---|
|P04／P09|从专业库实际枚举 14 项（工作区 12 库、艺术表现、人像风格目录）。从 lighting 打开原配置器，再搜索 PS31 并解码随包 WebP。内部审阅 AS07 未载入。未执行成片判定。|
|P05 内置岗位|工作台连接后展示人像创作导演 v1.0.0、七个当前注册的只读接口。实际问题进入本地讨论，关闭会话禁用读取。异文档与未选资产访问由宿主拒绝，数据库业务记录保留。能力发现和目标访问分别复核。|
|P05 文字咨询|以合成传输捕获真实 consultText 的 thread/start 与 turn/start。固定岗位原文进入系统指令，输入仅含用户显式问题，无附件或项目资料。禁用工具、只读设置、异常事件拒绝依原协议测试。推理模型未实连，无执行模型和配方绑定。|
|AG-03|同一合成已存组合先直接预览，再从对话绑定同一 ID、修订重新预览，真实 G2 两项差异完全相同。伪造令牌被拒，关闭后无法提交。ledger 及作业不变。此项证明共同宿主；独立建议面板与对话双界面的逐击等价仍待同包界面核验。|
|AG-04|通过只读宿主取得获准单镜的稳定 id、purpose、ratio；更换选镜后仅返回新镜号，旧计划修订拒绝。素材文字不能扩大投影。未向任何模型传输像素。此项未覆盖真实多人模型调度。|
|P08|工作台选九镜，移动第二镜，撤销后界面顺序逐项还原，再返回单张。整个会话作业、成片始终为 0，无页面错误或外发请求。DEV-B 在 ca118d91933a9f4b9174e624098c7ea76d15196d 的 read-only-review.test.ts 另跑 7/7，含冻结和镜头版本差异。|

## 专业角色和采用范围

对照规格岗 d840a52815ba84a81ef238b6048230bcaabe9b14 的岗位样件。实际注册 ID 是 portrait-director。画面配置与静态分镜通过导演已有专业知识和只读工具支持。配方顾问尚待映射。G2 真实可写仅相机 aspect_ratio、focal_length、全局照明 CR 和带稳定灯层实例的 LH。#115 分类文字采用另有来源、叶键及确认条件，两路回执各自绑定原来源。

岗位配置所述顾问、确认协作、有界自主分别由受信宿主核权。本次有实证的是内置岗位本地只读就绪与合成咨询接线。自定义岗位、复制衍生、导入导出、启停、旧版本回放及型号兼容探测，在上述浏览器候选中缺少可实测入口。真实模型输出、收费和正式片不在本记录内。

## 复跑

在仓库根运行。浏览器脚本需预装 Playwright Core 与 Chromium，可通过 PLAYWRIGHT_CORE 和 CHROMIUM_PATH 指向其路径。新建隔离副本时指定尚不存在且位于正式构建以外的目录。脚本将在加载前逐文件校验固定哈希。较早记录可在旧包路径后加 legacy 重放。

~~~powershell
node --import tsx --test tests/installed-agent.test.ts tests/global-agent-g1.test.ts tests/global-agent-g2.test.ts tests/global-agent-professional.test.ts tests/global-agent-professional-role.test.ts tests/native-consult.test.ts tests/workbench-codex-consult.test.ts tests/art-style-v3.test.ts tests/parameter-locks.test.ts tests/configurator.test.ts tests/parameter-help.test.ts tests/storyboard.test.ts tests/category-reverse-actions.test.ts
node --import tsx --test collaboration/verification/full-professional/scoped-review.test.ts
pwsh -NoProfile -File collaboration/verification/full-professional/check-output.ps1
npm run build
node scripts/build-category-reverse-fixture.mjs <新的隔离目录>
node collaboration/verification/full-professional/browser.mjs <该隔离目录>
~~~

13 份定向测试 72/72，AG-03/04 另 2/2。结构化输出校验 4/4（1 正 3 反），拒绝伪造权限、批准状态和操作号。候选构建通过；合入主开发仅修正配方测试类型的 0bd22878eeedd3219e49a530483787ddbdd1f53d 后全仓类型检查通过。
