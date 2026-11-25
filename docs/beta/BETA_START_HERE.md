# 映作首轮 Windows 封闭内测

## 五分钟上手

依赖已准备时，从保存 ZIP 到本地冒烟通常只需几分钟。需要 Windows 11 x64、桌面 Chrome、x64 Node.js 24 以及可运行的官方 Codex 桌面版或可直接发现的 `codex.exe`。使用 Codex 作为生图通道时，需登录自己的账号。安装无需管理员权限。可以使用已登录网页版来测试网页通道，桥安装仍需 Node 和 Codex 可执行程序。

1. 保存项目所有者提供的 ZIP，并用同渠道单独发给你的 SHA-256 核对 ZIP。完整解压到你选择的固定文件夹，保留整个目录。其中 `BUILD.json` 记录版本与提交，`SHA256SUMS.txt` 列出包内文件的校验值。
2. 打开你的本机 Codex，给它 ZIP 或解压目录的**本地路径**，粘贴 [安装提示词](CODEX_INSTALL_PROMPT.md)。审核它准备执行的命令。没有本机 Codex 助手时，可以手动双击「安装连接器.cmd」。如果缺少依赖，从 [Node.js](https://nodejs.org/en/download) 和 [Codex](https://learn.chatgpt.com/docs/codex/cli) 官方渠道安装后再继续。
3. 在 Chrome 地址栏打开 `chrome://extensions`，启用「开发者模式」，点「加载已解压的扩展程序」，选择这个包里的 `dist\extension`。核对扩展 ID `njiggaadepdfngcneidcciogcaiacpnc` 和 `BUILD.json` 中的版本。
4. 从 Chrome 工具栏打开映作，在设置点「重新检查」。确认扩展已收到本机桥的状态。Codex 未登录时由你自行登录。EvoLink 需另装 CLI 并自行授权，缺少时可以先做离线功能测试。注册成功但没有回执时，核对 Chrome 资料、版本与加载目录，并完整重启所用 Chrome 后重查。
5. 按 [内测清单](BETA_TEST_CHECKLIST.md) 做非收费冒烟。先使用合成图，不提交真实生成、反推或网页双图检测。遇到报错可用 [反馈模板](FEEDBACK_TEMPLATE.md) 摘写必要信息。

已登录 ChatGPT 的账号能否使用本机 Codex，取决于它自己的安装和使用权限。电脑或 Chrome 若由组织管理，且策略禁用开发者模式或 Native Messaging，记录提示并联系设备管理员。

## 升级、回退与卸载

- **升级。** 在现有工作台导出资料备份并留在本机。等队列空闲，关闭映作及所用 Chrome。把新包解压到另一个目录并校验。将旧 `dist\extension` 内容备份到其外部，同时记下 Chrome 已加载的固定路径。将新包的 `dist\extension` 完整内容换到那条固定路径。用**新包**安装脚本更新桥。再打开同一 Chrome 资料，对现有映作点「重新加载」。核对版本、桥状态和原有合成资料。
- **回退。** 关闭所用 Chrome 后，用新包的卸载脚本加 `-RestorePrevious` 恢复上一次安装保存的桥及注册项。恢复同一加载路径的旧扩展文件，再在同一 Chrome 资料中重新加载。桥和扩展须成对回退。
- **卸载。** 等任务结束，导出本地备份并关闭所用 Chrome。在解压根目录打开 PowerShell，执行下列命令解除映作桥注册。需要恢复上一桥版本时，在最后添加 `-RestorePrevious`。卸载脚本保留 `%USERPROFILE%\.portrait-studio\data`。如要从 Chrome 移除扩展，先确认自己的本地备份，移除扩展可能清除该资料内的扩展存储。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\uninstall-host.ps1"
```
