# FE04 · PortraitLook 里程碑 A 只读预览

FE04 从后端固定契约 `edc81658e834dfc6624b7ea8b5d0bc336598c3aa` 开发，实际联调使用后端 `5e820a91c1a4f660aaa8cbfaf660c90259fa93a6`，两提交的共享类型一致。FE03 源自 `a7b123a577309b08f54359f2be7cdb0808cd3b58`。生产界面复用其三栏布局、目录筛选与收藏、差异行、长短模式及窄窗导航。入口在工作台生成参考区的「人像风格预览」。 [总控定案](https://github.com/870090934/yingzuo-studio/pull/37#pullrequestreview-6063295614) · [固定共享类型](https://github.com/870090934/yingzuo-studio/blob/edc81658e834dfc6624b7ea8b5d0bc336598c3aa/src/shared/portrait-look.ts) · [固定后台](https://github.com/870090934/yingzuo-studio/commit/5e820a91c1a4f660aaa8cbfaf660c90259fa93a6)

## 字段与展示核对

| 共享字段 | FE04 映射 |
| --- | --- |
| `open.context / looks / readOnly / operations` | 目录条目按 ID 和修订发起读取。人物、镜头、参考用途与可用性直接来自上下文，空目录也可显示当前创作及原因。图例独立于正文附件。收藏仅在当前窗口会话内有效。 |
| `inspect.choice / picked / confirmationIds / group` | 只发可单独勾选的主项 ID。界面区分选中的主项和服务返回的完整分组；派生行有所属组和随组预览标记。 |
| `bodyState / mode / full / short / taskRatio / attachments` | 按状态标注当前、候选、回退、不可展示。返回的画幅和正文附件随对应正文显示。保留原始字符串，折行仅用于显示，剪贴板接收同一字符串。 |
| `Reason.code / keys / message` | 区分阶段只读和业务阻断。过期或归属不匹配时隐藏旧正文并提示重新读取。锁定、冲突、授权或模块重建可定位到原已有配置器。 |
| `effective.origin / beforeOrigin / afterOrigin` | 有效键与原值的来源独立显示，候选值另标建议来源。切换浏览风格不会重写逐键来源。 |
| `approval / receipts / pending / dispatch / check` | A 界面只有读取、比较、刷新与复制。写入及持久核对由后续里程碑接入。 |

固定 v1 能支撑 A 的展示映射。前端直接引用共享类型，RPC 通过既有工作台传递 `schema:1` 和 `choice`；不改共享契约。读端收到宿主变更事件或窗口重新聚焦会重新打开目录。回包按创作键／上下文版本、Look 修订及本轮请求归属处理。模块设置变更能否即时通知另一仍可见的工作台，留给宿主联调核验，主动刷新始终可用。

## 复现与证据

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
$env:PLAYWRIGHT_CORE = '<playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
node collaboration/verification/fe04-portrait-look/browser.cjs
node collaboration/verification/fe04-portrait-look/host.cjs
```

| 证据 | 结果 |
| --- | --- |
| 原工程 | Node 24，类型检查通过，540/540 项测试，扩展及 native 构建通过。 |
| 浏览器功能 | Chromium 148，6 组。覆盖当前／候选／回退／无正文，成组差异，原样复制，锁定及读取错误，空目录，乱序、已过期和恢复，五档宽度及焦点。使用隔离的合成 RPC 夹具，页面错误及外网请求各 0 次。 |
| 真实宿主 | 隔离 Chromium 加载构建后的扩展和后台 service worker，原 RPC 通过 8 组检查。读取真实目录、人物与素材用途，Camera R02 及其派生画幅成组，S02 主色相参加真实编译，完整／精简正文与 UI 和剪贴板参数逐字相等。验证了两个独立扩展窗口、过期修订、1:1 冲突回退及取消冲突项后恢复 3:4。 |

宿主脚本先确认接口可用，再在全新浏览器配置中写入合成前置测试数据。两次分别拍下只读阶段前后的草稿、配置器、人物、资产、任务与偏好，结果一致。冲突场景通过已有工作台操作从第二个窗口更新测试草稿，之后新的只读阶段仍不更改资料。禁用 native messaging 及外部页面权限。真实编译与读调用不需要模型或本机用户资料。

Camera 单项在这份草稿中的两种模式可以返回相同正文；组合真实 S02 的用例另外验证两份正文确有差异。空目录、请求乱序和剪贴板故障通过夹具独立验证。后端目录当前仅包含 A 联调条目。

[真实联调结果](host-results.json) · [真实候选正文](desktop-candidate-host.png) · [真实冲突回退](desktop-fallback-host.png) · [真实 375px 精简正文](narrow-preview-host.png)

[夹具浏览器结果](browser-results.json) · [契约基线阶段的宿主预检](host-preflight.json)
