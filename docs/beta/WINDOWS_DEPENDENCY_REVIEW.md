# Windows x64 运行库审核清单

本次实际文件以 `SHA256SUMS.txt` 为准。Node.js、Chrome 和 Codex 由测试者安装。包内的 .NET 启动器由映作源码编译，运行库不会替测试者安装全局软件。

| 构件 | 实际来源和关系 | 交付材料 |
| --- | --- | --- |
| `sharp-win32-x64-0.35.5.node` | npm 的 `@img/sharp-win32-x64@0.35.5`。Sharp 原生绑定 | npm LICENSE/README、[Sharp 源码与 Windows 构建规则](https://github.com/lovell/sharp/tree/51a990faa26ade5586a4934ac9673c98d8893326) |
| `libvips-cpp-8.18.7.dll` | 同一 npm 包。Sharp 的 `src/binding.gyp` 用 MSVC 构建 libvips C++ 包装器，并链接 `libvips.lib` 导入库 | Sharp 原生构建规则、libvips 8.18.7 对应源码、sharp-libvips 开发包构建规则 |
| `libvips-42.dll` | 同一 npm 包。已与 Windows 上游 `vips-dev-x64-web-8.18.7-static.zip` 的同名 DLL 逐字节核对，SHA-256 为 `06dab07cc386748513337a31672b1d5269fbc770a14ff403080575665bf0813f` | 包内 [原文声明](WIN_LIBVIPS_NOTICES.txt)、上游原始 LGPL 2.1 文本、LGPL/GPL 3.0 文本、[逐项源码及许可清单](THIRD_PARTY_COMPONENTS.tsv) |
| `sharp`、`@img/colour`、`detect-libc`、`semver` | 锁文件指定的 JavaScript 运行依赖 | npm 包内的各自许可证和版权声明随包保留 |
| React、React DOM、Scheduler、fflate | 前端编译时打入 JS | 各 npm 包 MIT 许可文本随包保留 |

## 对应源码归档

配套归档 `yingzuo-0.1.57-windows-x64-third-party-source.zip` 提供逐项组件源码、构建脚本及 Windows 补丁、librsvg 的 Cargo.lock 依赖归档和独立 SHA-256。对外提供安装 ZIP 时，需在同一渠道向同一批接收者免费提供源码归档，保留版本与下载关联。此方案的审核依据见 [GPL v3 §6](https://www.gnu.org/licenses/gpl-3.0.en.html) 及 [LGPL v3 §4](https://www.gnu.org/licenses/lgpl-3.0.en.html)。

- Windows 依赖取自 `build-win64-mxe` 的 `ef19ca09af2453d127453d677c849ccb37cf5694`，MXE 工具链配方固定为 `c36160b231e66e1cbe032ed54aef7617e8b259da`，sharp-libvips 规则取自 `ebb95f8add54eee8bed840e3fb587e4cbec857d7`。源码包内 `recipes/` 保留这些配方、覆写和补丁。
- libimagequant 的 `v2.4.1` 标签当前指向晚于本 DLL 的源码。配套提供 Windows DLL 上游发布前对应仓库的最后一个提交 `ce5fdeb1ccd9db288950faa21fd09c42c0a59bbb`，保留历史压缩包校验值和实际提供的源码归档校验值。历史标签压缩包尚未取回，该提交与历史二进制的对应关系待复核。
- 配方在 Linux Docker 上重建 Windows x64 web static 依赖。使用源码归档的 `recipes/build-win64-mxe-*.tar.gz` 和 `recipes/mxe-*.tar.gz`，按 `container/base.Dockerfile` 固定 MXE 提交，向 MXE 包缓存提供 `components/` 对应归档，将 Rust crate 放入 Cargo 离线缓存。核对每项校验和后运行 `./build.sh --without-prebuilt -t x86_64-w64-mingw32.static vips-web`。libimagequant 若使用本次源码树归档，应在重建用的本地配方中使用清单的实际校验值。
- `libvips-42.dll` 包含静态链接组件。替换单个静态组件需要重建该 DLL，不能用替换一份独立 DLL 代替重链接。C++ ABI 包装器可根据 Sharp 的 Windows CI、`src/binding.gyp` 及 sharp-libvips 构建规则，使用对应 SDK 和导入库重建。
- 测试者可以停止映作并退出 Chrome，备份连接器目录，在同一用户安装目录的 `bridge/node_modules/@img/sharp-win32-x64/lib/` 替换 ABI 兼容的 DLL，然后重新打开 Chrome。应用没有要求替代 DLL 匹配发行包哈希，发行包校验只校验交付字节。使用该机制的接收者应可为调试其修改版库而反向工程相关组合。
- 本清单记录对应源码及替换路径。静态重链接重建与适用条款的法律判断须由复审人核准，尤其是 libimagequant 历史归档差异、构建链的完整对应源码和实际分发时的源码可用性。
