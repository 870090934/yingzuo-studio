# 映作 Windows 封闭内测 Beta 01

本轮基于 v0.1.57 / R03。实际构建提交和运行库版本见 `BUILD.json`。内测范围包括人物卡、创作草稿、资产库、反推和图像工作台、现有 Color Studio 与五套参数库。完整 Agent 和后续 ColorConfigurator 功能尚未纳入本轮。

发布形式是 Windows x64 ZIP。Chrome 通过开发者模式加载，桥由随包脚本注册到当前 Windows 用户。Node.js 24 和官方 Codex 由测试者自行准备。ChatGPT 网页通道为试用，依赖浏览器登录和网页状态。EvoLink 依赖额外安装的 CLI 与测试者账号。

人物卡、草稿、相册、队列状态等本地数据存放在当前 Chrome 资料的扩展存储及 Windows 用户目录 `.portrait-studio\data`。扩展在普通网页提供图片入口。主动执行反推或生成时，所选提示词和参考素材会交给当前所选服务。ChatGPT 网页还依赖对应的专用对话。第三方服务可能记录请求、消耗账号额度或计费。请先确认所选通道及素材授权。安装和离线清单无需提交模型任务。反馈由测试者自愿提供。

Chrome 会提示扩展可读取或更改 HTTP/HTTPS 网页上的数据，用于网页图片入口以及 ChatGPT 网页通道。Native Messaging 让此扩展与当前 Windows 用户的映作连接器通信。下载权限用于将图片和备份存到本机。测试者只使用自己的 Codex、ChatGPT 或 API 账号。内测包没有内置账号或服务额度。

内测包仅供收到邀请且获授权的测试者。私有 GitHub 仓库仅供已有权限的人访问，受邀者从项目所有者批准的渠道取得 ZIP。依赖和资源见 [第三方声明](THIRD_PARTY_NOTICES.md)。
