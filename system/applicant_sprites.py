# 면접 지원자 그림(부장이 준 세 장, 2026-12-06)을 사람별 80×112 칸으로 잘라 상황판용 그림을 만든다.
# 작성: 시스템 구축 담당
# 원본: dashboard/sprites/src/applicants-{1,2,3}.webp (한 장에 여덟 명, 네 줄: 앞, 뒤, 왼쪽, 오른쪽, 흰 바탕)
# 결과: dashboard/sprites/applicants-{front,back,left,right}.png (가로로 스물네 칸, 1번 그림 왼쪽부터 지원자 번호 1~24)
# 실행: python3 system/applicant_sprites.py
import os, numpy as np
from PIL import Image
from scipy import ndimage as nd
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dashboard', 'sprites')
SRC = os.path.join(ROOT, 'src')
DIRS = ['front', 'back', 'left', 'right']  # 원본의 줄 순서
FW, FH, FOOT, TALL = 80, 112, 108, 104     # 직원 그림과 같은 칸, 발 위치, 키

def people(path):
    im = np.array(Image.open(path).convert('RGBA'))
    rgb = im[:, :, :3].astype(int); mn = rgb.min(2)
    # 바탕: 가장자리에서 이어진 밝은 칸. 테두리 안에 갇힌 아주 흰 칸(팔과 몸 사이 틈)도 바탕으로 본다
    light = mn >= 232
    lab, n = nd.label(light)
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bg = np.isin(lab, list(edge))
    sizes = nd.sum(light, lab, range(1, n + 1))
    pure = nd.mean(mn >= 248, lab, range(1, n + 1))
    for k in range(1, n + 1):
        if k not in edge and sizes[k - 1] >= 25 and pure[k - 1] > .9: bg |= lab == k
    # 바탕 가장자리의 옅은 테 한 줄을 깎는다
    bg = nd.binary_dilation(bg) & (mn >= 200) | bg
    im[:, :, 3] = np.where(bg, 0, 255)
    fg = ~bg; lab, n = nd.label(fg, structure=np.ones((3, 3)))
    objs = nd.find_objects(lab); sizes = nd.sum(fg, lab, range(1, n + 1))
    big = [k + 1 for k in range(n) if sizes[k] > 4000]
    # 작은 조각(귀걸이, 머리카락 끝)은 가장 가까운 사람에게 붙인다
    cent = {k: ((objs[k - 1][0].start + objs[k - 1][0].stop) / 2, (objs[k - 1][1].start + objs[k - 1][1].stop) / 2) for k in big}
    owner = np.zeros(n + 1, int)
    for k in range(1, n + 1):
        if k in cent: owner[k] = k; continue
        if sizes[k - 1] < 6: continue
        sl = objs[k - 1]; c = ((sl[0].start + sl[0].stop) / 2, (sl[1].start + sl[1].stop) / 2)
        best = min(big, key=lambda b: (lambda s: max(s[0].start - c[0], c[0] - s[0].stop, 0) ** 2 + max(s[1].start - c[1], c[1] - s[1].stop, 0) ** 2)(objs[b - 1]))
        owner[k] = best
    own = owner[lab]
    rows = sorted(big, key=lambda b: cent[b][0])
    assert len(rows) == 32, len(rows)
    out = {}
    for r, d in enumerate(DIRS):
        line = sorted(rows[r * 8:(r + 1) * 8], key=lambda b: cent[b][1])
        out[d] = []
        for b in line:
            m = own == b; part = im.copy(); part[~m] = 0
            ys, xs = np.where(m); bot = ys.max(); top = ys.min()
            low = m[int(bot - (bot - top) * .35):bot + 1]; cx = np.where(low.any(0))[0]; cx = (cx.min() + cx.max()) / 2
            out[d].append((part, bot, cx, bot - top))
    return out

allp = {d: [] for d in DIRS}
for i in (1, 2, 3):
    for d, ps in people(f'{SRC}/applicants-{i}.webp').items(): allp[d] += ps
for d in DIRS:
    S = TALL / float(np.median([q[3] for q in allp[d]]))
    sheet = Image.new('RGBA', (FW * len(allp[d]), FH))
    for i, (part, bot, cx, _) in enumerate(allp[d]):
        crop = Image.fromarray(part).crop((int(cx - FW / 2 / S), int(bot - FOOT / S), int(cx + FW / 2 / S), int(bot + (FH - FOOT) / S)))
        arr = np.array(crop.resize((FW, FH), Image.LANCZOS)); arr[:, :, 3] = np.where(arr[:, :, 3] >= 110, 255, 0)
        sheet.paste(Image.fromarray(arr), (i * FW, 0))
    sheet.save(f'{ROOT}/applicants-{d}.png')
print('ok')
