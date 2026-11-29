# #812 本地规则和独立 Codex 咨询

首验 `eb14fc7` 的宽选择器 `.creative-agent-panel textarea` 会先匹配「发给已绑定模型的问题」。诊断记录证实输入进入该框，关联的「创作消息」为空，发送按钮保持禁用，后台没有收到本地讨论请求。

最终候选 `892ba0a543bcf8178e82599da3e706e43ef07efe` 含主开发 `ab50379` 的测试修正。候选原 #812 用例与 EvoLink 同期修复用例在正常入口测试共 2/2 通过。额外标签和表单作用域断言 `1a5af19` 用同一候选产品入口单独实跑，1/1 通过。补充提交只归档证据，主候选保留原修正。

| 验证 | 记录 |
| --- | --- |
| 临时本地讨论通过实际受信后台；打开 Codex 咨询前零咨询请求；重复提交只发送一次当前问题；关闭后本地文字仍可见。Codex 答复由离线 RPC 替身提供。 | [咨询与本地记录](consultation.json) |
| 两个独立项目保存同名对话；消息在原 IndexedDB 读回；跨窗仅删除选定对话；资产版本引用留在本地。 | [项目与对话](director-workspace.json) |

用仓库 `collaboration/verification/p06-s2/scope/s2-browser.mjs` 加载固定候选构建和 [咨询探针](consultation.mjs)。两组 Chromium 148 的页面错误和外联记录均为空。截图存于 `D:/YingzuoStudio/verification/backend-development-dev-b/requirements-812-screens/`，只包含合成内容。
