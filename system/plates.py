# 상황판 이름표 그림을 직원별 한 장씩 자른다.
# 작성: 시스템 구축 담당(과장 한도윤)
# 원본: dashboard/plates/src/plates.webp (부장 제공, 이름표 8개를 4개씩 2줄로 그린 그림)
# 결과: dashboard/plates/p0.png ~ p7.png (높이 32px. 화면에서는 13px 높이로 줄여 쓴다)
# 번호는 원본의 왼쪽 위부터 오른쪽으로, 윗줄 다음 아랫줄 순서다. 직원별 배정은 dashboard/index.html의 PLATE에 있다.
# 실행: python3 system/plates.py
import os, numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dashboard', 'plates')
H = 32

def runs(v):
    out, s, p = [], v[0], v[0]
    for x in v[1:]:
        if x != p + 1: out.append((s, p)); s = x
        p = x
    return out + [(s, p)]

im = Image.open(f'{ROOT}/src/plates.webp').convert('RGBA'); A = np.array(im)
ink = (A[..., 3] >= 20) & (A[..., :3].min(-1) <= 235)  # 투명하거나 흰 바탕이 아닌 곳
rows = [r for r in runs(np.where(ink.sum(1) > 50)[0]) if r[1] - r[0] > 40]
cols = [c for c in runs(np.where(ink.sum(0) > 20)[0]) if c[1] - c[0] > 100]
assert len(rows) == 2 and len(cols) == 4, (rows, cols)
k = 0
for y0, y1 in rows:
    for x0, x1 in cols:
        a = np.array(im.crop((x0 - 2, y0 - 2, x1 + 3, y1 + 3)))
        a[..., 3] = np.where(a[..., :3].min(-1) > 240, 0, a[..., 3])  # 흰 바탕은 투명하게
        p = Image.fromarray(a); w = round(p.width * H / p.height)
        p.resize((w, H), Image.LANCZOS).save(f'{ROOT}/p{k}.png'); k += 1
print('이름표', k, '장')
