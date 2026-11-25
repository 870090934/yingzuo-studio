# 映作 Beta 01 随包第三方声明

| 实际分发内容 | 许可原文与声明 |
| --- | --- |
| React、React DOM、Scheduler、fflate | `licenses/` 中各上游包的 MIT 许可及版权声明 |
| sharp JavaScript 和原生绑定，以及其 JS 运行依赖 | `dist/native/node_modules/` 中各包随附的 LICENSE 和 README |
| libvips 8.18.7 Windows x64 DLL 与 DLL 内含组件 | [sharp-libvips 第三方声明](licenses/sharp-libvips-NOTICE.md)、[Windows 上游包附带的 LGPL 2.1 原文](licenses/libvips-LGPL-2.1.txt)、[GNU GPL 3.0](licenses/GPL-3.0.txt)、[GNU LGPL 3.0](licenses/LGPL-3.0.txt) |
| 映作内置文字配方、参数库、配色与通道检测绘制程序 | 项目原创或经项目所有者确认准入。检测预览由程序在本机生成 |

sharp 0.35.5 采用 sharp-libvips v1.3.4。其 Windows 构建脚本选用 build-win64-mxe v8.18.7 的 x64 web static 产物。DLL 的组件和版本见运行包内 `@img/sharp-win32-x64/versions.json`。具体源码入口见 [sharp 0.35.5](https://github.com/lovell/sharp/tree/v0.35.5)、[sharp-libvips v1.3.4](https://github.com/lovell/sharp-libvips/tree/v1.3.4)、[Windows 构建与组件表](https://github.com/libvips/build-win64-mxe/tree/v8.18.7) 和 [libvips 8.18.7](https://github.com/libvips/libvips/tree/v8.18.7)。

实际组件的 [许可原文及声明](WIN_LIBVIPS_NOTICES.txt)、[版本及源码哈希](THIRD_PARTY_COMPONENTS.tsv) 和 [对应源码、重链接与替换说明](WINDOWS_DEPENDENCY_REVIEW.md) 随包提供。
