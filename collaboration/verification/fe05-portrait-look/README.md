# FE05 · PortraitLook 采用与回执

从已验收的 FE04 `31c122cddf48522f5659a180a5ff28d81e247924` 开发。组件沿用 FE03 `a7b123a577309b08f54359f2be7cdb0808cd3b58` 的确认弹窗、独立回执列表和原请求核对展示，样式沿用 FE04。 [FE04 阶段验收](https://github.com/870090934/yingzuo-studio/pull/39#pullrequestreview-6063671149)

## 界面与调用

- 确认清单按服务返回的 `confirmationIds` 顺序展示原值、新值和派生项。缺行、重复 ID 或已选主项缺派生行时停在展示验证。
- 采用和指定回执撤销都使用有名称的原生确认弹窗。支持 Escape 回焦，过期确认不可提交，同一弹窗的重复点击只产生一次交互意图。
- 回执独立展开，显示所用风格、人物、正文模式、实际变更和反向回执。撤销能力、撤销受阻原因和操作状态由上层传入。
- 待核对、过期、失败和终态使用明确状态，允许在提供对应能力时核对原操作或重新预览。

生产入口沿用 FE04。仅当 B 的 schema 2 握手实际提供写入／核对／持久回执能力时开放按钮，旧后台按 schema 1 执行只读预览。采用和撤销等待后台响应，回执后由工作台重读。原操作待核对时界面只记录原创作键、请求号和操作种类。

## B 阶段契约

| 行为 | 前端接入方式 |
| --- | --- |
| 采用与撤销开放 | `open.operations`、`readOnly` 和实际 RPC 可用性；明确工作台有未保存输入或权威同步未完成时的状态。 |
| 采用依据 | 当前版本、正文模式、有效主项、完整成组集合、正文摘要及不透明确认串。用户确认时仍必须引用同一份有效响应。 |
| 回执与实际来源 | 连续采用按后端次序返回独立回执；确认撤销传原回执 ID，动态显示拒绝原因。有效键的当前来源只读权威数据，回执来源不会随浏览风格变化。 |
| 迟到与恢复 | 新写入只分配一次请求 ID，未知时只按原创作和原请求核对。确认宿主跨草稿未决索引的范围及重启后的恢复方式。 |
| 工作台同步 | 写成功后失效并权威重读，保护期间新增的手写内容和其他草稿。确认使用的提交通知、草稿修订与宿主刷新策略。 |

固定共享契约为 `4ab9cafd7b7412645b47b72bb431c1136cbd2716`。原请求跨创作和重启恢复的范围待用实际回包核对。无可读 Look 的目录当前沿用空态，历史的独立读取路径待后端确认。 [B 契约核对](https://github.com/870090934/yingzuo-studio/pull/40#pullrequestreview-6063817387)

## 复现

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
$env:PLAYWRIGHT_CORE = '<playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
node collaboration/verification/fe05-portrait-look/display.cjs
node collaboration/verification/fe05-portrait-look/host.cjs
```

浏览器运行结果输出到系统临时目录 `yingzuo-fe05-evidence`，也可在命令尾部指定目标目录。组件测试、样本截图和真实联调须分别记录。

## 当前证据

- 四组组件浏览器检查及四个前端功能用例通过。静态样本只记录点击意图，不产生写入结果。 [浏览器结果](display-results.json) · [确认样本](confirmation-display.png)
- 真实扩展在契约候选上回落到 schema 1，通过 FE04 的 8 组只读宿主回归。 [只读兼容结果](readonly-compat-results.json)
- B 宿主预检实际返回「不支持的人像风格接口版本」。写入用例、回执恢复及真实截图须等待 `#40` 的服务实现固定版。 [预检结果](host-preflight.json)
