# P14 · 联合验证与交付

每片交工程 SHA、父 SHA、独占文件、原入口、测试命令、原始结果路径及未验条件。主开发按 Git 树去重，先确认切片在同一基线正常入口可到达，再做联合回归。全套依赖齐备后只构建一个正式候选。测试记录必须标工程 SHA、包哈希、扩展 ID、浏览器版本、资料类型、是否存在真实发送。

1. 编包阶段重用 #115 的固定基线证据，另在本树用 Node 24 离线安装锁文件依赖，串行复跑 category-reverse 的 preview/runtime/actions/professional、installed-agent、workbench-codex-consult、preparation-jobs 和 prompt-budget-queue 八个测试文件。本轮报告见 baseline.json。旧全量 746 项用时 149.65 秒，不能挂账为整版新回归。
2. 联合候选用 npm run check、node --import tsx --test --test-concurrency=1 "tests/*.test.ts"、npm run build。运行正常工作台入口、普通三按钮、分镜去重、旧反推与结构、受保护人物/妆服、相册、备份与精确撤销。旧用例失败留原日志和同条件对照。
3. 分类浏览器证据用 scripts/build-category-reverse-fixture.mjs 输出全新验证副本，沿 collaboration/verification/category-reverse-panel/installed-browser.mjs 的 --actions 和独立 Chromium。参照 #115 的已测命令及目录约束；fixture worker 与交付的生产 worker 分列。普通工作台用生产构建核查无报价不可派发、无 Native 或外联影响。P01/P02 另交新入口五档宽、键盘、焦点和任务存续截图，两者不可相互替代。
4. 最终 ZIP 按 manifest 选择实际 service_worker，分列版本、源 SHA、ZIP SHA256、文件清单、固定扩展 ID。用独立 profile、合成卡/资产/旧终态任务检验程序副本 current→previous→current，逐次回读加载版本、冻结记录、附件顺序与程序散列；参照 collaboration/verification/first-install-candidate/{artifact-checks,roundtrip}.mjs。旧发布脚本存在指定版本前提，先核对当期配置再复用，禁止指向现用路径。本轮无个人 Chrome、真实桥/用户数据、安装、发布或模型授权。
5. 对原工作台回归、已集成新功能、合成试验、真实通道和真实视觉分别结论。去重取舍、配方引擎、外源权利或模型费用的未决项单列；含假成功、未经验证却可发送、原稿丢失或无法回退不得作为完整可用版本交付。

**估时口径**　一次基线八文件约 5 秒、全套既有工程约 2.5 分钟，仅指测试执行时间。资料准备、浏览器、冲突修正和跨包复核另计。接口已定且有固定产物时，单个原入口集成及正反浏览器验收暂估 0.5–2 个工程小时；统一候选构建、全量、专项浏览器和副本往返暂估 2–4 个工程小时，前提是各包均已交付且未出现回归。以第一批真实耗时校正；整版日期取决于尚未映射模块，现无可靠承诺。

最终交接以[产品与联动用例审计](../../spec/P14/最终同源审计-6e4ef41.md)和[同版实测](联合验收-bdd5557.md)为准。P12 的快速配方冲突优先级和模型路由顺序已按[负责人裁决](../../spec/P12/功能绑定与裁决.md)固定。新增适配器接入及真实通道验证仍待完成。
