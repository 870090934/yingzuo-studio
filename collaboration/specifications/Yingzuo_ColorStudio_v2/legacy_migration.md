# 迁移
旧 favoritePalettes 为 PaletteColor[][]，旧 role 混合统计角色与亮度分类。迁移保留 legacyRole 与 sourcePercent，不将暗部色直接认定为阴影，不将统计占比自动当设计权重。按规范化色值、顺序及原始统计生成稳定迁移键；重复执行不重复导入。保留 paletteMode/defaultPalette 和 usePalette 行为；旧任务 snapshot.palette 原样，不改 effectivePrompt。旧 asset.palette 和 palette.favorite 在过渡期保留兼容，UI 最终统一到新工作室。迁移前导出备份，事务写入新记录及完成标记；失败保留旧数据、允许重试。验证旧备份恢复、新备份恢复、重复迁移、并发窗口、空间不足；验收后才退役旧界面，不能删除旧任务兼容读取。
