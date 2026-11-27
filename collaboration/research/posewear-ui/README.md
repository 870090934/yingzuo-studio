# PoseWear 前端结构研究

| 对照 | 固定来源 |
| --- | --- |
| PoseWear 源码 | [2dbaabc9cbf19521e0b4242af023884d9f8d1694](https://github.com/atuizz/posewear/tree/2dbaabc9cbf19521e0b4242af023884d9f8d1694) |
| 在线观测入口 | [PoseWear 工作台](https://posewear.pages.dev/#studio) |
| 映作对照基线 | [82ec1f7c88c88d96b453fc0f1deac2726a323784](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784) |

研究涵盖路由、布局、选材、参考画板、历史和已有业务边界。固定源码与线上观察分别取证。在线记录中的打包资产名可识别本次部署响应，完整部署提交号未公开核实。映作按固定源码勘察。

- [第一批结构与交互](01-导航侧栏菜单.md)
- [结构化证据与适用性](modules.json)
- [验收矩阵](acceptance.csv)
- [截图及复现索引](evidence/README.md)
- [研究提示词](research-prompts.md)

**执行业务不在范围内。** 使用临时 Chromium 148 上下文及合成色块。在线访问仅放行本站公共 GET 文档、代码和目录元数据，未提交生成、未调用模型、未登录映作。本目录的图是依据测量重新画出的结构关系。上游网页截图留在本机，协作仓库不包含其图像、字体、图标或源码。

证据标签中「实证」表示已命中源码或浏览器观测，注明具体渠道。「推断」表示针对映作的适配判断。「未验」表示未覆盖，包括真机触控及辅助技术。
