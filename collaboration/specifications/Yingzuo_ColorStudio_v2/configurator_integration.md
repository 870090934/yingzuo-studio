# 接入现有配置器
源码锚点：src/shared/configurator.ts 的 Fields={selections,custom_values}，custom_values 为字符串字典，Choice 可含 layers；src/shared/parameter-catalog.ts 的 lighting 辅助字段 rgb、saturation 归属 LC；src/ui/VerticalConfigurator.tsx 复用现有行控件。先核实实际选项及生成逻辑再写适配器，不编造ID。建议结构化色彩对象独立保存，向旧字段投影经验证的字符串；若扩展 Choice 必须同步校验、导入导出、锁定、预设、备份与快照。
光影：每盏灯独立，色温/彩色光模式互斥，RGB色值不等于光强，保留现有EV。画质：复用现有白平衡/调色参数，Color Studio 返回配方或自然语言，避免重复输出。肤质：仅作用指定表面材料。未来妆容、服饰、发型、场景使用目标注册表，未注册目标不允许应用。ColorConfigurator 独立参数库后续设计。应用仅修改显式目标，锁定优先，预览差异，单次事务，取消无副作用。
