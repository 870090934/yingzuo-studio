# R01技术问题及源码锚点
已重新读取审查ZIP中的 Studio.tsx、grading.ts、mapping.ts、background/index.ts。以下为静态发现，非运行复现。
- background/index.ts 已有 showColorStudio、colorStudioWindow session记录、studioOpening并发锁；用户仍报告重复窗口。不要另造重复管理器；复现并检查URL识别、tabs权限、窗口关闭/重启、并发来源丢失。main.tsx 独立入口与 StudioDialog 已存在，优先复用。
- Studio.tsx footer 仅 onApply 时显示预览应用；独立模式色彩应用区提供复制文本。补齐主草稿上下文与显式应用，不把已有映射代码误认为完整创作闭环。
- ARCH-001 receive() 调色分支清空历史，配色分支未见同样处理；修正。ARCH-002 异步保存后清 pending，使用编辑版本比较，验证保存中继续编辑。ARCH-003 Worker 最新请求胜出、取消、资源释放，测试1024/2048/4K/24MP/40MP，记录完整延迟与内存，不只像素耗时。
- COLOR-001 grading.ts useH 对无彩色引入色度权重，灰阶红色饱和调整保持中性。COLOR-002 当前温度直接RGB加减，升级显示域白平衡（线性RGB/色适应），艺术冷暖独立，明确非RAW。COLOR-003 色轮亮度/色度分离与色域压缩，保留旧配方算法版本，避免历史效果漂移。COLOR-004 肤色保护色域+空间选区、羽化、遮罩预览，非真实语义分割。
- INTEGRATION-001 mapping.ts 核查实际参数映射，区分色相与色度/亮度；INTEGRATION-002 gradingText 专业自然语言转换，避免仅数值堆砌。
- UX-001–004：配色主次、三向色轮、原图对照、模块独立启停及重置。FEATURE-001–003 P2：固定采样点、专业调色预设、遮罩可视化（基础保护遮罩随COLOR-004）。
