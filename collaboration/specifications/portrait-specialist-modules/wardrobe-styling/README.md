# 映作服装与配饰 1.0.0

面向真人写真、时装棚拍和 Cosplay 正片。专业模块编号为 `wardrobe_styling`。首版有 27 个变量、193 个选项、14 套预设。研究要求取自 [PR #48 固定指导](https://github.com/870090934/yingzuo-studio/tree/0312571a12cef88f4e34add3562ca55413074093/collaboration/specifications/portrait-specialist-modules)，最初接入 v0.1.59 的 `8b115465b9c430c29081d6610b8bbabda81b7b18`，交付分支以 v0.1.60 的 `1715b39652e34f4f6ed920af2745d3a3821d25b0` 为基线。

## 使用

1. 打开独立工作台，在专业参数按钮中选「服装与配饰」。左侧可以按名称、分类或收藏找预设。也可以保持空白，直接编辑某件衣服。
2. 在中栏选连体衣装，或分别选上装和下装。衣件选定后可改面料、固有色、纹样与结构细节。需要保留原版型时，将款式设为「沿用原设定」，再选择要改的一项。
3. 右侧显示由内到外的衣件关系、定点饰件及完整和精简正文。锁住固有色再选同槽位的另一套预设时，款式可以变化，固有色保持已锁值。若新旧衣装类型不相容，预设保留被锁住的衣件。手动切换时会提示解锁。
4. 「保存组合」把当前选择存到收藏。点击「应用到本次生图」才写本次工作台。重新打开会读取已应用的结构化设定及锁。「恢复本次已应用设定」撤回本次尚在配置器内的编辑。
5. 「不指定」让该字段退出服饰正文。参考本身带有饰件时，可用「明确去除」向模型要求移除。工作台上移除「服装与配饰」会清除本次整块服饰参数，历史作品和已保存收藏仍可查看。
6. Cosplay 从已勾选的拆解、样片或明确写入配方的衣装事实开始。「指定角色忠实还原」保护衣装结构和饰件、道具形制。「角色服装写实转译」允许在指定衣件替换面料。实际参考由工作台选择。

## 专业依据与拍摄判断

### 从衣件结构描述剪裁

优先写可辨的接缝、扣合、长度及体积。例如同样是连体长裙，方领收腰裙有自然腰缝和自腰展开的裙摆。斜裁吊带礼服依靠布面沿身体垂下，雕塑礼服由肩颈离身折面形成体积。改裙料可影响褶皱、反射和垂线，衣装结构仍保留。外搭的肩面、门襟、内层露出位置要一起检查。半披肩正面宜能看到双肩接触和原领口，侧面宜能分辨肩背覆盖与腰部露出。服装接触与褶量依照已有身体和动作呈现。

Vionnet 的 1936–37 礼服在前中扣件处汇集斜裁布量。Balenciaga 的结构案例显示衣身体积可由衣料与内部支撑维持。作为写真实践，从正面看主轮廓，侧面看离身体积与遮挡，背面看衣尾、裙摆和闭合。作品所示体积是实物观察，映作的预设组合为现代造型方案。[The Met · Vionnet 晚礼服](https://www.metmuseum.org/art/collection/search/83258) · [V&A · Balenciaga 的结构](https://www.vam.ac.uk/articles/secrets-of-balenciagas-construction) · [The Met · Irving Penn 的 Balenciaga 真人时装照片](https://www.metmuseum.org/art/collection/search/714709)

### 面料和固有色按衣件选择

缎纹的浮长形成较平滑的反光表面。短绒有绒毛方向和暗部起伏。皮革看表面粒纹、弯部压痕及高光宽度。水洗麻可用纱节、软折描述，半透材质须保留已有内衬和遮挡。每种面料用纹理、折痕、垂坠、反光或透光描述可见效果。照片中的亮斑和织纹可用于观察质感，具体纤维、工艺或品牌需依实物记录。衣物颜色是固有色，摄影色彩调整全幅影调，湿润表现由肤质模块的衣物区域处理。[CottonWorks · 缎纹](https://cottonworks.com/encyclopedia-item/satin/) · [V&A · 天鹅绒结构与实物细节](https://www.vam.ac.uk/blog/projects/project-interwoven-studying-textiles-from-the-outside-in)

### 饰件的位置、数量、连接点

双层珍珠分别落在颈根和锁骨。单枚胸针明确写「主体左侧」，并固定在衣襟表面。腕部饰件沿用手的遮挡与接触。对于单把折扇，服装模块描述扇骨、弧边及件数，姿态模块决定实际持握、手位和视线。发饰实体的形制、材质和数量由服装与配饰持有，妆造决定固定点。配置器采用的服饰是当前任务的局部要求，人物卡继续提供面部身份。摄影 Look 在本轮仅接收映射建议。[海德堡民族学博物馆 · The Art of COSPLAY](https://www.vkm-vpst.de/cosplay/) · [#24 · R02 Cosplay 事实锚点用例](https://github.com/870090934/yingzuo-studio/tree/3f8535401c8d29a5f4bc64cc6a45514f9aae8c30/collaboration/specifications/s03-art-direction/portrait-first/research-first8/r02)

## 预设与图例清单

馆藏实物、机构档案影像及真人照片通过配置器内链接访问。来源方页面上标注的图像权利为准。本模块只使用来源链接。各条目的图像复制、打包展示、发送模型及公开再分发均未纳入授权范围。表中图例用于核对对应结构或质地，各整套搭配的真人示范待补。预设内的适用场景、可换部件和成片观察点也可在界面查看。

| 预设 | 成片核验与可替换件 | 外部观察来源 |
| --- | --- | --- |
| 极简通勤 | 肩线、裤折线和衬衫尖领同框。可换开襟针织外搭。 | [V&A 实物套装](https://www.vam.ac.uk/dundee/articles/scottish-design-icons-vivienne-westwood-harris-tweed-suit) · [The Met 真人时装照片](https://www.metmuseum.org/art/collection/search/714816) |
| 柔软针织便装 | 近景可见袖口罗纹，中全身可见牛仔裤脚的小折量。可换针织固有色。 | [The Met 针织实物与真人档案](https://www.metmuseum.org/exhibitions/listings/2009/model-as-muse/photo-gallery) |
| 街头工装叠穿 | 前襟打开露出内层，贴袋和翻盖包各有边缘。可去掉包。 | [The Met McCardell 工装研究](https://www.metmuseum.org/art/collection/search/84029) |
| 水洗麻海岸便装 | 站立时裤脚有空量，动作处保留软折。背心可换同色衬衫。 | [The Met McCardell 海岸便装](https://www.metmuseum.org/art/collection/search/155939) |
| 墨绿缎面与双层珍珠 | 方领、腰缝、双圈项链可辨。可换裙料或外加半披肩。 | [The Met 缎面斜裁实物](https://www.metmuseum.org/art/collection/search/83258) · [The Met Penn 真人礼服](https://www.metmuseum.org/art/collection/search/714709) |
| 斜裁缎面晚装 | 肩带落点和裙身垂线清楚。颈饰可换珍珠。 | [The Met 斜裁礼服](https://www.metmuseum.org/art/collection/search/83258) |
| 雕塑折肩 | 肩部离身折面及直身衣边可见。可切换硬挺工装斜纹。 | [V&A 剪裁结构与穿着档案](https://www.vam.ac.uk/articles/secrets-of-balenciagas-construction) |
| 粒纹皮革与金属 | 拉链与皮纹各自可辨。可只把外搭换成漆面。 | [V&A 结构夹克档案](https://www.vam.ac.uk/info/schiaparelli-fashion-becomes-art-exhibition-large-print-guide) |
| 复古立领与侧衩 | 矮立领、斜襟止点和侧衩保持一致。可改裙面料。 | [史密森尼馆藏立领服装](https://nmaahc.si.edu/object/nmaahc_2007.3.685) |
| 暗黑浪漫 | 短绒暗部可读，蕾丝披肩与袖口边缘分开。可换颈饰。 | [The Met 礼服与披挂实物](https://www.metmuseum.org/art/collection/search/175133) · [V&A 绒面局部](https://www.vam.ac.uk/blog/projects/project-interwoven-studying-textiles-from-the-outside-in) |
| 粉彩哥特 | 灰紫裙摆和黑斗篷分层，釉面只落在左胸饰件上。可换金属胸针。 | [V&A 离身结构](https://www.vam.ac.uk/articles/secrets-of-balenciagas-construction) |
| 古典幻想层搭 | 交襟、腰侧单结和内外摆沿由近到远可辨。可换肩披形制。 | [The Met 礼服和披挂](https://www.metmuseum.org/art/collection/search/175133) · [Cosplay 展览](https://www.vkm-vpst.de/cosplay/) |
| 指定角色忠实还原 | 用全身检查原设计轮廓，近景检查袖口、单胸针和道具。以本次角色事实为准。 | [Cosplay 展览](https://www.vkm-vpst.de/cosplay/) · [#24 固定用例](https://github.com/870090934/yingzuo-studio/tree/3f8535401c8d29a5f4bc64cc6a45514f9aae8c30/collaboration/specifications/s03-art-direction/portrait-first/research-first8/r02) |
| 角色服装写实转译 | 保持已确认的裁片轮廓与饰件位置，仅改变选定衣件的可见实物材质。 | [Cosplay 展览](https://www.vkm-vpst.de/cosplay/) · [CottonWorks 缎纹](https://cottonworks.com/encyclopedia-item/satin/) |

## 单件变更实例

在「墨绿缎面与双层珍珠」上增加双肩半披肩，将外搭面料设为长毛仿皮草、外搭固有色设为中性白。完整正文描述方领、省道、自然腰缝、墨绿裙面、双层珍珠、半披肩衣料接触和垂绒，再交代保留范围。精简仍包含方领自然腰、各衣件固有色、覆肩方式和珍珠落点。把外搭改为「明确不穿外搭」后，两版正文的外搭材料、颜色和披肩形制均消失，仅保留省去外搭这项明确要求。裙型、墨绿衣料和珍珠照常参与。若只想换裙面料，可选连体款式「沿用原设定」并改面料。已有参考中的衣件轮廓继续由所选参考提供。

对于 #24 的合成例，可选燕尾外搭加双层袖口、左胸一枚圆胸针和单把折扇。所用位置以当前角色所确认的原位为准。角色预设本身没有预填燕尾、胸针、折扇或姿势。若确认的胸针不在左侧，填写真实位置的自定义内容。

## 集成与兼容

- 模块文件为 `src/shared/wardrobe.ts`、`src/shared/parameter-libraries/wardrobe-styling.json`、`src/ui/WardrobePreview.tsx`。映射参见 [PortraitLook 候选建议](look-suggestions.json)。
- 共用接入包括工作台按钮与草稿 CAS、共享配置器和样式、手动配置器注册、参数块验证、任务提示词优先级、备份冲突复制。摄影组合和 Look owner 的注册范围沿用主开发基线。
- `ParameterBlock.wardrobe` 是可选记录，保存库版本、结构化选择、锁、正文模式和预设编号。实际任务使用已冻结的 `ParameterBlock.text`，旧版本或无结构化记录显示原文。资料库和备份沿用既有存储格式与入口。
- 本轮固定常用槽位，每个槽位可自定义。多件外套、同部位多个独立饰品及精确尺寸不另建数据结构，可用该槽位的自定义文本描述明确需求。场景、机位、身体、皮肤和妆发仍各自管理。
- 视觉档案供取材判断。真实模型的成片效果留待实际使用，验证脚本的颜色块仅用于检查附件路由和相册保存。

## 本地验证入口

在 Node 24 下运行 `npm ci`、`npm run check`、`npm test`、`npm run build`。专项语义回归为 `npx --no-install tsx --test tests/wardrobe.test.ts`。设已有本地 Chromium 的 `CHROMIUM_PATH` 与 Playwright Core 的 `PLAYWRIGHT_CORE` 后，运行 `node scripts/verify-wardrobe.cjs <证据目录>`。验收脚本加载实打包扩展、模拟 Native Messaging 回执，并阻断外部 HTTP 请求。

最终在 v0.1.60 基线上完成类型检查、构建和 572 项回归。Chromium 148 加载成品扩展，验证窄窗跳转、长短预览、锁色换预设、收藏与采用后重开。实际扩展的后台向本地模拟连接器发送请求，捕获结果核对了生效正文、附件用途、退出字段与作品快照。模拟仅用中性色块回执，现场真人输出待补。
