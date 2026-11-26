"""将已固定的宿主读回转写为候选用户说明。错误结果、信息不足和来源一并保留。"""


def examples(a, m, n, reverse, coverage):
    results = []

    def add(ref, rule, level, subtype, scope, observed, message, choices, unknown):
        # 原捕获没有通用草稿修订；仅给本轮研究视图绑定本地修订，不伪造生产 CAS 版本。
        results.append({
            "source": ref, "interpretation": "离线示例文案", "issues": [{
                "ruleId": rule, "level": level, "subtype": subtype, "scope": scope,
                "evidence": observed, "draftRevision": "research-view-r1/" + ref,
                "coverage": coverage[rule]["coverage"], "message": message,
                "choices": choices, "autoApply": False}],
            "coverage": {"currentHost": coverage[rule]["boundary"]}, "unknowns": unknown,
        })

    def read(case, status):
        if a[case]["status"] != status:
            raise ValueError(case + " 上游结论已改变")
        return a[case]["actual"]

    def require(condition, case):
        if not condition:
            raise ValueError(case + " 捕获与示例不一致")

    legacy = read("A03", "FAIL")
    line = next(s for s in legacy["prompt"].splitlines() if "旧卡肤色必须为深铜色" in s and "重度磨皮" in s)
    require(["skin_surface", ["TX03"]] in legacy["blocks"] and legacy["attachments"] == ["face-A"], "A03")
    add("A03+N2-19", "PF02", "CONFIRM", "旧卡描述来源", "本镜/人物A/皮肤/最终正文",
        [line, legacy["blocks"], n["N2-19"]["actual"]], "当前只用卡片保留人物，但旧卡的肤色和磨皮描述仍在发送正文里。",
        ["展开原文与 TX03", "返回工作台调整本次输入", "暂缓生成并保留草稿"], ["当前版本没有按字段剥离这段旧卡原文；像素效果未知"])
    iq = read("A11", "FAIL")
    lines = [s for s in iq["prompt"].splitlines() if s.startswith(("数字噪点：", "降噪程度：", "胶片颗粒："))]
    require(len(lines) == 3 and iq["issues"] == [], "A11")
    add("A11", "PF16", "WARN", "视觉取舍", "本镜/全幅/成像及后期",
        [*lines, {"existingIssues": iq["issues"]}], "这次同时要求强烈高感噪点和强降噪。希望优先保留哪种质感？",
        ["保留当前选择", "打开画质查看噪点和降噪", "仅本轮收起"], ["胶片颗粒可在降噪后添加；无法从文字判断最终像素"])
    for case, object_type in [("A14", "窗"), ("A15", "镜")]:
        effect = read(case, "FAIL")
        require(effect["absent"] not in effect["remaining"] and effect["target"] in effect["finalPrompt"] and not effect["error"], case)
        add(case, "PF09", "CONFIRM", "特效文字目标；窗为同类扩展对照" if case == "A14" else "特效文字目标",
            "本镜/视觉特效/" + effect["target"], [{"remaining": effect["remaining"], "compiledTarget": effect["target"]}],
            "场景列表已移除这扇窗，窗雾仍引用原名称。" if case == "A14" else "场景列表已移除这面镜子，倒影特效仍引用原名称。",
            ["确认底图中已有该物件", "打开特效重新指定对象", "返回继续编辑"],
            ["自由文字没有结构化外键，无法判断底图中的" + object_type + "是否存在"])
    for case, rule, label in [("A06", "PF08", "坐姿支撑"), ("A07", "PF10", "右手抓握")]:
        pose = read(case, "PASS")
        require(pose["validBefore"] and "已不在当前场景" in pose["afterRemoval"], case)
        add(case, rule, "BLOCK", "宿主结构化引用错误；关联规则用于导航", "本镜/姿态/" + label,
            [pose["bound"], pose["code"], pose["afterRemoval"]], pose["afterRemoval"].removeprefix("Error: "),
            ["返回场景恢复原物件", "在姿态中重选接触对象", "保留草稿稍后处理"], ["此门禁仅适用于已显式绑定的物件"])
    require(reverse["staleRejected"] and reverse["explicitFieldAdoption"], "A21")
    add("A21", "PF04", "BLOCK", "宿主拒绝旧预览", "专业反推/当前草稿/逐项采用",
        [{"staleRejected": True, "explicitFieldAdoption": True}], "预览后草稿有了新编辑。重新核对差异后再采用。",
        ["重新读取草稿并预览", "只看原任务", "返回保留现有编辑"], ["原捕获未记录数值修订号"])
    require(m["acceptedAndStored"] and m["actualLayer"] != m["bindingTarget"], "M13")
    add("M13+A10", "PF05", "CONFIRM", "绑定错位已观测；缺宿主拦截", "组合采用/灯A与灯B/颜色",
        [m, {"directLampLock": read("A10", "PASS")["protectedTarget"]}],
        "灯的顺序变了。组合记录指向灯 A，保存值却落在灯 B。先核对两盏灯。",
        ["分别打开两盏灯比较", "取消本次组合并返回", "按灯 ID 重新选择"], ["未验证一般组合中自动修复错位；不是灯已删除"])
    require("双手插兜" in n["N2-10"]["actual"] and "右手持扇" in n["N2-10"]["actual"], "N2-10")
    add("N2-10+A07", "PF10", "CONFIRM", "跨库同镜动作", "同镜/一个人物/右手/姿态及服装",
        [n["N2-10"]["actual"], n["N2-17"]["actual"]], "右手持扇和双手插兜都进入本镜正文。这是同一瞬间，还是前后两个动作？",
        ["保留扇子并调整右手动作", "说明动作先后", "返回查看两处原文"], ["只从文字无法判断动态时序，已绑定道具缺失另走宿主门禁"])
    return results
