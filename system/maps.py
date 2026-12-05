# 상황판 맵 그림 세 장을 바탕 그림과 앞쪽 조각으로 나눈다.
# 작성: 시스템 구축 담당(과장 한도윤)
# 원본: dashboard/maps/src/{office,meet,lounge}.webp (부장 제공, 사람 없는 그림)
# 결과: dashboard/maps/<맵>.webp(바탕, 1536×864), dashboard/maps/<맵>-fg.png(조각 모음), dashboard/maps/pieces.js(조각 위치)
# 조각은 사람보다 앞에 오는 집기(책상, 의자 등받이, 팔걸이, 탁자 등)다. 상황판은 조각을 z(장면 단위 앞뒤 기준선) 순서로 사람과 섞어 그린다.
# 아래 좌표는 모두 원본 그림(1672×941) 기준이다. 그림을 바꾸면 좌표를 다시 재고 이 파일을 실행한다.
# 실행: python3 system/maps.py
import os, sys, json, numpy as np
from collections import deque
from PIL import Image, ImageFilter
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dashboard', 'maps')
if len(sys.argv) > 1: ROOT = sys.argv[1]
TW, TH = 1536, 864  # 바탕 그림 크기(장면 768×432의 두 배)

def rect(m, x0, y0, x1, y1): m[y0:y1, x0:x1] = True; return m
def ellipse(m, cx, cy, rx, ry):
    yy, xx = np.ogrid[:m.shape[0], :m.shape[1]]; m |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1; return m
def morph(m, op, n):
    I = Image.fromarray((m * 255).astype(np.uint8))
    for _ in range(n): I = I.filter(ImageFilter.MaxFilter(3) if op == 'dil' else ImageFilter.MinFilter(3))
    return np.array(I) > 127
def fill_holes(m):
    H, W = m.shape; out = np.zeros_like(m); q = deque()
    for y in range(H):
        for x in range(W):
            if (y in (0, H - 1) or x in (0, W - 1)) and not m[y, x]: out[y, x] = 1; q.append((y, x))
    while q:
        y, x = q.popleft()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < H and 0 <= xx < W and not m[yy, xx] and not out[yy, xx]: out[yy, xx] = 1; q.append((yy, xx))
    return ~out
def keep(m, box, fn):
    # box 안에서 fn(색 배열)이 참인 곳만 남기고 잡티를 정리한다
    x0, y0, x1, y1 = box; sub = fn(A[y0:y1, x0:x1].astype(int))
    sub = fill_holes(morph(morph(sub, 'ero', 1), 'dil', 1)); m[y0:y1, x0:x1] |= sub; return m

def grids():
    H, W = A.shape[:2]; yy, xx = np.mgrid[:H, :W]; c = A.astype(int)
    return yy, xx, c[..., 0], c[..., 1], c[..., 2]
def E(yy, xx, cx, cy, rx, ry): return ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1
def close(m, n=1): return morph(morph(m, 'dil', n), 'ero', n)
def shape(m, box):
    # box 안의 윤곽(m)을 잇고 안쪽 빈 곳을 채워 집기 모양 하나로 만든다
    x0, y0, x1, y1 = box; out = np.zeros_like(m); out[y0:y1, x0:x1] = fill_holes(close(m[y0:y1, x0:x1])); return out

def office(new):
    yy, xx, R, G, B = grids(); lum = R * .3 + G * .59 + B * .11
    mon = [(317, 467, 385, 518), (441, 467, 506, 518), (851, 467, 918, 518), (966, 467, 1033, 518)]  # 뒤줄 모니터(테두리까지)
    for x0, x1, ms in ((234, 609, mon[:2]), (771, 1118, mon[2:])):  # 책상 섬: 책상 윗면부터 앞판까지와 뒤줄 모니터
        m = rect(new(), x0, 489, x1, 624)
        for b in ms: rect(m, *b)
        yield m, 600
    # 앞줄 의자: 검은 의자와 테두리(초록 깔개와 책상 나무 제외)로 윤곽을 잡고 안쪽을 채운다
    dark = (lum < 95) & ~((G - B > 12) & (G >= R - 4)) & ~((R - B > 30) & (R > G))
    for box in ((296, 620, 376, 704), (478, 620, 560, 704), (830, 620, 914, 704), (1000, 620, 1086, 704)):
        yield shape(dark, box), 706
    m = rect(new(), 1250, 443, 1539, 586); rect(m, 1402, 422, 1490, 478); yield m, 560  # 과장 책상과 모니터
    lumf = lambda c: (c[..., 0] * .3 + c[..., 1] * .59 + c[..., 2] * .11)
    yield keep(new(), (1196, 326, 1264, 530), lambda c: (lumf(c) > 200) | (lumf(c) < 75)), 524  # 바닥 스탠드

def meet(new):
    yy, xx, R, G, B = grids(); lum = R * .3 + G * .59 + B * .11; W = A.shape[1]
    rugish = (np.abs(R - 88) < 34) & (np.abs(G - 98) < 34) & (np.abs(B - 118) < 34) & (B > R + 8)
    m = E(yy, xx, 838.5, 599, 333, 82)
    side = E(yy, xx, 838.5, 625, 322, 80) & (xx >= 560) & (xx < 1116) & (yy >= 640) & (yy < 718) & ~rugish
    m |= morph(morph(side, 'ero', 1), 'dil', 1)
    # 탁자 윗테두리는 타원보다 양옆이 불룩하다. 세로줄마다 실제 테두리(나무색이 시작하는 줄의 2px 위)를 찾아 그 아래를 덮는다
    wood = (R - B > 35) & (R > 110); rim = np.full(W, 10 ** 4)
    for x in range(560, 1118):
        for y in range(500, 562):
            if wood[y:y + 10, x].sum() >= 8: rim[x] = y - 2; break
    rim[560:1118] = [int(np.median(rim[max(560, x - 2):x + 3])) for x in range(560, 1118)]
    m |= (yy >= rim[None, :]) & (yy <= 560)
    yield m, 716  # 타원 탁자
    # 양 끝 의자의 앞쪽(팔걸이, 방석 앞면). 오른쪽 끝은 왼쪽 끝을 x=838.5에서 뒤집은 모양
    chaircol = (lum < 80) | (R - B > 30); rug = (lum > 95) & (B > R)
    for mirror in (False, True):
        X = 1677 - xx if mirror else xx
        yield (yy >= 636) & (yy <= 706) & (X >= 438) & (X <= 532) & (chaircol | (lum < 95)) & ~rug, 735
    # 앞줄 의자: 남색 가죽과 테두리(탁자 나무 제외)로 윤곽을 잡고 안쪽을 채운다. 팔걸이 금색 장식과 등받이 위 회색 손잡이를 더한다
    leather = (lum < 92) & (B >= R - 4) & ~((R - B > 12) & (R > G))
    gold = (R - B > 40) & (lum > 90) & (yy >= 700)
    grey = (np.abs(R - G) < 18) & (B >= R - 5) & (B - R < 40) & (lum > 90) & (yy < 700)
    for x0, x1 in ((585, 705), (776, 897), (972, 1093)):
        yield shape(leather | gold | grey, (x0, 672, x1, 806)), 805

def lounge(new):
    yy, xx, R, G, B = grids()
    rug = (R - G > 35) & (np.abs(B - G) < 28)
    # 바 의자 세 개: 방석 옆면과 테두리, 앞다리, 발 받침 앞쪽(엉덩이는 가리지 않는다)
    for cx in (176, 279, 381):
        m = E(yy, xx, cx, 543, 33.5, 9.5) & ~E(yy, xx, cx, 528, 31, 10) & (yy >= 528)
        for lx in (cx - 27, cx + 17): m |= (xx >= lx) & (xx <= lx + 10) & (yy >= 549) & (yy <= 628)
        m |= E(yy, xx, cx + 4, 592, 28, 11) & ~E(yy, xx, cx + 4, 590, 23, 7) & (yy >= 592)
        yield m, 550
    # 소파 앞 탁자와 꽃병
    sofa = (G >= R - 3) & (np.abs(G - B) < 16) & (R < 200)
    sofawood = (R - B > 70) & (yy >= 585) & (yy <= 612) & ((xx < 838) | (xx > 920))
    yield ((xx >= 757) & (xx <= 1025) & (yy >= 608) & (yy <= 725) & ~rug) | \
          ((xx >= 836) & (xx <= 922) & (yy >= 552) & (yy < 612) & ~sofa & ~rug & ~sofawood & ~((R - B > 70) & (G < 150))), 610
    # 1인 의자 두 개: 앞쪽 팔걸이(나무와 테두리), 방석 앞면, 다리. 오른쪽 의자는 왼쪽 의자를 x=891에서 뒤집은 모양
    for mirror in (False, True):
        X = 1782 - xx if mirror else xx
        right = 681 + (yy - 636) * 10 / 84; left = 584 - (yy - 636) * 16 / 84
        quad = (yy >= 636) & (yy <= 724) & (X <= right) & (X >= left)
        wood = (R - B > 60) & (R > G); line = (R + G + B < 260) & ((yy <= 700) | (R + G + B < 150))
        face = (yy >= 656) & (yy <= 700) & ~rug
        yield quad & (wood | line | face) & ~rug, 670

out = {}
for name, fn in (('office', office), ('meet', meet), ('lounge', lounge)):
    im = Image.open(f'{ROOT}/src/{name}.webp').convert('RGB'); A = np.array(im); SH, SW = A.shape[:2]; k = TW / SW
    big = im.resize((TW, TH), Image.LANCZOS); big.save(f'{ROOT}/{name}.webp', quality=92, method=6)
    parts, meta, x = [], [], 0
    for m, z in fn(lambda: np.zeros((SH, SW), bool)):
        ys, xs = np.where(m); x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        bx0, by0, bx1, by1 = round(x0 * k), round(y0 * k), round(x1 * k), round(y1 * k)
        crop = np.array(big.crop((bx0, by0, bx1, by1)).convert('RGBA'))
        am = np.array(Image.fromarray(np.where(m[y0:y1, x0:x1], 255, 0).astype(np.uint8)).resize((bx1 - bx0, by1 - by0), Image.BILINEAR))
        crop[..., 3] = np.where(am > 127, 255, 0)
        parts.append(crop); meta.append({'sx': x, 'w': bx1 - bx0, 'h': by1 - by0, 'x': bx0, 'y': by0, 'z': round(z * k / 2, 1)}); x += bx1 - bx0 + 2
    if parts:
        atlas = np.zeros((max(p.shape[0] for p in parts), x, 4), np.uint8)
        for p, mt in zip(parts, meta): atlas[:mt['h'], mt['sx']:mt['sx'] + mt['w']] = p
        Image.fromarray(atlas).save(f'{ROOT}/{name}-fg.png', optimize=True)
    elif os.path.exists(f'{ROOT}/{name}-fg.png'): os.remove(f'{ROOT}/{name}-fg.png')
    out[name] = meta
with open(f'{ROOT}/pieces.js', 'w') as f:
    f.write('// system/maps.py가 만든 파일. 손으로 고치지 않는다.\n// 맵별 앞쪽 조각: 조각 그림 안 가로 위치 sx, 크기 w×h, 바탕 그림 안 위치 x, y(1536×864 기준), 앞뒤 기준선 z(장면 단위)\n')
    f.write('window.MAP_PIECES = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('ok', {k: len(v) for k, v in out.items()})
