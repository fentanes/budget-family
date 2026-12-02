"""Gera os ícones PNG do app sem dependências (só a biblioteca padrão).

Uso: python3 tools/make_icons.py
Desenho: fundo oliva, creme e tijolo com dois círculos sobrepostos (duas pessoas dividindo).
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "docs" / "icons"
BG_TOP = (82, 99, 52)
BG_BOTTOM = (54, 66, 33)
LEFT = (244, 237, 224)
RIGHT = (190, 88, 50)
SS = 3  # supersampling para bordas suaves


def write_png(path, w, h, pixels):
    raw = b"".join(b"\x00" + bytes(pixels[y * w * 3:(y + 1) * w * 3]) for y in range(h))

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def color_at(x, y):
    """x, y normalizados em [0,1]. Retorna RGB."""
    t = y
    col = tuple(BG_TOP[i] + (BG_BOTTOM[i] - BG_TOP[i]) * t for i in range(3))
    r = 0.2
    cl = (0.39, 0.5)
    cr = (0.61, 0.5)
    in_l = (x - cl[0]) ** 2 + (y - cl[1]) ** 2 <= r * r
    in_r = (x - cr[0]) ** 2 + (y - cr[1]) ** 2 <= r * r
    if in_r:
        col = RIGHT
    if in_l:
        col = LEFT
    if in_l and in_r:
        col = (232, 170, 130)
    return col


def render(size):
    px = []
    n = SS * SS
    for y in range(size):
        for x in range(size):
            acc = [0.0, 0.0, 0.0]
            for sy in range(SS):
                for sx in range(SS):
                    c = color_at((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size)
                    acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]
            px.extend(int(round(v / n)) for v in acc)
    return px


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, size in [("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)]:
        write_png(OUT / name, size, size, render(size))
        print("ok", name)
