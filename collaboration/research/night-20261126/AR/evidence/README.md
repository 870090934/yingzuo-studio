# 隔离重放记录

以 0.1.66 为工作树基线，读取 README 所列 B、M、N4、X 及 #69 的固定 Git blob。在本地已有 tsx 依赖时，从仓库根目录执行：

~~~powershell
node D:/YingzuoStudio/repo/node_modules/tsx/dist/cli.mjs collaboration/research/night-20261126/AR/evidence/replay.mjs
~~~

实际 stdout 保存在 [replay.log](replay.log)。4 例的 18 条选项引用均能按坐标、owner、变量和选项回查 B 出厂编译记录。所有 PF 编号均回查 N4 当前覆盖度。AR01 只核一份单张候选；另外三例调用原版 readStoryboardPlan、freezeStoryboard、storyboardInputs，用内存构造 9、6、3 镜，合计 18 个独立冻结记录。每组另测重排后按原稳定 ID 选择、覆盖锁定造型被拒、明确省略样片后引用消失、源计划前后相等。AR04 三镜保留两项委托锚点，未带入示例折扇。

复跑范围为参数引用、契约静态边界、主持分镜的纯函数。没有读浏览器用户档案、实例化任务服务或连接生成通道。N4 的 PF10 缺口、M13 已有实测以及 X 的设计边界均由其原固定证据支持，不在本次重复执行。
