# 姿态与表演验收

配置器编译、工作台草稿、任务与相册使用分支上的实际应用代码。浏览器跑在 Windows 隔离 Chromium 资料目录中，样片、人物参考和回收图片均为纯色合成。生成请求由进程内 Native Messaging 捕获端接收，最终图片走正常解码、保存和相册记录路径。未发送远端模型请求。

## 复跑

```powershell
npm ci
npm run check
node --import tsx --test --test-concurrency=1 'tests/*.test.ts'
npm run build
# 将 PLAYWRIGHT_CORE 和 CHROMIUM_PATH 指向本机 Playwright Core 模块和 Chromium 可执行文件。
node scripts/verify-pose-expression.cjs collaboration/verification/pose-expression
```

实际构建基线为 `1a811441e287dce8f226c279f6c6e331d3c7d4f2`（宿主 v0.1.61），浏览器为 Chromium 148.0.7778.96。Node 24.16.0 类型检查、Windows 构建和 578 项串行回归全部通过。一次并行回归有 4 条既有界面定时断言失败，串行重跑时全部通过。浏览器用例验证全身站姿和坐姿、左腿锁定后换手势、缺支撑物和缺道具的阻止状态、清除旧接触文字、收藏和重开、窄窗正文导航、白模只改眼神、选中参考与实际提交顺序、相册回收，移除模块后的普通创作，以及备份复制恢复后的冻结姿态、引用映射和自定义收藏。测试夹具不包含真人或本机用户资料。

长短正文使用同一选项集。快照和通道捕获曾得到两张图，顺序为本次勾选白模、人物卡原照。未勾选样片、研究示意图、前一姿势及已清除的折扇均未送出。抓取数据记录实际模块文本、画幅和三个合成图片散列。镜头依然使用测试所选的 3:4，原配方、镜头、身材、服装和妆造保留。真实模型的手指、受力和眼神交付后结合实拍目标检查。

- [实际请求捕获](capture.json)
- [桌面配置器](stance-desktop.png)
- [窄窗正文预览](gaze-narrow.png)
