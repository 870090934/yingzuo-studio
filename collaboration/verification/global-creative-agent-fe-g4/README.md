# GA40 窄屏键盘与任务焦点

本次补测以 G3 Draft #101 的 `3d6a613b536c8d60d61469df50d05799184b3759` 为基线。沿用同一隔离入口、真实本地会话宿主、Chromium IndexedDB 和原 JobManager。镜头样例、通道状态和图片像素由 #101 的隔离夹具提供。

## 基线复现和修正

- 原 #101 的浏览器验收脚本通过。新增全键盘脚本在原版本复现故障。按 Enter 读取授权范围后，原按钮暂时设为原生禁用，`document.activeElement` 变为 `BODY`。
- 修正以后，暂忙的任务按钮保持键盘焦点，并通过禁用语义和已有单次请求防护拒绝重复触发。断连操作入口仍禁用。
- 确认后，焦点移动至可见的任务标题。停止按钮退出时转至「读取原任务状态」。原作业核对出终态时，若焦点仍在消失的核对按钮上，则回到同一分镜的摘要。取消授权或按 Esc 回到原入口，收起侧栏回到展开按钮。

## 实测结果

Chromium 148 使用 Tab、Shift+Tab、Enter、Ctrl+Enter 和 Esc 驱动完整路径。授权弹窗打开时，320、375、570 像素的页面与弹窗无横向溢出。375 像素实测对话换行和发送、授权与退出、焦点在滚动区域内可见、收起后重开可继续核对，及停止后仍能继续读回任务。

模拟启动回执中断及页面内断连后，重连只读回同一原任务。该场景记录 1 次可信确认、1 个作业、1 次合成提交和 1 次原通道显式核对。样例通道随后给出原作业完成回执，焦点回到同一镜的「已完成」摘要。额外的停止场景验证键盘发起停止后，焦点转到原任务读回按钮。页面异常、HTTP 和 WebSocket 均为零。

`npm run check`、`npm run build` 与 #101 的现有 Chromium G3 脚本回归通过。

- [机器证据](evidence/browser-results.json)
- [375px 键盘授权](evidence/375px-键盘授权.png)
- [375px 原作业核对焦点](evidence/375px-原作业核对焦点.png)
- [375px 终态回执焦点](evidence/375px-原回执焦点.png)

## 复跑

使用 Node 24、项目依赖和安装于测试环境的 Playwright Core / Chromium。若需指定已有环境，可设置 `PLAYWRIGHT_CORE` 与 `CHROMIUM_PATH`。

```powershell
npm run check
npm run build
node collaboration/verification/global-creative-agent-fe-g4/verify.mjs "$env:TEMP/yingzuo-ga40-evidence"
```

## 验收范围

GA40 在隔离入口通过。正式工作台未挂载创作 Agent，现用扩展的嵌入焦点和快捷键未验。跨浏览器重启后恢复前端任务、通用新资产写入和供应商实际取消仍有缺口。GA42 真实成片、GA43 真实通道和账户费用、GA44 安装均未执行。未读取现用资料，未向模型发送数据。
