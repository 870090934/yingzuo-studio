# 交给本机 Codex 的安装提示词

请协助我在这台 Windows 电脑上安装映作首轮封闭内测版。我会提供项目所有者给我的 ZIP 或解压目录，以及同渠道给出的 ZIP SHA-256。仅处理本机文件。开始安装前请告诉我将运行的命令、写入位置和影响，并等我批准。

1. 核对 Windows 和 Node 的架构及版本、桌面 Chrome 是否可用，并使用 `Get-FileHash -Algorithm SHA256` 比对原始 ZIP 与单独收到的 SHA-256。检查 `BUILD.json`、包内 `SHA256SUMS.txt`、固定扩展 ID `njiggaadepdfngcneidcciogcaiacpnc` 和版本。逐文件核对 SHA-256，遇到缺件、额外文件、绝对路径或路径越出解压目录的条目先停下。若只提供解压目录，说明原 ZIP 哈希仍待确认。
2. 用当前 Windows 用户检查 x64 Node.js 24 和官方 Codex 可执行程序。缺失时引导我从官方渠道安装。由我在自己的账号中完成登录。可以检查登录状态，仅回报通过或未通过。若我选择 ChatGPT 网页通道，确认我所用的 Chrome 资料已登录自己的账号。若我选择 EvoLink，检查 UI 实际返回的连接结果，缺少 CLI 或授权时标为不可用。不要读取、显示、复制或向聊天索要凭据。
3. 经我批准后，打开普通权限 PowerShell，进入解压根目录，运行随包脚本。脚本会写入当前用户的 `%USERPROFILE%\.portrait-studio\bridge` 及 `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.portrait_studio.codex`，并保留先前桥版本。先结束映作任务并关闭所用 Chrome。保留其他扩展的注册项和数据。

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\install-host.ps1" -PackageRoot ".\dist"
   ```

4. 回读该注册项、宿主 JSON、启动器路径及唯一授权的 Chrome 扩展 ID。指导我打开 `chrome://extensions`，启用开发者模式并选择解压目录下的 `dist\extension`。检查页面显示的 ID 与版本。打开映作设置，点「重新检查」，读取桥协议、版本和 Codex 登录状态。成功执行脚本或存在注册项只算安装的一部分。浏览器没有拿到回执时，把 Native Messaging 标为待验证。
5. 按 `BETA_TEST_CHECKLIST.md` 使用合成图验收人物卡、草稿、资产库、Color Studio 和五套参数。请把实测、仅静态核对和未验证的项目分别标明。安装期间不点击「生成」「一键生成」「确认输出」或 ChatGPT 网页双图检测，不执行上游模型请求，不上传 ZIP、图片、人物卡、提示词、日志或诊断。
6. 如有旧版，流程见 `BETA_START_HERE.md`。现有 Chrome 资料、旧扩展目录和回滚备份需要保留。升级或卸载前先征得我批准。任何通过状态都以实际回读为准，卡住时告诉我具体失败步骤和可以执行的回退操作。
