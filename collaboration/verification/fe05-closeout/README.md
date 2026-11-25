# FE05 收尾

开发基线为总控验收的 FE05 `33154a5f0859e2ee93ea63820560e9dd791c1961`。新增接口固定为 `3dd8361821401d4c83d1ad10bd517f649afa2b7d`，联调后台为 `f38a8dd8db80ada6cdee55c4763760346c3edad9`。 [总控验收](https://github.com/870090934/yingzuo-studio/pull/41#pullrequestreview-6064014862) · [后端 #42](https://github.com/870090934/yingzuo-studio/pull/42) · [字段核对](https://github.com/870090934/yingzuo-studio/pull/42#pullrequestreview-6064141447)

| 项目 | 实际联调 |
| --- | --- |
| 原请求恢复 | 提交在进入后台前丢失，重启后界面找回同一请求。普通核对返回未知、未登记；用户另行选择结束，后台按原号返回 `REQUEST_NOT_RECEIVED`。延后送达原提交仍不能写入，回执数不变。 |
| 空目录历史 | 通过隔离配置器将真实 Look 目录变为空，按原创作调用 `portraitLook.history`，展开并核对已恢复的原人物、回执编号和 3:4 派生画幅。空目录下回执仅供查看。 |
| 备份与恢复 | 设置内实际下载完整 ZIP。普通导入默认关闭 Look 恢复。已有权威草稿时预检禁用勾选并显示后台理由。预检后写入新草稿再导入，后台拒绝覆盖，设置内保留所选文件及错误。空工作台显式选择恢复后显示实际结果，读回原草稿、画幅和历史回执。恢复后的旧回执不可撤销。 |
| Look 与普通创作 | 预览窗依据当前有效来源区分已采用 Look 与普通创作。真实携带 Look 的请求被后台门禁拦下。普通生成及不相关的继续创作请求进入原有输入校验，队列保持零条。验证只触及输入校验与门禁。 |

`history` 和 `settleMissing` 依赖后台可选能力声明。普通「核对原操作」仍为只读。`settleMissing:true` 由单独的用户动作触发，前端依据权威终态解除待核对。工作台布局和现有按钮沿用 FE04／FE05。

## 复现

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run build
node --import tsx --test --test-name-pattern "^BC:" tests/portrait-look-b.test.ts
$env:PLAYWRIGHT_CORE = '<playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
node collaboration/verification/fe05-closeout/host.cjs
```

在隔离 Chromium 里运行真实扩展，使用合成资料、禁用本机桥及外部网络。脚本默认将结果写到系统临时目录 `yingzuo-fe05-closeout`。本次只跑收尾新增定向场景。

[宿主结果](host-results.json) · [结束未提交请求](pending-exit.png) · [空目录历史](history-empty-catalog.png) · [备份恢复选项](backup-option.png) · [已有草稿被保护](backup-occupied.png) · [空工作台恢复结果](backup-restored.png) · [Look 能力提示](look-capability.png) · [普通创作提示](ordinary-capability.png)
