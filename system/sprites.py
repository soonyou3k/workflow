# 직원 캐릭터 그림 네 장(뒤, 앞, 왼쪽, 오른쪽)을 직원별 80×112 칸으로 잘라 상황판용 그림을 만든다.
# 작성: 시스템 구축 담당(과장 한도윤)
# 원본: dashboard/sprites/src/{back,front,left,right}.webp (한 장에 여덟 명, 아래 IDS 순서)
# 결과: dashboard/sprites/{back,front,left,right}.png (가로로 여덟 칸)
# 실행: python3 system/sprites.py
import os, numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dashboard', 'sprites')
SRC = os.path.join(ROOT, 'src'); OUT = ROOT
IDS = ['han-doyun','seo-jimin','jeong-taeo','park-junho','lee-haeun','choi-yuna','kim-seoyeon','yoon-jaemin']
FILES = {d: d + '.webp' for d in ('back', 'front', 'left', 'right')}
FW, FH, FOOT, TALL = 80, 112, 108, 104  # 칸 크기, 발 위치, 캐릭터 키(그림마다 크기가 달라 장마다 맞춘다)
def seam(im, c, half=80):
    # 위에서 아래로 불투명한 칸을 가장 적게 지나는 세로 경로(겹친 곳에서는 짙은 테두리를 따라간다)
    x0 = c - half; part = im[:, x0:x0 + 2 * half].astype(float)
    lum = part[:, :, :3] @ [.3, .59, .11]
    win = np.where(part[:, :, 3] > 100, np.where(lum < 75, .15, 1.0), 0.0)
    win += np.abs(np.arange(2 * half) - half)[None, :] * 0.002
    H, Wd = win.shape; cost = win.copy(); back = np.zeros((H, Wd), int)
    for y in range(1, H):
        prev = cost[y - 1]; l = np.r_[np.inf, prev[:-1]]; r = np.r_[prev[1:], np.inf]
        st = np.vstack([l, prev, r]); k = st.argmin(0); cost[y] += st.min(0); back[y] = k - 1
    path = np.zeros(H, int); path[-1] = int(cost[-1].argmin())
    for y in range(H - 1, 0, -1): path[y - 1] = path[y] + back[y, path[y]]
    return path + x0
sheet = {}
for d, f in FILES.items():
    im = np.array(Image.open(f'{SRC}/{f}').convert('RGBA'))
    im[im[:, :, 3] < 40] = 0  # 바탕의 옅은 얼룩
    a = im[:, :, 3]; H, Wd = a.shape
    cuts = [np.zeros(H, int)] + [seam(im, k * 250) for k in range(1, 8)] + [np.full(H, Wd, int)]
    frames = []; parts = []
    for i in range(8):
        xs = np.arange(Wd)[None, :]
        m = (xs >= cuts[i][:, None]) & (xs < cuts[i + 1][:, None])
        part = im.copy(); part[~m] = 0
        op = part[:, :, 3] > 128; ys, xs2 = np.where(op)
        bot = ys.max(); low = op[int(bot - (bot - ys.min()) * .35):bot + 1]
        cx = np.where(low.any(0))[0]; cx = (cx.min() + cx.max()) / 2
        parts.append((part, bot, cx, bot - ys.min()))
    S = TALL / float(np.median([q[3] for q in parts]))
    for part, bot, cx, _ in parts:
        crop = Image.fromarray(part).crop((int(cx - FW / 2 / S), int(bot - FOOT / S), int(cx + FW / 2 / S), int(bot + (FH - FOOT) / S)))
        sm = crop.resize((FW, FH), Image.LANCZOS)
        arr = np.array(sm); al = arr[:, :, 3]
        arr[:, :, 3] = np.where(al >= 110, 255, 0)
        # 옆 사람 그림 조각 지우기: 가장 큰 덩어리와 이어지지 않은 작은 조각
        op = arr[:, :, 3] > 0; lab = np.zeros(op.shape, int); n = 0; sizes = {}
        for y0, x0 in zip(*np.where(op)):
            if lab[y0, x0]: continue
            n += 1; st = [(y0, x0)]; lab[y0, x0] = n; c = 0
            while st:
                y, x = st.pop(); c += 1
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < FH and 0 <= xx < FW and op[yy, xx] and not lab[yy, xx]: lab[yy, xx] = n; st.append((yy, xx))
            sizes[n] = c
        big = max(sizes, key=sizes.get)
        for k, c in sizes.items():
            if k != big and c < 60: arr[lab == k] = 0
        frames.append(Image.fromarray(arr))
    out = Image.new('RGBA', (FW * 8, FH))
    for i, fr in enumerate(frames): out.paste(fr, (i * FW, 0))
    out.save(f'{OUT}/{d}.png')
print('ok')
