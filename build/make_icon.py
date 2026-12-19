from pathlib import Path
import struct
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
source = Image.open(ROOT / "public" / "miku-login.jpg").convert("RGB")
source = source.resize((256, 256), Image.Resampling.LANCZOS).convert("L")

# Create a standards-compliant 256x256, 1-bit Windows icon (DIB, not PNG-in-ICO).
# Two colours keep the Miku portrait crisp at taskbar size.
xor_rows = []
for y in range(255, -1, -1):
    row = bytearray(32)
    for x in range(256):
        if source.getpixel((x, y)) > 95:
            row[x // 8] |= 1 << (7 - (x % 8))
    xor_rows.append(bytes(row))

xor_bitmap = b"".join(xor_rows)
and_mask = bytes(32 * 256)
palette = bytes((0, 0, 0, 0, 240, 190, 30, 0))  # black and cyan, BGRA
image_size = len(xor_bitmap) + len(and_mask)
dib_header = struct.pack(
    "<IiiHHIIiiII",
    40, 256, 512, 1, 1, 0, image_size, 0, 0, 2, 2
)
dib = dib_header + palette + xor_bitmap + and_mask
entry = struct.pack("<BBBBHHII", 0, 0, 2, 0, 1, 1, len(dib), 22)
ico = struct.pack("<HHH", 0, 1, 1) + entry + dib

target = ROOT / "build" / "icon.ico"
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes(ico)

# Read it back to catch malformed output before electron-builder starts.
check = Image.open(target)
if check.size != (256, 256):
    raise RuntimeError(f"Generated icon has unexpected size: {check.size}")
print(f"Generated {target} ({len(ico)} bytes, {check.size[0]}x{check.size[1]})")
