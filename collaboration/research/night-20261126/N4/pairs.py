"""每项提供两个独立合成输入和可复算判据。只描述研究候选，不接入工作台。"""
from dataclasses import dataclass


@dataclass(frozen=True)
class Pair:
    fields: str
    positive: tuple
    negative: tuple
    predicate: object


def omitted(sent, allowed):
    return bool(set(sent) - set(allowed))


PAIRS = {
    "PF01": Pair("实际附件 参与名册", (["face-A", "ref-B"], ["face-A"]), (["face-A"], ["face-A"]), omitted),
    "PF02": Pair("实际改写属性 当次人物权限", (["眼距"], ["眼线"]), (["眼线", "发型"], ["眼线", "发型"]), omitted),
    "PF03": Pair("造型 明确展示要求", ("遮眼刘海", "双眼完整可见"), ("齐颌短发", "保留面部结构"),
                 lambda style, request: style == "遮眼刘海" and request == "双眼完整可见"),
    "PF04": Pair("预览修订 当前修订", (5, 6), (6, 6), lambda preview, current: preview != current),
    "PF05": Pair("变更键 锁定键", (["lamp-A/LC"], ["lamp-A/LC"]), (["lamp-B/LC"], ["lamp-A/LC"]),
                 lambda changes, locks: bool(set(changes) & set(locks))),
    "PF06": Pair("任务模式 有效底图数", ("edit", 0), ("edit", 1), lambda mode, bases: mode == "edit" and bases != 1),
    "PF07": Pair("待核对原操作 新派发操作", ("op-18", "op-18"), ("op-18", "op-19"), lambda pending, send: pending == send),
    "PF08": Pair("接触要求 支撑归属", ("坐上沙发", None), ("坐地", "地面"), lambda pose, support: pose == "坐上沙发" and support is None),
    "PF09": Pair("要求反射 有效镜面 来源已确认", (True, [], False), (True, [], True),
                 lambda needs, mirrors, confirmed_external: needs and not mirrors and not confirmed_external),
    "PF10": Pair("手部要求1 手部要求2 同时刻", ("A/右手/持扇", "A/双手/插兜", True), ("A/右手/持扇", "A/双手/插兜", False),
                 lambda first, second, simultaneous: simultaneous and (first, second) == ("A/右手/持扇", "A/双手/插兜")),
    "PF11": Pair("色温目标 RGB目标", ("A@曝光1", "A@曝光1"), ("A@曝光1", "B@曝光1"), lambda kelvin, rgb: kelvin == rgb),
    "PF12": Pair("已绑定灯ID 有效灯ID", ("lamp-A", ["lamp-B"]), (None, ["lamp-B"]),
                 lambda target, ids: target is not None and target not in ids),
    "PF13": Pair("全身主构图 面部极近景主构图", ("shot-1/final", "shot-1/final"), ("shot-1/final", "shot-2/final"),
                 lambda wide, close: wide == close),
    "PF14": Pair("模式 原冻结画幅 要求画幅", ("沿用原任务", "3:4", "16:9"), ("新创作", "3:4", "16:9"),
                 lambda mode, old, new: mode == "沿用原任务" and old != new),
    "PF15": Pair("证据 用途", ("像素HEX", "认定真实灯色"), ("像素HEX", "用户明确设计灯色"),
                 lambda source, purpose: source == "像素HEX" and purpose == "认定真实灯色"),
    "PF16": Pair("粒状正要求 粒状负要求", ("最终所有颗粒可见", "最终无任何颗粒"), ("叠加胶片颗粒", "先降传感器噪声"),
                 lambda positive, negative: positive == "最终所有颗粒可见" and negative == "最终无任何颗粒"),
    "PF17": Pair("实际处理区域 授权区域", (["背景", "脸"], ["背景"]), (["背景"], ["背景"]), omitted),
    "PF18": Pair("主媒介甲区域阶段 主媒介乙区域阶段", ("背景/终稿", "背景/终稿"), ("背景/终稿", "人物/终稿"),
                 lambda left, right: left == right),
    "PF19": Pair("必要锁定事实 实际正文事实", (["左胸单枚", "双袖口"], ["左胸单枚"]), (["左胸单枚", "双袖口"], ["双袖口", "左胸单枚"]), omitted),
    "PF20": Pair("实际声明附件用途 允许用途", (["姿态", "服装"], ["姿态"]), (["姿态"], ["姿态"]), omitted),
    "PF21": Pair("拍摄对象 实际复制绑定对象", ("A", "B"), ("A", "A"), lambda subject, target: subject != target),
    "PF22": Pair("待采用镜头修订 当前镜头修订", ("shot-A/r2", "shot-A/r3"), ("shot-A/r2", "shot-A/r2"),
                 lambda pending, target: pending != target),
    "PF23": Pair("实际写入项 可采用且已确认项", (["观察面部", "短发"], ["短发"]), (["短发"], ["短发"]), omitted),
    "PF24": Pair("仍合理的字段候选", (["S03", "S04", "S05"],), (["S05"],), lambda plausible: len(plausible) > 1),
}
