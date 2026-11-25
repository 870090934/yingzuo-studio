"""Generate two original 512px offline channel-check fixtures (Python standard library)."""
import base64
import json
import math
import struct
import zlib
from pathlib import Path

SIZE = 512
ROOT = Path(__file__).resolve().parents[1]


def pixel(shape, x, y):
    shadow = math.exp(-((x-260)/120)**2 - ((y-407)/16)**2)
    bg = tuple(int(c-35*shadow) for c in (242, 245, 249))
    if shape == "blue":
        dx, dy = x-256, y-84
        if abs(dx) <= 134 and abs(dx)*0.48 <= dy <= 150+128-abs(dx)*0.48:
            if dy <= 128-abs(dx)*0.48:
                return (86, 160, 246)
            return (45, 114, 212) if dx < 0 else (25, 78, 163)
    else:
        nx, ny = (x-256)/141, (y-253)/141
        radius = nx*nx + ny*ny
        if radius <= 1:
            light = max(0, -0.48*nx-0.52*ny+0.70*math.sqrt(1-radius))
            return (int(165+90*light), int(59+99*light), int(9+47*light))
    return bg


def chunk(kind, data):
    return struct.pack(">I", len(data))+kind+data+struct.pack(">I", zlib.crc32(kind+data))


def render(shape):
    raw = bytearray()
    for y in range(SIZE):
        raw.append(0)
        for x in range(SIZE):
            raw.extend(pixel(shape, x, y))
    header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 2, 0, 0, 0)
    png = bytes.fromhex("89504e470d0a1a0a")+chunk(b"IHDR", header)
    png += chunk(b"IDAT", zlib.compress(raw, 9))+chunk(b"IEND", b"")
    return "data:image/png;base64,"+base64.b64encode(png).decode("ascii")


if __name__ == "__main__":
    output = {shape: render(shape) for shape in ("blue", "orange")}
    (ROOT/"src/ui/web-check-images.json").write_text(json.dumps(output)+"\n", encoding="ascii")
