# 最终同源证据复验

产品源码 31351a7de0aeb8652dac9d379c00729428c357ee。原样制品和隔离制品的完整指纹见 artifacts.json。隔离构建的接缝与指纹见 isolation.json。

各 JSON 的 Chromium 行由实际工作台读回验证，workerDigest 对应 artifacts.json 的原样或隔离 worker，UI 固定同一摘要。四份旧档及 S1 程序另在各自的 records 或 launches 内保留加载证据。浏览器合成资料、TEMP/TMP、日志均位于 D 盘独立目录。

- build/check/p06/full 由同一独立检出的源码执行。contract 运行审批包根索引脚本。保存了逐用例 TAP。
- 主审精确反例和复验脚本在 repro。原有组用例沿 p06-s0 至 p06-s5 的工程入口，并使用原合成资料。D 盘测试根中的工作树和自动化脚本仍可用于重放。
- 隔离构建由原产品的构建产物导出，再替换通道接缝并阻断外联连接器。原样构建未更改业务通道，测试 profile 仅加载受测扩展和合成资料。
