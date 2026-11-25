# 映作妆造 V1.0

首轮接入基线 `8b115465b9c430c29081d6610b8bbabda81b7b18`。任务见 [Issue #51](https://github.com/870090934/yingzuo-studio/issues/51)。依据 [妆造专业指导](https://github.com/870090934/yingzuo-studio/pull/48) 与 [人像风格研究指导](https://github.com/870090934/yingzuo-studio/pull/46)。配置库 `makeup_styling` v1.0.0 包含 14 个独立部位、85 个选项、17 套试用组合，分布在自然写真、精致时尚、复古网感、幻想艺术和角色还原五组。

## 操作

- 工作台点「妆造方案」。新库初次打开为空白。可直接设一项，也可从左栏载入整套、只载入妆容或只载入发型与发色。锁定字段在换组合时保留，包括已锁定的留空和自定义值。
- 「不指定」从本次正文移除该项，「沿用原设定」在本次正文明确要求保留，「自定义」直接填写部位、颜色、左右和范围。完整与精简使用同一份选择。全局组合用「保存组合」保存，当前编辑选择会在关闭重开后恢复。
- 「应用到本次生图」替换工作台的妆造块，点工作台上的「本次妆造正文」查看，点妆造标签末尾的 × 移除。既有手写配方和已勾选的参考继续按工作台设置使用。
- 作品详情点「修改这张 → 选择局部妆造」。局部编辑器从空白开始，已有收藏可载入，临时选择不写回全局配置。比如只选「唇色 → 正红」，点「用于这次局部修改」，再确认生成。原图是编辑底图。局部正文可查看或移除。

## 拍摄和造型判断

| 观察维度 | 研究结论和落地 |
| --- | --- |
| 轻妆与底妆 | 不同固有肤色需要各自协调的色料和透明度。轻妆使用眉毛间隙、眼尾深浅和颊心落点判断。全脸覆盖度、底妆反光和皮肤修饰继续由肤质库处理。 [Lisa Eldridge 自然薄妆](https://www.lisaeldridge.com/blogs/videos/no-make-up-look-tutorial) |
| 眼线与眼影 | 眼影可改变色料边界和深浅，眼线可单独改变尾端方向和线宽。短挑翼适应真实睑缘角度，烟熏按区域描述。 [M·A·C 眼妆](https://www.maccosmetics.com/collections/eye-makeup) [M·A·C 莓红妆](https://www.maccosmetics.com/blogs/mac-trend/cranberry-makeup) |
| 腮红与唇 | 腮红在颊心团状晕开和沿外颧斜扫的效果不同。色相、唇缘与反光可相互独立，正红配明确唇缘，酒红可配低亮度唇面。 [Lisa Eldridge 腮红技法](https://www.lisaeldridge.com/blogs/articles/i-love-blush-my-pro-tips-and-tricks) [M·A·C 正红唇案例](https://www.maccosmetics.com/blogs/mac-trend/red-lipstick-makeup-look) |
| 发长、分缝和束发 | 长 S 波靠宽松波距，复古整齐波纹靠连续的同向波峰。额前分区、收束固定点、发色与飞丝分别可换。 [Wella S 波教程](https://www.wella.com/international/wella-tutorials/how-to-get-mermaid-hair) [Wella Professionals 波纹课程](https://education.wella.com/course/view.php?id=278) |
| 幻想和彩绘 | 从作品观察面部反光、色块、妆线和饰面的面积。映作的瓷糖釉珠仅依珠体边缘和接触影判断，星点是颞部贴饰，泪线为平面妆。 [Pat McGrath Labs 秀场案例](https://www.patmcgrath.com/blogs/news/maison-margiela-artisanal-collection-2024) [Mehron 创作者案例](https://www.mehron.com/mehron-blog/featured-creator-cosplay/) |
| 真人角色还原 | 优先查看明确设定的眼缘、发束分区和角色记号，把轮廓落到真人妆发。未知设定保留现状。 [Arda Wigs 假发造型](https://arda-wigs.com/pages/tutorial) |

韩系清透、港风明艳、Sugar Rot 等名称是映作的组合入口。库内的视觉判据、拍摄建议与替换项分别描述可见区别。角色原设优先，色料沿实际眼缘和唇缘。发饰位置字段只定位已经指定的物件，发型与发饰固定点不兼容时显示对应说明。皮肤湿润和灯位沿用各自模块。

## 参考使用与成片验收

页面按 17 套预设提供可打开的原始来源。原站示例用于研究局部结构，完整组合样片在配置器注明待补。素材登记见本目录。

视觉验收应在同人物、同服装与同构图下对照，先核对身份轮廓，再核对所选部位。半身图看发型与妆面重心，独立近景看眼线和妆效边缘。参考判据可直接用于下一次实拍或模型结果验收。对已选照片中的局部发色或唇色，核对未指定区域和原底图的一致性。

## 接口与回退

独立配置器走 `Library → Choice → preview → ParameterBlock → JobManager`。采用块仅含 `id`、`name`、`text` 与合法 `optionIds`。原设定和自定义留在选择及正文中。工作台已采用的快照独立于后来编辑的配置。已有作品局改走原编辑请求，指令进入冻结的修改正文。

`look-suggestions.json` 给主开发和艺术研究使用，记录真实键和值。在线人像风格目录采用和跨库写回仍由主开发集成。沿用现有参数配置和备份格式。程序回退按统一安装候选的程序回退流程执行。浏览器回归用隔离资料和捕获通道，视觉成片待真实作品验收。

## 复验

- Node 24，执行 `npm ci` 和 `npm run verify`。妆造专测覆盖参数库往返、作用范围、肤质上下文及自定义配置备份恢复。
- 构建后执行 `node scripts/makeup-styling-browser.cjs`。环境可用 `PLAYWRIGHT_CORE` 和 `CHROMIUM_PATH` 指向现有 Playwright Core 与 Chromium。可用 `MAKEUP_SCREENSHOT` 和 `MAKEUP_NARROW_SCREENSHOT` 指定截图路径。脚本以隔离浏览器运行实际扩展，捕获原生请求并用合成图片回收，覆盖锁定、换预设、采用、局部修改、移除和窄窗导航。
