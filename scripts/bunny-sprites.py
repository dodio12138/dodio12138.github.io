#!/usr/bin/env python3
"""画 Bunnysweeper、磁盘碎片整理和“咬断的网线”用的像素图：python3 scripts/bunny-sprites.py（需要 Pillow）
每个字符一个像素；face() 只写左半边，右半边镜像。改图后重新运行即可。"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'res'
COLORS = {
    'K': '#000000', 'W': '#ffffff', 'S': '#c0c0c0', 'D': '#808080', 'L': '#dfdfdf',
    'P': '#ff9999', 'N': '#cc6666', 'R': '#cc3333',
    'O': '#ee8833', 'H': '#ffbb77', 'B': '#aa5522', 'G': '#339933', 'g': '#66bb44',
    'c': '#99ccff', 'b': '#6699cc', 'n': '#336699', 'T': '#ffddbb', 't': '#ddaa88', 'w': '#996633',
}

def draw(rows, size=None):
    w, h = size or (max(map(len, rows)), len(rows))
    im = Image.new('RGBA', (w, h))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in COLORS:
                im.putpixel((x, y), tuple(int(COLORS[ch][i:i + 2], 16) for i in (1, 3, 5)) + (255,))
    return im

def face(half):
    return draw([row + row[::-1] for row in half])

def strip(images):
    out = Image.new('RGBA', (sum(i.width for i in images), images[0].height))
    x = 0
    for im in images:
        out.paste(im, (x, 0)); x += im.width
    return out

# ---------- 16px：睡着 / 吵醒 ----------
EARS16 = ['...KK...', '..KWPK..', '..KWPK..', '..KWPK..', '..KWPKKK', '..KWWWWW', '.KWWWWWW']
CHIN16 = ['.KWWWWKW', '.KSWWWWK', '..KSWWWW', '...KSSSS', '....KKKK', '........']
asleep = face(EARS16 + ['.KWWWWWW', '.KWKKWWW', '.KPWWWWN'] + CHIN16)
awake = face(EARS16 + ['.KWKKWWW', '.KWKKWWW', '.KPWWWWN'] + CHIN16)

CARROT = [
    '......g..G......', '.....gG.GG.G....', '......GGG.G.....', '.....KGGGGK.....', '....KOOGOOBK....',
    '....KHOOOOBK....', '....KHOOBBBK....', '....KHOOOOBK....', '.....KOOOBK.....', '.....KBBOBK.....',
    '.....KHOOBK.....', '......KOBK......', '......KOBK......', '.......KK.......', '................', '................']
carrot = draw(CARROT, (16, 16))
wrong = carrot.copy()   # 插错的胡萝卜：打叉
for i in range(12):
    for d in (0, 1):
        for x in (2 + i + d, 13 - i + d - 1):
            wrong.putpixel((x, 1 + i), (204, 51, 51, 255))
strip([asleep, awake, carrot, wrong]).save(ROOT / 'img/sweeper-tiles.png')

# ---------- 24px：开局按钮上的脸（平常 / 紧张 / 赢了 / 被吵醒） ----------
EARS24 = ['....KKK.....', '...KWWWK....', '...KWPPK....', '...KWPPK....', '...KWPPK....', '...KWPPK....', '...KWPPKKKKK',
          '...KWWWWWWWW', '..KWWWWWWWWW', '.KWWWWWWWWWW']
CHIN24 = ['.KSWWWWWWWWW', '..KSWWWWWWWW', '...KSSWWWWWW', '....KKSSSSSS', '......KKKKKK', '............']
def face24(eyes, mouth):
    return face(EARS24 + eyes + mouth + CHIN24)
SMILE = ['.KWPPWWWWWWN', '.KWWWWWWWKWK', '.KWWWWWWWWKW', '.KWWWWWWWWWW']
faces = [
    face24(['.KWWWWWWWWWW', '.KWWWKKWWWWW', '.KWWWKKWWWWW', '.KWWWKKWWWWW'], SMILE),
    face24(['.KWWWKKKWWWW', '.KWWKWWWKWWW', '.KWWKWKKKWWW', '.KWWWKKKWWWW'], ['.KWWWWWWWWWN', '.KWWWWWWWWWW', '.KWWWWWWWWKK', '.KWWWWWWWWKK']),
    face24(['.KWWWWWWWWWW', '.KWWWKKWWWWW', '.KWWKWWKWWWW', '.KWWWWWWWWWW'], ['.KPPPWWWWWWN', '.KPPPWWWWKWK', '.KWWWWWWWWKK', '.KWWWWWWWWWR']),
    face24(['.KWKKWWWWWWW', '.KWWWKKWWWWW', '.KWWWKKKWWWW', '.KWWWRKWWWWW'], ['.KWWWWWWWWWN', '.KWWWWWWWWWW', '.KWWWWWWWKKK', '.KWWWWWWKWWW']),
]
strip(faces).save(ROOT / 'img/sweeper-faces.png')

# ---------- 程序图标 ----------
def tile(size, edge):
    im = Image.new('RGBA', (size, size), (192, 192, 192, 255))
    for i in range(edge):
        for k in range(i, size - i):
            for xy, c in (((k, i), (255, 255, 255)), ((i, k), (255, 255, 255)), ((k, size - 1 - i), (128, 128, 128)), ((size - 1 - i, k), (128, 128, 128))):
                im.putpixel(xy, c + (255,))
    for k in range(size):
        im.putpixel((k, size - 1), (0, 0, 0, 255)); im.putpixel((size - 1, k), (0, 0, 0, 255))
    return im
icon = tile(32, 2)
nap = face24(['.KWWWWWWWWWW', '.KWWWWWWWWWW', '.KWWKWWKWWWW', '.KWWWKKWWWWW'], SMILE)
icon.alpha_composite(nap, (4, 3))
icon.save(ROOT / 'icon/32/bunnysweeper.png')
asleep.save(ROOT / 'icon/16/bunnysweeper.png')

# 碎片整理：3×3 的彩色方块，右上角那块还没归位
BLOCKS = [('#66cccc', '#339999'), ('#6699cc', '#336699'), ('#cc6666', '#993333'), ('#ffcc66', '#cc9933'), ('#66bb66', '#339933')]
def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
def blocks(size, cell, spots):
    im = Image.new('RGBA', (size, size))
    for x0, y0, c in spots:
        mid, dark = map(rgb, BLOCKS[c])
        for y in range(cell):
            for x in range(cell):
                edge = x in (0, cell - 1) or y in (0, cell - 1)
                col = (0, 0, 0, 255) if edge else (255, 255, 255, 255) if x == 1 or y == 1 else dark if x == cell - 2 or y == cell - 2 else mid
                im.putpixel((x0 + x, y0 + y), col)
    return im
blocks(32, 10, [(1, 21, 0), (10, 21, 0), (19, 21, 1), (1, 12, 1), (10, 12, 2), (19, 12, 2), (1, 3, 3), (10, 3, 3), (21, 0, 4)]).save(ROOT / 'icon/32/defrag.png')
blocks(16, 6, [(0, 10, 0), (5, 10, 1), (10, 10, 1), (0, 5, 2), (5, 5, 3), (10, 3, 4)]).save(ROOT / 'icon/16/defrag.png')

# ---------- 咬断的网线：可以横向重复的一段、露出铜丝的断口、贴好的胶布 ----------
CABLE = ['K' * 8, 'cccccccc', 'bbbbbbbb', 'bbbbbbbb', 'nnnnnnnn', 'nnnnnnnn', 'K' * 8]
pad = ['.' * 8] * 6
draw(pad + CABLE + ['.' * 8] * 7, (8, 20)).save(ROOT / 'img/cable.png')
END = [
    '....................', '................OO..', '.............OOOKK..', '...........OOKKK....', '..........OOK....GG.', '.........OOK..GGGKK.',
    'KKKKKKKKKOKGGGKK....', 'ccccccccKOGGK.......', 'bbbbbbbKOGGKK.......', 'bbbbbbbbKnnnnnnnnKK.', 'nnnnnnnKKKKKKKKKKK..', 'nnnnnnnnKww.........',
    'KKKKKKKKKKwwwK......', '...........KwwwK....', '.............KKwww..', '...............KKKK.', '....................', '....................', '....................', '....................']
draw(END, (20, 20)).save(ROOT / 'img/cable-end.png')
TAPE = ['..KKKKKKKKKKKKKKKKKKKK..', '.KTTTTTTTTTTTTTTTTTTTTK.'] + ['KTTtTTtTWWWWWWWWTtTTtTTK', 'KTTTTTTTWWWWWWWWTTTTTTTK'] * 4 + ['.KttttttttttttttttttttK.', '..KKKKKKKKKKKKKKKKKKKK..']
draw(['.' * 24] * 3 + TAPE + ['.' * 24] * 5, (24, 20)).save(ROOT / 'img/cable-tape.png')

# ---------- 碎片整理里叼走方块的兔子：HopMail 的送信兔去掉嘴里的信（方块由程序画上去） ----------
hop = Image.open(ROOT / 'img/hopmail-bunny.png').convert('RGBA')
for frame, top in ((0, 10), (28, 6)):
    for y in range(top, 18):
        for x in range(19, 28):
            hop.putpixel((frame + x, y), (0, 0, 0, 0))
hop.save(ROOT / 'img/hop-bunny.png')
