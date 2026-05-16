"""Generate the three icon PNGs the manifest needs (16, 32, 80 px).

The mark is a navy blue rounded square with a white serif "R" centred on it —
matching the standalone HTML tool's logo so the add-in looks like the same
product. Re-run any time you want to regenerate the icons.
"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets')
os.makedirs(OUT_DIR, exist_ok=True)

# Navy blue from the standalone tool's --accent variable
BG_COLOUR = (26, 58, 92, 255)
FG_COLOUR = (255, 255, 255, 255)


def find_serif_font(size):
    """Try a few common serif fonts available on Windows; fall back to default."""
    candidates = [
        r'C:\Windows\Fonts\georgiab.ttf',  # Georgia Bold
        r'C:\Windows\Fonts\georgia.ttf',
        r'C:\Windows\Fonts\timesbd.ttf',   # Times New Roman Bold
        r'C:\Windows\Fonts\times.ttf',
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()


def render_icon(px):
    """Render an icon at `px` size."""
    img = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded square background. Corner radius scales with size.
    radius = max(2, px // 6)
    draw.rounded_rectangle((0, 0, px - 1, px - 1), radius=radius, fill=BG_COLOUR)

    # Letter "R" centred. Pick a font size that fills ~70% of the icon height.
    font_size = int(px * 0.70)
    font = find_serif_font(font_size)
    text = 'R'
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    # Optical centring — Pillow's bbox accounts for the cap height already
    x = (px - tw) / 2 - bbox[0]
    y = (px - th) / 2 - bbox[1] - max(1, px // 20)
    draw.text((x, y), text, fill=FG_COLOUR, font=font)
    return img


for px in (16, 32, 80):
    icon = render_icon(px)
    out = os.path.join(OUT_DIR, f'icon-{px}.png')
    icon.save(out, format='PNG', optimize=True)
    print(f'wrote {out}  ({px}x{px}, {os.path.getsize(out)} bytes)')
