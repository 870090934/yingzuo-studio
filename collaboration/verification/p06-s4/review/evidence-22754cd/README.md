# S4 同版独审复现

在固定源码的隔离工作树构建 dist/extension。沿用历史验收的本机 PLAYWRIGHT_CORE 和 CHROMIUM_PATH。四域和扩展审查脚本由原 s2-browser.mjs 运行，参数依次为扩展目录、证据文件、受测完整 SHA 及 .mjs 文件 URI。环境变量 S4_FIXTURES_URL、S4_TARGET_URL、S4_BOUNDARY_URL 分别指向原 s2-fixtures.mjs、s4-target-fixtures.mjs 与 s4-tool-boundary.mjs 的文件 URI。

after-successor-audit.mjs 从真实两入口演练取消、落库回包丢失后按原号恢复、确认和撤销，追加修订授权、原导演角色和同稿后继原号反例。four-scope-audit.mjs 用正式 Chrome 消息与 IndexedDB 读回验证四域。series-impact 探针脚本受测文件 SHA-256 为 61fe1fd1d8a9ca85c6bd55483e83fa0dde9f91ce1e1dab842b98224612ff3684。

证据文件中个别 case 的 passed=true 表示探针成功记录观测。应按独审文件判读原导演 capability、回执状态以及系列影响是否符合合同。夹具只用合成资料，Chrome 扩展卸除 Native Messaging 并拦截全部 HTTP(S)。
