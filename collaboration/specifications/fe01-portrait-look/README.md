# FE01 · 映作前端交接

对应 [Issue #30](https://github.com/870090934/yingzuo-studio/issues/30)。本目录交付 PR #26 基线勘察、既有界面设计规范和离线 PortraitLook 原型，供 GPT 总控审核。原型直接在浏览器运行，四张目录卡和所有人物、视觉示意、参数、回执均为合成夹具。

| 文件 | 用途 |
| --- | --- |
| [architecture.md](architecture.md) | 组件树、工作台和六库勘察、实测问题及优先级 |
| [component-inventory.md](component-inventory.md) | 组件所有者、依赖、直接复用及建议抽取项 |
| [ui-ux.md](ui-ux.md) | 样式基线、通用与专业控件、三栏及窄窗、状态和反馈 |
| [prototype/index.html](prototype/index.html) | 离线三栏原型入口 |
| [acceptance.md](acceptance.md) | 原型、既有基线及真实集成的验收矩阵 |
| [integration.md](integration.md) | 后端依赖、开放决策和推荐实施顺序 |
| [evidence/](evidence/) | Chromium 截图、结果 JSON 和复现脚本 |

## 固定输入

| 用途 | 固定 SHA | 读取入口 |
| --- | --- | --- |
| 经用户指定的工作台勘察与运行基线 | `409e7c39e34d990653bb12a5e8b753d386678f45` | [PR #26](https://github.com/870090934/yingzuo-studio/pull/26) · [AGENTS.md](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/AGENTS.md) · [审核协议](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/collaboration/REVIEW_PROTOCOL.md) · [设计依据](https://github.com/870090934/yingzuo-studio/blob/409e7c39e34d990653bb12a5e8b753d386678f45/collaboration/DESIGN_SYSTEM.md) |
| FE01 交付分支的共同基准 | `00e0693a92cf5d80bb85cbe62ac6d7d3536c346e` | [dev 固定提交](https://github.com/870090934/yingzuo-studio/commit/00e0693a92cf5d80bb85cbe62ac6d7d3536c346e) |
| S03 V2 设计、内容判据及工程验收 | `647074df7ad59f1e47136a9b0687ad5beed92222` | [PR #16 固定规范目录](https://github.com/870090934/yingzuo-studio/tree/647074df7ad59f1e47136a9b0687ad5beed92222/collaboration/specifications/s03-art-direction) |
| 人像优先候选目录、产品入口与原三项架构 P1 | `c2561ac7ae38e03a50d6fc087a94a888d34ead90` | [PR #21 固定稿](https://github.com/870090934/yingzuo-studio/tree/c2561ac7ae38e03a50d6fc087a94a888d34ead90/collaboration/specifications/s03-art-direction/portrait-first) · [独立产品审核](https://github.com/870090934/yingzuo-studio/pull/21#pullrequestreview-6060141728) |
| R02 摄影场景、衣装事实与最终 delta-02 合成授权夹具 | `3f8535401c8d29a5f4bc64cc6a45514f9aae8c30` | [PR #24 固定研究](https://github.com/870090934/yingzuo-studio/tree/3f8535401c8d29a5f4bc64cc6a45514f9aae8c30/collaboration/specifications/s03-art-direction/portrait-first/research-first8) · [独立研究复审](https://github.com/870090934/yingzuo-studio/pull/24#pullrequestreview-6061445842) |
| R03 最新离线契约、定向返工及独立复审 | `1a27fdc7f2e6e6428ef65f9d0184a2bb5242a01d` | [PR #27 固定契约](https://github.com/870090934/yingzuo-studio/tree/1a27fdc7f2e6e6428ef65f9d0184a2bb5242a01d/collaboration/specifications/s03-portrait-look-r02) · [最新独立复审](https://github.com/870090934/yingzuo-studio/pull/27#pullrequestreview-6062098416) |
| PR #27 上轮独立工程复审所审提交 | `0336cd1ba52f3f52dd7e9dca28bf02af7174a7e9` | [上轮独立复审](https://github.com/870090934/yingzuo-studio/pull/27#pullrequestreview-6061846976) |
| 长期档案、产品蓝图、人像方法及交接审计 | `437bdfa573c6bdd97100239b3e6ccb4f87668aca` | [PR #28 固定协作目录](https://github.com/870090934/yingzuo-studio/tree/437bdfa573c6bdd97100239b3e6ccb4f87668aca/collaboration) |

2026-11-26 核验上述六个 PR 的远端 HEAD。PR #26 固定提交对当时 `origin/dev` 运行 `git merge-base --is-ancestor` 返回 1。FE01 交付提交基于 dev，原始工作台代码、构建与测试保持在该固定参考上核对。#27 在本轮中更新到 `1a27fdc`，独立复审仍有两项 P1 部分关闭，其中包括最终正文裁决和区分过期的权限读取与真实撤回。

## 体验与复现

1. 在本目录用 Chromium/Chrome 打开 `prototype/index.html`。保持四个原型文件在同一目录。
2. 在「夜间直闪 CCD」勾选光源与高光响应，核对两种正文。选「检查并确认」，检查确认清单，再确认应用并从回执撤销。
3. 用「模拟场景」复现过期、冲突、授权撤回和迟到回执。撤权场景先模拟许可并勾选脸颊建议。迟到场景确认后立即切到「指定妆服 Cosplay」。切换风格选择另一份独立合成草稿，切换场景会重置草稿。
4. 在窄窗用「风格目录／逐项建议／正文与确认」跳转。长短正文共用同一组勾选建议和保护说明，模式也会记在当次模拟回执内。

运行证据及命令见 [acceptance.md](acceptance.md)。浏览器测试通过离线夹具验证高风险交互，正式版字段、权限签发、最终正文、草稿写入和出站行为以 [后端协作前置项](integration.md) 为准。

## 原型截图

![1440px 三栏与逐项状态](evidence/portraitlook-desktop.png)

| 流程 | 截图 |
| --- | --- |
| 勾选的两项进入确认清单 | [确认弹窗](evidence/portraitlook-confirm.png) |
| 应用回执、撤销入口 | [成功回执](evidence/portraitlook-receipt.png) |
| 版本变化后的原子拒绝与重预览 | [失效反馈](evidence/portraitlook-expired.png) |
| 390px 区域跳转 | [建议区](evidence/portraitlook-narrow.png) · [正文与确认](evidence/portraitlook-narrow-preview.png) |

视觉示意由本轮原创 CSS 形状与色彩构成，抽象表达光色意图。截图使用合成夹具和空白扩展资料，无真人照片和用户资料。真实人像与近邻风格辨识留给 E11。回退仅需撤回独立目录提交。
