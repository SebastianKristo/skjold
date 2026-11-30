# Midlertidig ikon til logoen i drive/merke/ er klar: avrundet flis med Skjold-gradienten og tre lagdelte ark.
# Bruk: python3 scripts/plassholder-ikon.py src-tauri/icons/plassholder-1024.png
import sys
from PIL import Image, ImageDraw

N = 1024
farger = [(0xf0, 0xc4, 0x6a), (0xe0, 0x70, 0x5a), (0xb0, 0x4a, 0x9a), (0x7a, 0x8c, 0xff), (0x5f, 0xb3, 0xa1)]

def blanding(t):
    t = max(0.0, min(1.0, t)) * (len(farger) - 1)
    i = min(int(t), len(farger) - 2)
    f = t - i
    a, b = farger[i], farger[i + 1]
    return tuple(int(a[k] + (b[k] - a[k]) * f) for k in range(3))

grad = Image.new("RGB", (N, N))
px = grad.load()
for y in range(N):
    for x in range(N):
        px[x, y] = blanding((x + y) / (2 * N))

maske = Image.new("L", (N, N), 0)
ImageDraw.Draw(maske).rounded_rectangle([64, 64, N - 64, N - 64], radius=220, fill=255)
ikon = Image.new("RGBA", (N, N), (0, 0, 0, 0))
ikon.paste(grad, (0, 0), maske)

d = ImageDraw.Draw(ikon)
# Tre ark lagt oppå hverandre, litt forskjøvet.
for i, alfa in enumerate([90, 150, 255]):
    x0, y0 = 300 + i * 46, 250 + i * 70
    d.rounded_rectangle([x0, y0, x0 + 330, y0 + 400], radius=48, fill=(11, 11, 12, alfa))
# Bretten på det øverste arket.
x0, y0 = 392, 390
d.polygon([(x0 + 240, y0), (x0 + 330, y0 + 90), (x0 + 240, y0 + 90)], fill=(242, 242, 238, 255))
ikon.save(sys.argv[1] if len(sys.argv) > 1 else "plassholder-1024.png")
