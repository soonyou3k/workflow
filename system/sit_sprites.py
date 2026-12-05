# 직원의 앉은 그림 네 장(앞, 뒤, 왼쪽을 봄, 오른쪽을 봄)을 상황판용으로 잘라 맞춘다.
# 작성: 시스템 구축 담당(과장 한도윤)
# 원본: dashboard/sprites/src/sit-{front,back,left,right}.webp (부장 제공, 한 장에 여덟 명, 아래 IDS 순서)
# 결과: dashboard/sprites/sit-{front,back,left,right}.png (가로로 여덟 칸, 장면 단위의 두 배 크기)
#       dashboard/sprites/sit.js (칸 크기, 기준점, 직원별 머리 위치)
# 기준점(칸 안의 한 점)을 자리의 기준점에 맞춰 그린다.
#   앞모습: 두 발 아래 가운데. 자리에는 발끝이 놓일 높이를 적는다
#   뒷모습: 엉덩이 아랫선(두 다리가 갈라지는 줄) 가운데. 다리는 의자 등받이 뒤로 숨으므로 지운다
#   옆모습: 무릎 앞끝과 허벅지 아랫면. 자리에는 방석 앞끝과 방석 윗면을 적는다
# 실행: python3 system/sit_sprites.py
import os, json, numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dashboard', 'sprites')
IDS = ['han-doyun','seo-jimin','jeong-taeo','park-junho','lee-haeun','choi-yuna','kim-seoyeon','yoon-jaemin']
SEATED = 110  # 앉은 키(장면 단위의 두 배). 뒷모습 여덟 명의 가운데값을 이 키에 맞추고, 네 장 모두 같은 배율을 쓴다

def chars(pose):
    im = Image.open(f'{ROOT}/src/sit-{pose}.webp').convert('RGBA'); A = np.array(im); op = A[..., 3] > 100
    col = op.sum(0); runs = []; x = 0
    while x < len(col):
        if col[x] > 2:
            s = x
            while x < len(col) and col[x] > 2: x += 1
            if x - s > 20: runs.append([s, x])
        x += 1
    while len(runs) < 8:  # 붙어 있는 두 사람은 가장 빈 세로줄에서 나눈다
        s, e = max(runs, key=lambda r: r[1] - r[0]); i = runs.index([s, e])
        m = s + 150 + int(np.argmin(col[s + 150:e - 150])); runs[i:i + 1] = [[s, m], [m, e]]
    assert len(runs) == 8, (pose, len(runs))
    out = []
    for s, e in runs:
        a = A[:, s:e].copy(); a[..., 3] = np.where(a[..., 3] > 100, a[..., 3], 0)
        ys = np.where((a[..., 3] > 0).any(1))[0]; out.append(a[ys.min():ys.max() + 1])
    return out

def split_row(m):
    """두 다리 사이 빈틈이 위에서 끝나는 줄(가랑이). 발 사이 가운데에서 위로 올라가며 찾는다"""
    bot = m.shape[0] - 1; fx = np.where(m[bot - 8])[0]; c = int((fx.min() + fx.max()) / 2); y = bot - 8
    while y > 0 and not m[y, c - 1:c + 2].any(): y -= 1
    return y + 1

def seat_row(m):
    """옆모습: 아래에서 올라가며 폭이 종아리 폭의 1.6배를 넘는 첫 줄 = 허벅지 아랫면"""
    h = m.shape[0]; wid = [(np.ptp(np.where(r)[0]) if r.any() else 0) for r in m]
    base = np.median(wid[h - 60:h - 15])
    for y in range(h - 15, 0, -1):
        if wid[y] > base * 1.6: return y
    return h // 2

src = {p: chars(p) for p in ('front', 'back', 'left', 'right')}
SC = SEATED / float(np.median([a.shape[0] for a in src['back']]))
meta = {'ids': IDS}
for pose, arr in src.items():
    items = []
    for a in arr:
        m = a[..., 3] > 0; h, w = m.shape
        if pose == 'front': ax, ay = w / 2, h
        elif pose == 'back':
            sp = split_row(m); ax, ay = w / 2, sp
            fade = np.clip((sp - 1 - np.arange(h)) / 3, 0, 1)[:, None]  # 가랑이 줄 아래(다리)를 지운다
            a = a.copy(); a[..., 3] = (a[..., 3] * fade).astype(np.uint8)
        else:
            sr = seat_row(m); band = m[max(sr - 25, 0):sr + 1].any(0); xs = np.where(band)[0]
            ax, ay = (xs.max() if pose == 'right' else xs.min()), sr
        im = Image.fromarray(a); W2, H2 = round(w * SC), round(h * SC)
        t = np.array(im.resize((W2, H2), Image.LANCZOS))
        items.append((t, round(ax * SC), round(ay * SC)))
    L = max(ax for _, ax, _ in items); Rr = max(t.shape[1] - ax for t, ax, _ in items)
    T = max(ay for _, _, ay in items); B = max(t.shape[0] - ay for t, _, ay in items)
    cw, ch = L + Rr, T + B
    sheet = Image.new('RGBA', (cw * 8, ch)); tops, hxs = [], []
    for i, (t, ax, ay) in enumerate(items):
        sheet.alpha_composite(Image.fromarray(t), (i * cw + L - ax, T - ay))
        mm = t[..., 3] > 60; ys = np.where(mm.any(1))[0]; top = ys.min()
        head = np.where(mm[top:top + max(8, (ys.max() - top) // 4)].any(0))[0]
        tops.append(int(top) - ay); hxs.append(round(float(head.min() + head.max()) / 2) - ax)
    sheet.save(f'{ROOT}/sit-{pose}.png', optimize=True)
    meta[pose] = {'cw': cw, 'ch': ch, 'ax': L, 'ay': T, 'top': tops, 'hx': hxs}
    print(pose, cw, ch)
with open(f'{ROOT}/sit.js', 'w') as f:
    f.write('// system/sit_sprites.py가 만든다. 칸 크기, 기준점(칸 안), 직원별 머리 위끝과 머리 가운데(기준점에서 잰 값). 모두 장면 단위의 두 배\n')
    f.write('window.SIT = ' + json.dumps(meta, separators=(',', ':')) + ';\n')
