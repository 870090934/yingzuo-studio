# ColorConfigurator S02 阶段 A 数据审查

正式数据文件为 `src/shared/parameter-libraries/photographic-color.json`。目录中的 48 套均有独立可编辑映射，摄影和艺术各 24 套。原库的 30 个专业组、37 个变量、146 个选项及 8 个静默选项全部保留。

## 数据来源与复核

| 输入 | 固定版本 | 核对内容 |
| --- | --- | --- |
| [48 套设计目录](https://github.com/870090934/yingzuo-studio/pull/13) | `3c391619191f06e2ef1652e58ca6947f40fcdd62` | 48 个 ID、类别、名称、中文标签和全部 216 个候选色按顺序匹配 |
| [D05-R1 原包](https://github.com/870090934/yingzuo-studio/pull/8) | `783085d250d394b974ba3cc91d40ad66175d92bb` | SHA-256 为 `1c9f3cd4f148b900e4b323700b23b59ca1955d2ab6dcccc1b9ff378833f573a4` |
| 原包中的参数库和 `preset_metadata` | 同上 | 6 套原选项逐项保留，自定义值及帮助兼容。每套在原来空闲的辅助色或影调字段补入一条可编辑说明。摄影四套采用第三色 accent、第四色 balance，艺术两套末色为 deep |

在已取得上述 Git 对象的仓库内运行 `python scripts/verify-color-s02-data.py`，即可离线重做目录和原包比对。此次校验通过。用项目的 `readLibrary`、`fromPreset`、`validateChoice` 对 48 套逐套读取并验证，分别生成两种提示词。48 套的两种输出均无冲突提示，精简输出均短于完整输出，未采用色卡时均未出现 HEX。逐套更换主导色相后，原有精简色相短语移除，新短语生效。

## 53 个新增选项的归属

`PC_A01_HUE_BIAS` 补充 13 个主导色相。原有蓝灰不能区分深蓝与冰白，原有柔金棕不能覆盖铜棕与砖红，原有青灰不能覆盖新鲜草绿、灰绿和酸绿之间的差别。

`PC_F02_TONAL` 补充 34 个阴影、中间调和亮部之间的配色关系。下表的用例取自实际预设绑定。修改这类选项只应改变对应色区关系，人物基础肤色、光源与画质仍由各自模块控制。

`PC_B02_ROLES` 补充 5 种可独立调整的辅助配色关系，用于柔暖浅米灰、蓝灰辅助冷青、灰绿平衡暖金、银白星蓝辅助色，以及低调蓝色中的小面积冷亮焦点。

`PC_C04_CHROMA` 补充整体高彩度，用于多个主要色区均鲜明的实验配色。原有 HIGH_LOCAL 要求底色低彩，两者指定的彩度分布不同。

| 选项 ID | 中文名称 | 实际使用的目录编号 |
| --- | --- | --- |
| `PC_A01_HUE_BIAS_LEAF_GREEN` | 草木绿 | CCP02、CCA16 |
| `PC_A01_HUE_BIAS_SAGE` | 灰鼠尾草绿 | CCP14、CCP17、CCA15 |
| `PC_A01_HUE_BIAS_CREAM` | 奶油暖白 | CCP05、CCP18、CCA09、CCA10 |
| `PC_A01_HUE_BIAS_ICE_WHITE` | 冰白 | CCP06、CCA14、CCA24 |
| `PC_A01_HUE_BIAS_CHESTNUT` | 铜棕 | CCP16、CCA23 |
| `PC_A01_HUE_BIAS_BRICK` | 砖红 | CCP15 |
| `PC_A01_HUE_BIAS_INK_BLUE` | 墨蓝 | CCP19、CCP20、CCP21、CCP24、CCA19 |
| `PC_A01_HUE_BIAS_PETROL` | 深青 | CCP09、CCA22 |
| `PC_A01_HUE_BIAS_PEACH` | 蜜桃粉 | CCA06 |
| `PC_A01_HUE_BIAS_CANDY_PINK` | 糖果粉 | CCA04 |
| `PC_A01_HUE_BIAS_BERRY` | 黑莓紫 | CCA07、CCA11 |
| `PC_A01_HUE_BIAS_OCEAN` | 海青 | CCA17 |
| `PC_A01_HUE_BIAS_ACID_GREEN` | 酸绿 | CCA21 |
| `PC_B02_ROLES_WARM_IVORY_GREY` | 柔暖浅米灰辅助色 | CCP01 |
| `PC_B02_ROLES_SLATE_TEAL` | 蓝灰辅助青灰 | CCP07 |
| `PC_B02_ROLES_SAGE_COUNTERWEIGHT` | 灰绿平衡暖金 | CCP13 |
| `PC_B02_ROLES_SILVER_BLUE_SUPPORT` | 银白与星蓝辅助色 | CCA13 |
| `PC_B02_ROLES_ICE_HIGHLIGHT` | 冷亮色作小面积焦点 | CCP21 |
| `PC_C04_CHROMA_HIGH` | 整体高彩度 | CCA04、CCA21 |
| `PC_F02_TONAL_BEIGE_OLIVE` | 米黄与橄榄灰 | CCP02、CCP17 |
| `PC_F02_TONAL_SLATE_BEIGE` | 蓝灰暗部与米色明部 | CCP08 |
| `PC_F02_TONAL_BLUE_VIOLET_PINK` | 蓝灰暗部与紫粉明部 | CCP12、CCP19 |
| `PC_F02_TONAL_CYAN_MAGENTA` | 青蓝暗部与洋红强调 | CCA22 |
| `PC_F02_TONAL_IVORY_TAUPE` | 暖白明部与灰褐中调 | CCP05、CCP18 |
| `PC_F02_TONAL_ICE_SLATE` | 冰白明部与冷灰阴影 | CCP06、CCP11 |
| `PC_F02_TONAL_COPPER_GOLD` | 棕黑至铜金 | CCP16 |
| `PC_F02_TONAL_BRASS_TEAL` | 旧金中调与深青阴影 | CCP15 |
| `PC_F02_TONAL_BLUSH_MINT` | 浅粉与灰薄荷 | CCA01、CCA05 |
| `PC_F02_TONAL_PASTEL_INK` | 粉彩明部与近黑阴影 | CCA03 |
| `PC_F02_TONAL_CRIMSON` | 绯红局部 | CCA04、CCA08 |
| `PC_F02_TONAL_PEACH_LILAC` | 桃色明部与淡紫阴影 | CCA06 |
| `PC_F02_TONAL_PALE_ROSE_WINE` | 苍粉明部与酒红暗部 | CCA07 |
| `PC_F02_TONAL_IVORY_ASH` | 象牙白与炭灰紫 | CCA09 |
| `PC_F02_TONAL_ROSE_SCALE` | 玫瑰色阶 | CCP22、CCA12 |
| `PC_F02_TONAL_SILVER_LILAC` | 银蓝与粉紫 | CCA14 |
| `PC_F02_TONAL_EARTH_MOSS` | 土金与苔绿 | CCA15 |
| `PC_F02_TONAL_MEADOW` | 草金与森林绿 | CCA16 |
| `PC_F02_TONAL_CORAL` | 暖珊瑚强调 | CCA17 |
| `PC_F02_TONAL_SEA_LILAC` | 雾蓝与淡紫 | CCA18 |
| `PC_F02_TONAL_LIME_PINK` | 酸绿与荧粉紫 | CCA21 |
| `PC_F02_TONAL_RUSSET_SAGE` | 柔橙中调与灰绿阴影 | CCA23 |
| `PC_F02_TONAL_WARM_BEIGE_SLATE` | 暖米与冷石板灰 | CCP04 |
| `PC_F02_TONAL_OLD_ROSE_TAUPE` | 旧玫瑰与深棕灰 | CCA10 |
| `PC_F02_TONAL_PLUM_ASH` | 深蓝紫与灰玫瑰 | CCA11 |
| `PC_F02_TONAL_RUBY_ACCENT` | 黑灰酒红与局部鲜红 | CCP10 |
| `PC_F02_TONAL_PASTEL_DECAY` | 粉彩紫绿与暗紫黑 | CCA02 |
| `PC_F02_TONAL_TEAL_ORANGE_ACCENT` | 青色环境与局部暖橙 | CCP09 |
| `PC_F02_TONAL_BEIGE_SAGE_TAUPE` | 柔米灰绿与棕灰 | CCP14 |
| `PC_F02_TONAL_LILAC_BLUE_GREY` | 淡紫至灰蓝 | CCP23 |
| `PC_F02_TONAL_ICE_VIOLET_GREY` | 冰白蓝灰与冷紫 | CCA24 |
| `PC_F02_TONAL_NEON_DUAL_ACCENTS` | 深蓝底的青蓝与紫粉强调 | CCP20、CCA19 |
| `PC_F02_TONAL_MOON_CYAN` | 夜蓝冷青与浅冰白 | CCP24 |
| `PC_F02_TONAL_GUNMETAL` | 银灰亮部与枪灰阴影 | CCA20 |

## 候选色卡、保护与审查边界

候选颜色只存 HEX 与角色。兼容六套由原包元数据决定角色，另外 42 套依照每套的主轴、平衡色、强调色和暗端逐项分配。摄影目录的英文标签由本次补译，艺术目录保留原英文名与设计方中文标签。

每套预设和变量均有只读 Agent 元数据，列出适用流程、色彩指导范围、默认保护项及单独确认事项。预设记录中没有色板资产 ID、设计权重、用户对象 ID、照片附件或生成回执。应用后的资产 ID、权重和冻结快照归创作流程管理。

本记录覆盖静态数据与本地动态探针。真实摄影成片的审美评估、视觉参照授权与产品合并由后续独立审查确认。

