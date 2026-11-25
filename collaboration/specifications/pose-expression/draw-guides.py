
"""Build the project's original display-only pose diagrams with Pillow."""
from math import atan2, cos, sin
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[3] / "src" / "assets" / "pose-guides"
SIZE = (280, 240)
SCALE = 3
PAPER = "#f7f3ee"
INK = "#514a50"
BONE = "#dbd3cc"
ACCENT = "#9f4c34"
GRID = "#d9ccc2"
WHITE = "#fffcf8"

# Landmarks use canvas coordinates. The silhouettes illustrate relationships,
# not joint angles or the subject's body proportions.
STAND = [(137, 49), (137, 69), (112, 81), (162, 81), (105, 112), (166, 112),
         (105, 139), (167, 139), (124, 134), (150, 134), (122, 170), (153, 170),
         (121, 205), (156, 205)]
SIT = [(131, 53), (132, 74), (110, 83), (151, 81), (107, 111), (163, 110),
       (121, 132), (176, 127), (112, 137), (145, 135), (149, 151), (172, 151),
       (147, 205), (182, 205)]

def edit(points, updates):
    return [updates.get(i, p) for i, p in enumerate(points)]

def mirror(points):
    return [(280 - x, y) for x, y in points]

def image():
    canvas = Image.new("RGB", tuple(s * SCALE for s in SIZE), PAPER)
    draw = ImageDraw.Draw(canvas)
    for x in range(20, 280, 20):
        for y in range(20, 240, 20):
            draw.point((x * SCALE, y * SCALE), fill=GRID)
    return canvas, draw

def pts(points):
    return [(round(x * SCALE), round(y * SCALE)) for x, y in points]

def line(draw, points, color=INK, width=2):
    draw.line(pts(points), fill=color, width=width * SCALE, joint="curve")

def dot(draw, p, r=4, color=ACCENT):
    x, y = p
    draw.ellipse(pts([(x-r, y-r), (x+r, y+r)]), fill=color)

def ring(draw, p, r=9):
    x, y = p
    draw.ellipse(pts([(x-r, y-r), (x+r, y+r)]), outline=ACCENT, width=SCALE)
    dot(draw, p, 3)

def arrow(draw, start, tip, size=7):
    x, y = tip
    angle = atan2(y-start[1], x-start[0])
    line(draw, [start, tip], ACCENT, 2)
    line(draw, [(x-size*cos(angle-.5), y-size*sin(angle-.5)), tip,
                (x-size*cos(angle+.5), y-size*sin(angle+.5))], ACCENT, 2)

def surface(draw, path):
    line(draw, path, GRID, 7)
    line(draw, path, INK, 1)

def figure(name, joints, contacts=(), props=(), arrows=(), nose=0):
    canvas, draw = image()
    line(draw, [(49, 211), (232, 211)], GRID, 2)
    for prop in props:
        surface(draw, prop)
    h, n, sl, sr, el, er, wl, wr, pl, pr, kl, kr, al, ar = joints
    for path in [(sl, el, wl), (pl, kl, al), (pr, kr, ar), (sr, er, wr)]:
        line(draw, path, INK, 11)
        line(draw, path, BONE, 7)
        for joint in path:
            dot(draw, joint, 2, INK)
    torso = [sl, n, sr, pr, pl, sl]
    draw.polygon(pts(torso), fill=BONE)
    line(draw, torso, INK)
    line(draw, [sl, sr], INK, 1)
    line(draw, [pl, pr], INK, 1)
    line(draw, [n, ((pl[0]+pr[0])/2, (pl[1]+pr[1])/2)], GRID, 2)
    x, y = h
    draw.ellipse(pts([(x-14, y-17), (x+14, y+17)]), fill=BONE, outline=INK, width=2*SCALE)
    if nose:
        line(draw, [(x+9*nose, y-2), (x+16*nose, y+1), (x+10*nose, y+4)], INK, 1)
    for a, k in [(al, kl), (ar, kr)]:
        end_x = a[0] + (9 if a[0] >= k[0] else -9)
        line(draw, [a, (end_x, a[1]+3)], INK, 4)
    for start, tip in arrows:
        arrow(draw, start, tip)
    for contact in contacts:
        ring(draw, contact)
    save(canvas, name)

def save(canvas, name):
    canvas.resize(SIZE, Image.Resampling.LANCZOS).save(OUT / (name + ".webp"), quality=90, method=6)

def face(name, mode):
    canvas, draw = image()
    draw.ellipse(pts([(71, 32), (209, 208)]), fill=WHITE, outline=GRID, width=2*SCALE)
    for x in (111, 169):
        line(draw, [(x-14, 89), (x, 85), (x+14, 88)], INK)
        eye = 4 if mode == "soft" else 8
        line(draw, [(x-15, 108), (x-6, 108-eye), (x+6, 108-eye), (x+15, 108)], INK)
        line(draw, [(x-15, 108), (x, 112), (x+15, 108)], INK)
        dot(draw, (x-7 if mode == "side" else x, 107), 4, ACCENT)
        if mode == "focus":
            line(draw, [(x-9, 116), (x+7, 115)], ACCENT)
    line(draw, [(141, 113), (137, 132), (143, 134)], GRID)
    lips = {
        "smile": [(120, 150), (131, 156), (149, 156), (160, 150)],
        "press": [(123, 153), (140, 152), (157, 153)],
    }
    line(draw, lips.get(mode, [(123, 154), (140, 155), (157, 154)]),
         ACCENT if mode in lips else INK, 2)
    if mode in ("gaze", "side"):
        arrow(draw, (140, 185), (97 if mode == "side" else 140, 170 if mode == "side" else 161))
    save(canvas, name)

def hand(name, mode):
    canvas, draw = image()
    wrist = [(124, 198), (155, 198)]
    palm = [wrist[0], (113, 153), (117, 120), (161, 120), (166, 156), wrist[1]]
    draw.polygon(pts(palm), fill=BONE)
    line(draw, palm, INK)
    fingers = [
        [(116, 155), (99, 146), (90, 133)],
        [(120, 126), (114, 100), (116, 77)],
        [(131, 122), (132, 91), (137, 63)],
        [(145, 122), (151, 92), (158, 72)],
        [(159, 126), (172, 104), (180, 95)],
    ]
    if mode == "ring":
        fingers[3] = [(145, 122), (150, 100), (142, 93), (138, 109)]
    if mode in ("pinch", "hair"):
        fingers[0] = [(116, 155), (98, 138), (103, 116), (114, 106)]
        fingers[1] = [(120, 126), (119, 104), (111, 96)]
    if mode == "grip":
        surface(draw, [(100, 92), (183, 149)])
        fingers[0] = [(116, 155), (102, 139), (108, 127), (117, 124)]
        fingers[1:] = [
            [(x, 124+(x-120)//2), (x+3, 101+(x-120)//2), (x-7, 105+(x-120)//2)]
            for x in (120, 133, 146, 159)
        ]
    if mode == "hair":
        for offset in (0, 5, 10):
            line(draw, [(81+offset, 43), (71+offset, 82), (83+offset, 114), (79+offset, 158)], GRID)
    if mode == "pinch":
        surface(draw, [(54, 56), (103, 101), (116, 101), (83, 171)])
    for index, finger in enumerate(fingers):
        line(draw, finger, INK, 9)
        line(draw, finger, "#ecd3c4" if mode == "ring" and index == 3 else BONE, 6)
        if (mode == "ring" and index == 3) or (mode in ("pinch", "hair", "grip") and index in (0, 1)):
            ring(draw, finger[-1], 6)
    save(canvas, name)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    chair = [[(102, 143), (171, 143), (169, 211)], [(104, 143), (106, 211)]]
    figure("stand", STAND, [(121, 208), (156, 208)], arrows=[((137, 151), (137, 193))])
    weighted = edit(STAND, {0:(148,49), 1:(147,69), 2:(121,82), 3:(169,77), 8:(129,138),
                            9:(159,133), 10:(109,173), 11:(156,170), 12:(108,201), 13:(156,205)})
    figure("stand-left", weighted, [(156,208)], arrows=[((156,145),(156,196))])
    figure("stand-cross", edit(weighted, {10:(143,171),12:(170,201)}), [(156,208)],
           arrows=[((156,145),(156,193))])
    turn = edit(STAND, {0:(151,49), 1:(145,71), 2:(127,82), 3:(153,78), 5:(145,115), 7:(147,136),
                        8:(129,135), 9:(148,132), 11:(146,170), 13:(156,201)})
    figure("turn", turn, [(121,208)], nose=1, arrows=[((160,65),(184,47))])
    figure("turn-right", mirror(turn), [(159,208)], nose=-1, arrows=[((120,65),(96,47))])
    figure("sit", SIT, [(122,143),(147,207),(182,207)], chair)
    figure("sit-side", edit(SIT,{0:(138,53),2:(114,82),3:(145,83),11:(181,154),13:(197,206)}),
           [(122,143),(197,208)], chair, nose=1)
    figure("sit-cross", edit(SIT,{10:(161,154),12:(186,184)}), [(122,143),(179,208)], chair)
    figure("floor", edit(SIT,{0:(118,114),1:(117,133),2:(98,145),3:(135,143),4:(88,170),
           5:(146,170),6:(83,207),7:(156,186),8:(103,199),9:(131,198),
           10:(154,194),11:(173,160),12:(176,202),13:(186,205)}), [(112,209),(186,208)])
    figure("crouch", edit(STAND,{0:(153,103),1:(145,121),2:(124,128),3:(160,129),
           4:(109,149),5:(168,150),6:(118,166),7:(160,168),8:(114,173),
           9:(145,171),10:(130,157),11:(168,157),12:(128,205),13:(165,205)}), [(128,208),(165,208)])
    figure("kneel", edit(STAND,{0:(139,70),1:(139,90),2:(117,101),3:(160,101),
           4:(110,128),5:(165,132),6:(105,155),7:(178,153),8:(122,154),
           9:(151,154),10:(117,204),11:(188,160),12:(88,205),13:(191,206)}),
           [(117,207),(191,208)])
    figure("lie", [(212,164),(191,170),(182,185),(183,155),(158,189),(204,145),
           (140,193),(219,157),(131,187),(133,161),(98,191),(92,157),(66,197),(55,184)],
           [(165,194),(122,194)], [[(49,199),(234,199)]], nose=1)
    walk = edit(STAND,{0:(154,50),1:(151,71),2:(130,79),3:(166,83),4:(120,107),5:(180,104),
                       6:(104,122),7:(191,120),8:(133,132),9:(153,135),
                       10:(113,171),11:(175,164),12:(88,201),13:(202,207)})
    figure("walk", walk, [(82,207),(202,209)], arrows=[((149,231),(190,231))], nose=1)
    figure("walk-turn", edit(walk,{0:(145,50),3:(155,81),12:(101,191),13:(173,204)}),
           [(173,209)], arrows=[((140,71),(111,55))], nose=-1)
    figure("lean", edit(STAND,{0:(103,50),1:(107,71),2:(88,83),3:(136,81),
           4:(85,113),5:(150,111),6:(92,138),7:(143,139),8:(107,134),9:(135,134)}),
           [(86,84),(121,210),(156,210)], [[(83,35),(83,211)]])
    figure("rail", edit(STAND,{3:(163,83),5:(168,120),7:(206,118)}),
           [(182,119),(121,208),(156,208)], [[(169,122),(220,122),(220,211)]])
    figure("sofa", edit(SIT,{0:(110,53),1:(114,74),2:(95,81),3:(133,81),4:(109,112),5:(146,107)}),
           [(102,99),(123,143)], [[(80,81),(100,144),(176,144),(176,191)],[(97,191),(178,191)]])
    for name, mode in [("hand-relax","relax"),("hand-hair","hair"),("hand-pinch","pinch"),
                       ("hand-grip","grip"),("hand-ring","ring")]:
        hand(name, mode)
    for name, mode in [("gaze","gaze"),("gaze-side","side"),("smile","smile"),
                       ("press","press"),("soft","soft"),("focus","focus")]:
        face(name, mode)

if __name__ == "__main__":
    main()
