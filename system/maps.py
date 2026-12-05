# 상황판 맵 그림 세 장을 바탕 그림과 앞쪽 조각으로 나눈다.
# 작성: 시스템 구축 담당(과장 한도윤)
# 원본: dashboard/maps/src/{office,meet,lounge}.webp (부장 제공, 사람 없는 그림)
# 결과: dashboard/maps/<맵>.webp(바탕, 1536×864), dashboard/maps/<맵>-fg.png(조각 모음), dashboard/maps/pieces.js(조각 위치)
# 조각은 사람보다 앞에 오는 집기(책상, 의자 등받이, 탁자 등)다. 상황판은 조각을 z(장면 단위 앞뒤 기준선) 순서로 사람과 섞어 그린다.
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

def office(new):
    mon = [(315, 469, 384, 516), (439, 469, 499, 516), (851, 470, 904, 516), (965, 470, 1016, 516)]  # 뒤줄 모니터
    for x0, x1, ms in ((234, 609, mon[:2]), (771, 1118, mon[2:])):  # 책상 섬: 책상 윗면부터 앞판까지와 뒤줄 모니터
        m = rect(new(), x0, 489, x1, 624)
        for b in ms: rect(m, *b)
        yield m, 600
    rug = lambda c: ~((c[..., 1] - c[..., 2] > 12) & (c[..., 1] >= c[..., 0] - 4) & (c[..., 1] > 70))
    for box in ((296, 618, 376, 704), (478, 618, 560, 704), (830, 618, 914, 704), (1000, 618, 1086, 704)):  # 앞줄 의자
        yield keep(new(), box, rug), 706
    m = rect(new(), 1250, 443, 1539, 586); rect(m, 1402, 422, 1490, 478); yield m, 560  # 팀장 책상과 모니터
    lum = lambda c: (c[..., 0] * .3 + c[..., 1] * .59 + c[..., 2] * .11)
    yield keep(new(), (1196, 326, 1264, 530), lambda c: (lum(c) > 200) | (lum(c) < 75)), 524  # 바닥 스탠드

def meet(new):
    rugish = lambda c: (np.abs(c[..., 0] - 88) < 34) & (np.abs(c[..., 1] - 98) < 34) & (np.abs(c[..., 2] - 118) < 34) & (c[..., 2] > c[..., 0] + 8)
    m = ellipse(new(), 838.5, 599, 333, 82)
    side = rect(ellipse(new(), 838.5, 625, 322, 80), 560, 640, 1116, 718)
    side &= ~rugish(A.astype(int)); m |= morph(morph(side, 'ero', 1), 'dil', 1)
    yield m, 716  # 타원 탁자
    chair = lambda c: (c[..., 0] * .3 + c[..., 1] * .59 + c[..., 2] * .11 < 80) | (c[..., 0] - c[..., 2] > 30)
    for x0, x1 in ((585, 705), (776, 897), (972, 1093)):  # 앞줄 의자
        yield keep(new(), (x0, 672, x1, 806), chair), 805

def lounge(new):
    return iter(())  # 휴게 공간은 앉는 자리를 그림 선에 맞춰 잘라 그리므로 조각이 필요 없다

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
