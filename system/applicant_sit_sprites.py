# 면접 지원자의 앉은 그림(부장이 준 세 장, 2026-12-06)을 상황판용으로 잘라 맞춘다.
# 작성: 시스템구축팀 과장
# 원본: dashboard/sprites/src/applicants-sit-{1,2,3}.webp (한 장에 여덟 명, 세 줄: 왼쪽을 봄, 앞, 오른쪽을 봄. 지원자 번호는 서 있는 그림과 같은 순서)
# 결과: dashboard/sprites/applicants-sit-front.png (가로로 스물네 칸, 장면 단위의 두 배 크기)
#       dashboard/sprites/applicants-sit.js (칸 크기, 기준점, 지원자별 머리 위치. 형식은 sit.js와 같다)
# 지원자가 앉는 자리는 비서실 의자(앞모습)와 부장실 손님 의자(뒷모습)뿐이라 앞모습만 만든다. 옆모습 원본은 나중을 위해 보관한다.
# 뒷모습 앉은 그림은 없다. 부장실 손님 의자는 등받이가 몸을 가리므로 서 있는 뒷모습의 윗몸을 그린다.
# 기준점은 직원 앉은 그림과 같다(system/sit_sprites.py): 앞모습은 두 발 아래 가운데.
# 크기: 원본 세 장의 그림 크기가 서로 달라, 장마다 앞모습 앉은 키의 가운데값을 직원 앞모습 앉은 키의 가운데값에 맞춘다.
# 실행: python3 system/applicant_sit_sprites.py (scipy 필요)
import os, json, numpy as np
from PIL import Image
from scipy import ndimage as nd
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dashboard', 'sprites')
ROWS = ['left', 'front', 'right']  # 원본의 줄 순서
N = 24

def people(path):
    A = np.array(Image.open(path).convert('RGBA')); A[..., 3] = np.where(A[..., 3] > 100, A[..., 3], 0)
    op = A[..., 3] > 0; lab, n = nd.label(op, structure=np.ones((3, 3)))
    objs = nd.find_objects(lab); sizes = nd.sum(op, lab, range(1, n + 1))
    big = [k + 1 for k in range(n) if sizes[k] > 3000]
    box = lambda k: objs[k - 1]
    cent = {k: ((box(k)[0].start + box(k)[0].stop) / 2, (box(k)[1].start + box(k)[1].stop) / 2) for k in big}
    owner = np.zeros(n + 1, int)
    for k in range(1, n + 1):
        if k in cent: owner[k] = k; continue
        if sizes[k - 1] < 6: continue
        c = ((box(k)[0].start + box(k)[0].stop) / 2, (box(k)[1].start + box(k)[1].stop) / 2)
        owner[k] = min(big, key=lambda b: max(box(b)[0].start - c[0], c[0] - box(b)[0].stop, 0) ** 2 + max(box(b)[1].start - c[1], c[1] - box(b)[1].stop, 0) ** 2)
    own = owner[lab]; rows = sorted(big, key=lambda b: cent[b][0]); assert len(rows) == 24, len(rows)
    out = {}
    for r, pose in enumerate(ROWS):
        out[pose] = []
        for b in sorted(rows[r * 8:(r + 1) * 8], key=lambda b: cent[b][1]):
            m = own == b; a = A.copy(); a[~m] = 0; ys, xs = np.where(m)
            out[pose].append(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    return out

def seat_row(m):
    """옆모습: 아래에서 올라가며 폭이 종아리 폭의 1.6배를 넘는 첫 줄 = 허벅지 아랫면"""
    h = m.shape[0]; wid = [(np.ptp(np.where(r)[0]) if r.any() else 0) for r in m]
    base = np.median(wid[h - 60:h - 15])
    for y in range(h - 15, 0, -1):
        if wid[y] > base * 1.6: return y
    return h // 2

# 직원 앞모습 앉은 키(sit-front.png 칸마다 불투명한 높이)의 가운데값
staff = np.array(Image.open(f'{ROOT}/sit-front.png'))[..., 3] > 60; cw0 = staff.shape[1] // 8
staff_h = np.median([np.ptp(np.where(staff[:, i * cw0:(i + 1) * cw0].any(1))[0]) for i in range(8)])
src = {p: [] for p in ROWS}; scale = []
for i in (1, 2, 3):
    got = people(f'{ROOT}/src/applicants-sit-{i}.webp')
    for p, arr in got.items(): src[p] += arr
    scale += [staff_h / float(np.median([a.shape[0] for a in got['front']]))] * 8
meta = {'ids': [f'applicant-{i + 1}' for i in range(N)]}
for pose in ('front',):
    items = []
    for a, SC in zip(src[pose], scale):
        m = a[..., 3] > 0; h, w = m.shape
        if pose == 'front': ax, ay = w / 2, h
        else:
            sr = seat_row(m); band = m[max(sr - 25, 0):sr + 1].any(0); xs = np.where(band)[0]
            ax, ay = (xs.max() if pose == 'right' else xs.min()), sr
        t = np.array(Image.fromarray(a).resize((round(w * SC), round(h * SC)), Image.LANCZOS))
        items.append((t, round(ax * SC), round(ay * SC)))
    L = max(ax for _, ax, _ in items); Rr = max(t.shape[1] - ax for t, ax, _ in items)
    T = max(ay for _, _, ay in items); B = max(t.shape[0] - ay for t, _, ay in items)
    cw, ch = L + Rr, T + B
    sheet = Image.new('RGBA', (cw * N, ch)); tops, hxs = [], []
    for i, (t, ax, ay) in enumerate(items):
        sheet.alpha_composite(Image.fromarray(t), (i * cw + L - ax, T - ay))
        mm = t[..., 3] > 60; ys = np.where(mm.any(1))[0]; top = ys.min()
        head = np.where(mm[top:top + max(8, (ys.max() - top) // 4)].any(0))[0]
        tops.append(int(top) - ay); hxs.append(round(float(head.min() + head.max()) / 2) - ax)
    sheet.save(f'{ROOT}/applicants-sit-{pose}.png', optimize=True)
    meta[pose] = {'cw': cw, 'ch': ch, 'ax': L, 'ay': T, 'top': tops, 'hx': hxs}
    print(pose, cw, ch)
with open(f'{ROOT}/applicants-sit.js', 'w') as f:
    f.write('// system/applicant_sit_sprites.py가 만든다. 면접 지원자 앉은 그림의 칸 크기, 기준점, 머리 위치(sit.js와 같은 형식, 뒷모습 없음)\n')
    f.write('window.APPSIT = ' + json.dumps(meta, separators=(',', ':')) + ';\n')
