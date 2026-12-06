# 회사 마크(system/brand/workflow-logo.webp, 부장 제공 2026-12-06)에서 W 문양만 떼어 상황판 머리 표지(dashboard/brand/mark.png)를 만든다
from PIL import Image
import os
ROOT = os.path.dirname(os.path.abspath(__file__))
im = Image.open(f'{ROOT}/brand/workflow-logo.webp').convert('RGBA')
mark = im.crop((55, 200, 617, 461))          # 글자 'WORKFLOW' 앞의 W 문양
h = 96; mark = mark.resize((round(mark.width * h / mark.height), h), Image.LANCZOS)
mark.save(f'{ROOT}/../dashboard/brand/mark.png', optimize=True)
print(mark.size)
