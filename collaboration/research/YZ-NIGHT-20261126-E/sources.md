# 技术与产品来源

## 产品事实

- 源码固定提交：1fb343f3b7f1e7a120f19ea91281453c54169df5。参数库注册以 workspaceParameterLibraries 为准，说明类型与检索以 parameter-help.ts 为准。预设实际组合以固定 JSON、场景 TS 注册结果和独立配置器数据为准。[注册入口](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/parameter-catalog.ts) · [字段和检索](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/parameter-help.ts)
- 风格资料确认为 48 个历史研究坐标，运行目录有 48 个匹配 id，另有 PS13。脚本检查整个坐标集合相等。以运行目录的状态、参数与限制为准。[研究目录](https://github.com/870090934/yingzuo-studio/blob/01da7c7efb63e892bb26aae012ffdea54a67e7a9/collaboration/specifications/s03-art-direction/portrait-first/portrait-library-v1/catalog.json) · [运行读取](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/look-owners.ts)
- 妆发以固定 makeup-styling.json 同 ID 的真实措辞及组合为依据。眉部文字只说明修饰效果；面部结构由面部库及人物身份参考规则决定。服装与肤质在独立配置入口。[妆发库](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/parameter-libraries/makeup-styling.json)
- 部分色彩预设的 color_intent_zh 优先显示，且并非本轮字段白名单中的说明。摄影色彩下一批应先逐个判断这两个字段分别显示什么。已有用户库的升级也需主开发复核，原迁移用现存数据作为底稿并按缺字段补入。[显示优先级](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/ui/VerticalConfigurator.tsx) · [已有迁移](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/background/parameter-upgrade.ts)
- 说明规范、白名单、24 项研究夹具和验收要求来自固定 V1.2.1 原包。[Draft PR #69](https://github.com/870090934/yingzuo-studio/pull/69)

## 公开技术文字

来源日期为 2026-11-26。公开资料只用于摄影技术概念。映作当前能执行什么，仍由上面的源码确认。

- NIKON-FL。焦距决定视野及取景尺度。等效焦距用于比较同一视角，人物透视说明结合机位和距离。[Nikon Understanding Focal Length](https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/understanding-focal-length)
- NIKON-DOF、CANON-DOF。景深指焦点附近可接受的清晰距离，随焦距、光圈和拍摄距离等变化。[Nikon 摄影术语](https://www.nikonusa.com/learn-and-explore/photography-glossary) · [Canon 景深](https://files.canon-europe.com/files/webcontent/rf-lens-world/knowledge/depth-of-field/index.html)
- APPLE-PORTRAIT。适用于区分普通手机画面与可调的计算人像虚化。[Apple iPhone 人像说明](https://support.apple.com/en-ie/guide/iphone/iphd7d3a91a2/26/ios/26)
- PROFOTO-BUTTERFLY、PROFOTO-LOOP、PROFOTO-REMBRANDT。肉眼检查鼻影、暗侧面颊和眼下亮区，用当前库的真实灯层说明组合。[蝴蝶光](https://www.profoto.com/us/en/still-photography/tips-tricks/how-to-create-butterfly-lighting) · [环形鼻影实践](https://www.profoto.com/nl/en/still-photography/profoto-stories/character-portraits-with-john-russo-and-profoto-d2) · [伦勃朗光](https://www.profoto.com/int/en/still-photography/tips-tricks/how-to-create-rembrandt-light)
