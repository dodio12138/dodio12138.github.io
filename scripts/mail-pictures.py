#!/usr/bin/env python3
"""把站内图标打包成 Mail 验证题的图片：python3 scripts/mail-pictures.py（需要 Pillow）
写出 workers/mail/pictures.js。换图后重新运行，再部署 workers/mail。"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'  # 一个字符一个像素，'.' 为透明
DECOYS = ['computer', 'recycle-bin', 'folder', 'notepad', 'clock', 'globe', 'speaker', 'warning']

sheet = Image.open(ROOT / 'res/img/desk-bunny.png').convert('RGBA')
def bunny(frame):
    small = sheet.crop((frame * 80, 0, frame * 80 + 80, 94)).resize((40, 47), Image.BOX)
    small.putalpha(small.getchannel('A').point(lambda a: 255 if a > 127 else 0))
    return small

pictures = {'bunny': [bunny(0), bunny(3)]}
for name in DECOYS:
    pictures[name] = [Image.open(ROOT / f'res/icon/32/{name}.png').convert('RGBA')]

# 所有图共用一张 64 色的调色板
pixels = [p[:3] for group in pictures.values() for im in group for p in im.getdata() if p[3] > 127]
strip = Image.new('RGB', (len(pixels), 1)); strip.putdata(pixels)
base = strip.quantize(64, method=Image.MEDIANCUT, dither=0)
raw = base.getpalette()[:64 * 3]
palette = [tuple(raw[i:i + 3]) for i in range(0, len(raw), 3)]

def encode(im):
    flat = im.convert('RGB').quantize(palette=base, dither=0)
    data = ''.join(CHARS[c] if p[3] > 127 else '.' for c, p in zip(flat.getdata(), im.getdata()))
    return f"{{ width: {im.width}, height: {im.height}, pixels: '{data}' }}"

lines = ['// 由 scripts/mail-pictures.py 生成，不要手改',
         'export const PALETTE = [' + ', '.join("'#%02x%02x%02x'" % c for c in palette) + '];',
         'export const PICTURES = {']
lines += [f"    '{name}': [{', '.join(encode(im) for im in group)}]," for name, group in pictures.items()]
lines[-1] = lines[-1][:-1]
(ROOT / 'workers/mail/pictures.js').write_text('\n'.join(lines) + '\n};\n')
