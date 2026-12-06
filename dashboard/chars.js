// 스토리기획팀 직원 캐릭터(2등신 도트). 작성: 시스템 구축 담당
// 한 명은 가로 40칸, 세로 56칸. 부위별 모양(마스크)을 만들고, 부위마다 바깥 테두리와 명암을 입혀 겹친다.
// Chars.sprite(id, opts) → 캔버스, Chars.draw(ctx, id, x, y, opts) → (x, y)를 발 가운데로 그린다.
(function () {
  const W = 40, H = 56;

  // ── 색 ──
  const hex2rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] };
  const rgb2hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  function rgb2hsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  function hsl2hex(h, s, l) {
    h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return rgb2hex(f(0) * 255, f(8) * 255, f(4) * 255);
  }
  // 바탕색 하나로 테두리, 그늘, 바탕, 밝은 면, 반사광을 만든다. 그늘은 색상을 조금 돌려 탁해지지 않게 한다.
  function ramp(base, o = {}) {
    const [h, s0, l] = rgb2hsl(hex2rgb(base));
    // 흰색에 가까운 색은 채도를 낮춰야 테두리와 그늘이 주황·분홍으로 뜨지 않는다
    const s = l > .88 ? s0 * 0.3 : s0;
    return {
      o: o.o || hsl2hex(h - 12, Math.min(1, s * 0.9 + 0.12), l * 0.42),
      s: hsl2hex(h - 8, Math.min(1, s * 1.05 + 0.04), l * 0.82),
      b: base,
      l: hsl2hex(h + 6, s * 0.95, l + (1 - l) * 0.28),
      h: hsl2hex(h + 10, s * 0.7, l + (1 - l) * 0.62),
    };
  }

  // ── 마스크 ──
  const M = () => new Uint8Array(W * H);
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const at = (m, x, y) => inb(x, y) && m[y * W + x] === 1;
  const put = (m, x, y, v = 1) => { x = Math.floor(x); y = Math.floor(y); if (inb(x, y)) m[y * W + x] = v };
  function ell(m, cx, cy, rx, ry, v = 1) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + .5 - cx) / rx, dy = (y + .5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) put(m, x, y, v);
      }
    return m;
  }
  function rect(m, x, y, w, h, v = 1) { x = Math.round(x); y = Math.round(y); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(m, i, j, v); return m }
  function poly(m, pts, v = 1) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = x + .5, py = y + .5; let c = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c;
      }
      if (c) put(m, x, y, v);
    }
    return m;
  }
  const and = (a, b) => a.map((v, i) => v && b[i] ? 1 : 0);
  const sub = (a, b) => a.map((v, i) => v && !b[i] ? 1 : 0);
  const or = (...ms) => ms[0].map((_, i) => ms.some(m => m[i]) ? 1 : 0);
  const mirrorX = m => { const o = M(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) put(o, W - 1 - x, y); return o };

  // ── 그리기 판 ──
  function Board() { return { px: new Array(W * H).fill(null) } }
  const set = (b, x, y, c) => { if (inb(x, y) && c) b.px[y * W + x] = c };
  const get = (b, x, y) => inb(x, y) ? b.px[y * W + x] : null;

  // 부위 하나를 칠한다. 바깥 테두리(1칸) → 바탕 → 오른쪽·아래 그늘 → 왼쪽·위 밝은 면.
  function paint(b, m, R, o = {}) {
    if (o.outline !== false) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (at(m, x, y)) continue;
        if (at(m, x - 1, y) || at(m, x + 1, y) || at(m, x, y - 1) || at(m, x, y + 1)) {
          if (o.outlineOnly && !o.outlineOnly(x, y)) continue;
          set(b, x, y, R.o);
        }
      }
    }
    const lx = o.light ?? -1; // 빛은 왼쪽 위에서
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!at(m, x, y)) continue;
      let c = R.b;
      const edgeR = !at(m, x - lx, y), edgeB = !at(m, x, y + 1), edgeB2 = !at(m, x, y + 2);
      const edgeL = !at(m, x + lx, y), edgeT = !at(m, x, y - 1);
      if (o.flat) c = R.b;
      else if (edgeR || edgeB || (!o.thin && (edgeB2 || !at(m, x - 2 * lx, y)) && o.soft !== false)) c = R.s;
      else if (edgeL || edgeT) c = R.l;
      set(b, x, y, c);
    }
  }
  // 모양 없이 픽셀을 바로 찍는 그림(눈, 입 등). rows의 글자를 key의 색으로.
  function stamp(b, x0, y0, rows, key, flip = false) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => {
      const c = key[ch]; if (!c) return;
      set(b, flip ? x0 + row.length - 1 - i : x0 + i, y0 + j, c);
    }));
  }

  // ── 직원별 외모와 코디 ──
  // skin: 피부, hair: 머리색, hairStyle: 머리 모양, eye: 눈 모양, iris: 눈동자 색, mouth: 입, brow: 눈썹,
  // top: 상의 종류, topColor, inner: 안에 입은 옷 색, neck: 목 장식, bottom: pants|skirt, bottomColor, shoes, socks, acc: 소품
  const LOOKS = {
    'han-doyun': { // 과장 · 팀장. 단정한 옆 가르마, 각진 안경, 조끼 정장과 넥타이
      skin: '#f1c7a5', hair: '#2e2420', hairStyle: 'sidepart', eye: 'calm', iris: '#6a4a36', mouth: 'smile', brow: 'straight', blush: 'light',
      top: 'vest', topColor: '#2f3b63', inner: '#f4f1ea', neck: 'tie', neckColor: '#9b2f3c',
      bottom: 'pants', bottomColor: '#272d45', shoes: '#3a2a22', acc: ['glassesSquare', 'watch'],
    },
    'seo-jimin': { // 대리. 굵은 웨이브 긴 머리, 진주 핀, 리본 블라우스와 베이지 트렌치
      skin: '#f6d6c0', hair: '#7a4330', hairStyle: 'wavy', eye: 'lash', iris: '#b0603a', mouth: 'smile', brow: 'soft',
      top: 'trench', topColor: '#d9b98a', inner: '#fbf3ea', neck: 'bow', neckColor: '#8c2f45',
      bottom: 'skirt', bottomColor: '#6b4a3a', shoes: '#5a2f2a', socks: '#e7c3ad', acc: ['pearlPin', 'earring'],
    },
    'jeong-taeo': { // 주임. 뻗친 흑발, 굵은 눈썹, 웃는 입, 초록 항공 점퍼와 티셔츠
      skin: '#deaa80', hair: '#1c1a22', hairStyle: 'spiky', eye: 'sharp', iris: '#4a3022', mouth: 'grin', blush: 'none', brow: 'thick',
      top: 'bomber', topColor: '#4f7a3a', inner: '#f2efe4', neck: 'none',
      bottom: 'pants', bottomColor: '#3a4048', shoes: '#e9e6dc', acc: ['bandaid'],
    },
    'park-junho': { // 사원. 부스스한 밝은 갈색 곱슬, 졸린 눈, 목에 건 헤드셋, 큰 주황 후드
      skin: '#f3cfae', hair: '#a4703f', hairStyle: 'fluffy', eye: 'sleepy', iris: '#6a4426', mouth: 'flat', blush: 'light', brow: 'soft',
      top: 'hoodie', topColor: '#e08a3a', inner: '#e08a3a', neck: 'none',
      bottom: 'pants', bottomColor: '#4a5a78', shoes: '#c94a3a', acc: ['headset'],
    },
    'lee-haeun': { // 사원. 높게 묶은 분홍 갈색 포니테일과 곱창 밴드, 반짝 눈, 라벤더 니트 카디건
      skin: '#fbdccb', hair: '#b86b6b', hairStyle: 'pony', eye: 'sparkle', iris: '#c8508a', mouth: 'open', brow: 'soft',
      top: 'cardigan', topColor: '#b79ad8', inner: '#fdf7f0', neck: 'collar',
      bottom: 'skirt', bottomColor: '#4b4470', shoes: '#3a2f4a', socks: '#fdf7f0', acc: ['scrunchie'],
    },
    'choi-yuna': { // 신입사원. 일자 앞머리 단발, 민트 베레모, 큰 동그란 눈, 세일러 칼라 블라우스
      skin: '#fde3d2', hair: '#2a2c48', hairStyle: 'bob', eye: 'round', iris: '#3f86d6', mouth: 'cat', brow: 'soft',
      top: 'sailor', topColor: '#f4f6fb', inner: '#3d6fa8', neck: 'sailorTie', neckColor: '#e0566a',
      bottom: 'skirt', bottomColor: '#3d6fa8', shoes: '#2a2c48', socks: '#f4f6fb', acc: ['beret'],
    },
    'kim-seoyeon': { // 인턴. 라일락 은발 양쪽 경단 머리, 별 핀, 분홍 눈, 파스텔 핑크 카디건과 주름치마
      skin: '#fff0e8', hair: '#c8bdd8', hairStyle: 'buns', eye: 'sparkle', iris: '#e7709c', mouth: 'smile', brow: 'soft',
      top: 'cropCardigan', topColor: '#f6b8c8', inner: '#ffffff', neck: 'ribbonSmall', neckColor: '#e85a86',
      bottom: 'skirt', bottomColor: '#f9d6e0', shoes: '#ffffff', socks: '#ffffff', acc: ['starPins'],
    },
    'yoon-jaemin': { // 인턴. 애쉬 블론드 버섯 머리, 동그란 안경, 눈웃음, 회색 니트 조끼와 사원증
      skin: '#f0c9a8', hair: '#cdbb98', hairStyle: 'mushroom', eye: 'happy', iris: '#5a4a3a', mouth: 'smile', blush: 'light', brow: 'soft',
      top: 'knitVest', topColor: '#8b9098', inner: '#cfe0f2', neck: 'collar',
      bottom: 'pants', bottomColor: '#6a5a48', shoes: '#4a3a2a', acc: ['glassesRound', 'badge'],
    },
  };
  // 명단에 새로 들어온 직원(채용)은 아이디로 골라 이 중 하나를 쓴다
  const SPARE = [
    { skin: '#f3cdb0', hair: '#4a3a5a', hairStyle: 'bob', eye: 'round', iris: '#4a3a5a', mouth: 'smile', brow: 'soft', top: 'cardigan', topColor: '#8ab8a8', inner: '#ffffff', neck: 'collar', bottom: 'pants', bottomColor: '#3a3a4a', shoes: '#2a2a2a', acc: [] },
    { skin: '#e8b892', hair: '#3a2a1a', hairStyle: 'sidepart', eye: 'calm', iris: '#3a2a1a', mouth: 'smile', brow: 'straight', top: 'hoodie', topColor: '#5a7ab8', inner: '#5a7ab8', neck: 'none', bottom: 'pants', bottomColor: '#2a3040', shoes: '#ffffff', acc: [] },
  ];
  function lookOf(id) {
    if (LOOKS[id]) return LOOKS[id];
    let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return SPARE[h % SPARE.length];
  }

  // ── 몸 ──
  const skinRamp = c => ramp(c, { o: hsl2hex(rgb2hsl(hex2rgb(c))[0] - 8, .32, .36) });
  function body(b, L, o) {
    const skin = skinRamp(L.skin), top = ramp(L.topColor), inner = ramp(L.inner), bot = ramp(L.bottomColor), shoe = ramp(L.shoes);
    const step = o.step || 0; // 0 서기, 1·2 걸음
    // 다리와 신발
    const legY = 44, footY = 51;
    const lL = step === 1 ? -1 : 0, rL = step === 2 ? -1 : 0;
    if (L.bottom === 'pants') {
      paint(b, rect(M(), 15, legY, 4, footY - legY + lL), bot);
      paint(b, rect(M(), 21, legY, 4, footY - legY + rL), bot);
    } else {
      const sock = ramp(L.socks || L.skin);
      paint(b, rect(M(), 16, legY, 3, footY - legY + lL), skin, { soft: false });
      paint(b, rect(M(), 21, legY, 3, footY - legY + rL), skin, { soft: false });
      if (L.socks) { paint(b, rect(M(), 16, 48, 3, footY - 48 + lL), sock, { soft: false }); paint(b, rect(M(), 21, 48, 3, footY - 48 + rL), sock, { soft: false }) }
    }
    paint(b, ell(M(), 16.5, footY + 1.5 + lL, 3, 1.8), shoe);
    paint(b, ell(M(), 23.5, footY + 1.5 + rL, 3, 1.8), shoe);
    // 치마
    if (L.bottom === 'skirt') {
      const sk = poly(M(), [[14, 40], [26, 40], [28.5, 47], [11.5, 47]]);
      paint(b, sk, bot);
      for (const x of [15, 18, 22, 25]) set(b, x, 45, bot.s), set(b, x, 46, bot.s); // 주름
      for (let x = 12; x <= 28; x++) if (get(b, x, 46) === bot.s || get(b, x, 46) === bot.b || get(b, x, 46) === bot.l) set(b, x, 46, bot.s);
    } else {
      paint(b, rect(M(), 15, 41, 10, 4), bot);
      set(b, 20, 43, bot.o); set(b, 20, 44, bot.o);
    }
    // 팔(뒤) → 몸통 → 팔(앞) 순서. 팔은 몸통 옆에 붙인다.
    const armSway = step ? (step === 1 ? 1 : -1) : 0;
    const sleeveColor = ['vest', 'knitVest'].includes(L.top) ? inner : top;
    const armL = poly(M(), [[13, 33], [15, 34], [13.5, 42 + armSway], [10.5, 42 + armSway], [11, 35]]);
    const armR = poly(M(), [[27, 33], [25, 34], [26.5, 42 - armSway], [29.5, 42 - armSway], [29, 35]]);
    // 몸통: 어깨는 둥글게, 허리는 조금 좁게
    const torsoPts = L.top === 'hoodie' || L.top === 'bomber' || L.top === 'trench'
      ? [[13.5, 33], [26.5, 33], [27, 43], [13, 43]]
      : [[14, 33], [26, 33], [25.5, 42], [14.5, 42]];
    const torso = poly(M(), torsoPts);
    rect(torso, 14, 32, 12, 1);
    paint(b, torso, top);
    // 상의 종류별 디테일
    const C = 20; // 가운데
    if (L.top === 'vest' || L.top === 'knitVest') {
      // 안에 입은 셔츠가 V자로 보인다
      const v = poly(M(), [[16.5, 32], [23.5, 32], [20, 38.5]]);
      paint(b, v, inner, { outline: false, soft: false });
      if (L.top === 'knitVest') { for (let x = 15; x <= 25; x++) set(b, x, 41, top.s); for (let y = 34; y <= 40; y += 2) { set(b, 16, y, top.l); set(b, 24, y, top.l) } }
      else { set(b, C, 39, top.h); set(b, C, 41, top.h); set(b, 16, 37, top.o); set(b, 24, 37, top.o) }
    }
    if (L.top === 'cardigan' || L.top === 'cropCardigan' || L.top === 'trench' || L.top === 'bomber' || L.top === 'sailor') {
      if (L.top !== 'sailor') {
        // 앞섶이 열려 안의 옷이 보인다
        const gap = L.top === 'bomber' ? poly(M(), [[18, 32], [22, 32], [21.5, 43], [18.5, 43]]) : poly(M(), [[18, 32], [22, 32], [20.5, 41], [19.5, 41]]);
        paint(b, gap, inner, { outline: false, soft: false });
        for (let y = 33; y <= 42; y++) { if (get(b, 17, y)) set(b, 17, y, top.s); if (get(b, 23, y) && L.top !== 'bomber') set(b, 23, y, top.l) }
      }
      if (L.top === 'cardigan' || L.top === 'cropCardigan') for (const y of [35, 38, 41]) set(b, 17, y, top.h);
      if (L.top === 'cropCardigan') { for (let x = 14; x <= 26; x++) if (get(b, x, 40)) set(b, x, 40, top.s); for (let x = 15; x <= 25; x += 2) set(b, x, 39, top.l) }
      if (L.top === 'trench') { for (const y of [36, 39]) { set(b, 16, y, top.o); set(b, 24, y, top.o) } for (let x = 14; x <= 26; x++) set(b, x, 39, top.s); set(b, 19, 39, '#6b4a2a'); set(b, 21, 39, '#6b4a2a') }
      if (L.top === 'bomber') { for (let x = 13; x <= 27; x++) if (get(b, x, 42)) set(b, x, 42, top.o); for (let y = 33; y <= 41; y++) set(b, 18, y, '#c9c9c9'); set(b, 15, 37, top.h); set(b, 25, 37, top.h) }
    }
    if (L.top === 'hoodie') {
      for (let x = 15; x <= 25; x++) if (get(b, x, 39)) set(b, x, 39, top.s); // 주머니
      for (let x = 16; x <= 24; x++) set(b, x, 40, top.s);
      set(b, 18, 34, '#fff3e6'); set(b, 18, 35, '#fff3e6'); set(b, 22, 34, '#fff3e6'); set(b, 22, 35, '#fff3e6'); set(b, 22, 36, '#fff3e6'); // 끈
      for (let x = 15; x <= 25; x++) if (get(b, x, 42)) set(b, x, 42, top.o);
    }
    // 팔
    paint(b, armL, ['vest', 'knitVest'].includes(L.top) ? inner : top);
    paint(b, armR, ['vest', 'knitVest'].includes(L.top) ? inner : top);
    if (L.top === 'hoodie' || L.top === 'bomber' || L.top === 'cardigan' || L.top === 'cropCardigan') { // 소매 끝
      for (let x = 10; x <= 15; x++) if (at(armL, x, 41 + armSway)) set(b, x, 41 + armSway, top.s);
      for (let x = 25; x <= 30; x++) if (at(armR, x, 41 - armSway)) set(b, x, 41 - armSway, top.s);
    }
    // 손
    paint(b, rect(M(), 11, 42 + armSway, 3, 2), skin, { soft: false, thin: true });
    paint(b, rect(M(), 26, 42 - armSway, 3, 2), skin, { soft: false, thin: true });
    // 목과 깃
    paint(b, rect(M(), 18, 30, 4, 3), skin, { outline: false, soft: false });
    set(b, 18, 31, skin.s); set(b, 19, 31, skin.s); set(b, 20, 31, skin.s); set(b, 21, 31, skin.s);
    const white = ramp(L.inner);
    if (L.neck === 'tie' || L.neck === 'bow' || L.neck === 'collar' || L.top === 'vest' || L.top === 'knitVest' || L.top === 'trench') {
      stamp(b, 16, 32, ['wwww..wwww'.replace(/\./g, '.'), '.www..www.', '..w....w..'], { w: white.l });
      stamp(b, 16, 32, ['o........o'], { o: white.s });
    }
    if (L.top === 'sailor') {
      // 세일러 칼라: 어깨를 덮는 넓은 깃과 흰 줄
      const col = poly(M(), [[14, 32], [26, 32], [26.5, 35.5], [20, 38.5], [13.5, 35.5]]);
      paint(b, col, inner, { soft: false });
      paint(b, poly(M(), [[17.5, 32], [22.5, 32], [20, 37]]), ramp(L.topColor), { outline: false, soft: false });
      for (let x = 14; x <= 26; x++) if (get(b, x, 34) === inner.b || get(b, x, 34) === inner.l) set(b, x, 34, '#ffffff');
    }
    if (L.top === 'hoodie') { // 후드가 목 뒤에
      paint(b, poly(M(), [[15, 31.5], [25, 31.5], [24, 34], [16, 34]]), ramp(L.topColor), { soft: false });
      paint(b, poly(M(), [[18, 32], [22, 32], [20, 34.5]]), skin, { outline: false, soft: false });
    }
    if (L.top === 'bomber') {
      paint(b, rect(M(), 17, 31.5, 6, 1), ramp('#3a3a3a'), { soft: false });
      paint(b, poly(M(), [[18, 32], [22, 32], [20, 34]]), inner, { outline: false, soft: false });
    }
    // 목 장식
    if (L.neck === 'tie') {
      const t = ramp(L.neckColor);
      stamp(b, 19, 32, ['.o.', 'obo', '.b.', '.b.', '.bs', 'obs', '.o.'], { o: t.o, b: t.b, s: t.s });
    }
    if (L.neck === 'bow' || L.neck === 'sailorTie' || L.neck === 'ribbonSmall') {
      const t = ramp(L.neckColor);
      const big = L.neck !== 'ribbonSmall';
      stamp(b, big ? 16 : 17, 32, big
        ? ['ooo..ooo', 'olbooblo', 'obbbbbbo', 'osbooso.', 'ooo.o.oo'.slice(0, 8), '...obo..', '...o.o..']
        : ['oo..oo', 'oboobo', 'osbbso', 'oo..oo'], { o: t.o, b: t.b, s: t.s, l: t.l });
    }
    // 바지 끝과 신발 반사광
    set(b, 15, footY + lL, shoe.h); set(b, 22, footY + rL, shoe.h);
  }

  // ── 머리 ──
  // 앞머리 끝선: 가로 칸마다 앞머리가 내려오는 깊이(y). 큰 값일수록 길다.
  // 다발: [가운데 x, 끝 y, 기울기]. 다발마다 끝이 뾰족한 V자로 내려온다.
  const clumps = (list, base = 9) => x => Math.max(base, ...list.map(([c, tip, k = 1]) => tip - Math.round(Math.abs(x + .5 - c) * k)));
  const BANGS = {
    sidepart: clumps([[9, 16, 1], [13, 15, 1.2], [17.5, 14, 1], [22, 15, 1], [26.5, 16.5, 1], [30.5, 18, 1]]),
    wavy: clumps([[10, 17, 1], [14, 16, 1], [18.5, 14, 1.2], [23, 16, 1], [27.5, 18.5, 1], [31, 21, 1]]),
    spiky: clumps([[8.5, 18, 1.5], [12, 16, 1.6], [15.5, 18, 1.6], [18.5, 15, 1.6], [21.5, 17, 1.6], [24.5, 15, 1.6], [28, 18, 1.6], [31, 16, 1.5]]),
    fluffy: clumps([[8.5, 18, .8], [12.5, 17, .8], [16.5, 18, .8], [20.5, 17, .8], [24.5, 18, .8], [28.5, 17, .8], [32, 18, .8]]),
    pony: clumps([[9.5, 17, 1], [13.5, 18, 1], [17.5, 16, 1], [22.5, 14, 1.1], [27.5, 15, 1], [31, 17, 1]]),
    bob: x => 18 - ((x + 1) % 4 === 0 ? 1 : 0),
    buns: clumps([[9.5, 18, 1.2], [13, 17, 1.4], [16.5, 18, 1.4], [20, 16, 1.4], [23.5, 18, 1.4], [27, 17, 1.4], [30.5, 18, 1.2]]),
    mushroom: x => 17 - ((x + 2) % 5 === 0 ? 1 : 0),
  };
  // 옆머리: [왼쪽 끝 y, 오른쪽 끝 y], 얼굴 양옆으로 내려오는 길이
  const SIDES = { sidepart: [24, 22], wavy: [34, 34], spiky: [23, 21], fluffy: [27, 27], pony: [27, 22], bob: [31, 31], buns: [30, 30], mushroom: [27, 27] };

  function hairBack(b, L) {
    const R = ramp(L.hair), m = M(), st = L.hairStyle;
    if (st === 'wavy') {
      poly(m, [[7, 14], [33, 14], [35, 30], [34, 40], [30, 42], [28, 37], [12, 37], [10, 42], [6, 40], [5, 30]]);
    }
    if (st === 'bob') poly(m, [[7, 14], [33, 14], [34.5, 30], [33, 33], [7, 33], [5.5, 30]]);
    if (st === 'buns') { poly(m, [[8, 14], [32, 14], [33, 30], [31, 32], [9, 32], [7, 30]]); ell(m, 8, 5, 4.6, 4.6); ell(m, 32, 5, 4.6, 4.6) }
    if (st === 'pony') { ell(m, 33.5, 14, 3.5, 4); poly(m, [[32, 14], [37, 15], [38, 26], [36, 33], [33, 36], [34.5, 28], [33, 20]]) }
    if (st === 'mushroom' || st === 'fluffy') poly(m, [[7, 14], [33, 14], [34, 27], [6, 27]]);
    if (m.some(v => v)) {
      paint(b, m, R);
      if (st === 'wavy') for (const [x, y] of [[7, 30], [8, 34], [32, 31], [31, 35], [9, 38], [30, 38]]) { set(b, x, y, R.l); set(b, x + 1, y + 1, R.s) }
      if (st === 'pony') for (let y = 18; y <= 30; y += 3) set(b, 36, y, R.l);
      if (st === 'buns') for (const cx of [8, 32]) { set(b, cx - 2, 3, R.h); set(b, cx - 1, 2, R.h); set(b, cx - 2, 4, R.l); set(b, cx + 2, 7, R.s); set(b, cx + 1, 8, R.s) }
    }
  }

  function head(b, L, o) {
    const skin = skinRamp(L.skin);
    // 얼굴: 볼이 통통한 둥근 얼굴, 턱은 둥글게
    const face = ell(M(), 20, 20.5, 11.6, 10.2);
    rect(face, 10, 20, 20, 6);
    poly(face, [[9, 22], [31, 22], [27, 30], [20, 31.6], [13, 30]]);
    // 귀
    paint(b, ell(M(), 8.5, 22.5, 1.5, 2.2), skin, { soft: false });
    paint(b, ell(M(), 31.5, 22.5, 1.5, 2.2), skin, { soft: false });
    paint(b, face, skin, { soft: false, thin: true });
    // 얼굴은 명암을 아주 옅게: 아래쪽 한 줄만
    for (let x = 10; x <= 30; x++) for (let y = 28; y <= 31; y++) if (at(face, x, y) && !at(face, x, y + 1)) set(b, x, y, skin.s);
    return face;
  }

  // 눈 모양(왼쪽 눈 기준, 오른쪽은 좌우를 뒤집는다). 글자: k 속눈썹·테두리, a 눈동자 위(진함), i 눈동자, j 눈동자 아래(밝음), w 반사광, e 흰자, l 아래 속눈썹
  // 눈 모양(왼쪽 눈, 0열이 바깥쪽). k 테두리·속눈썹, a 눈동자 위(진함), i 눈동자, j 눈동자 아래(밝음), w 반사광, b 아래 테두리
  const EYES = {
    sparkle: ['kk....', '.kkkkk', 'kwwaak', 'kwwaik', 'kaiijk', 'kijjjk', '.bbbb.'],
    round: ['.kkkk.', 'kkkkkk', 'kwwaak', 'kwaaik', 'kaiijk', 'kijjjk', '.bbbb.'],
    lash: ['k.....', '.kkkkk', 'kkkkkk', 'kwwaak', 'kwaiik', 'kijjjk', '.bbbb.'],
    calm: ['......', 'kkkkkk', 'kwwaak', 'kwaiik', 'kijjjk', '..bb..', '......'],
    sharp: ['k.....', '.kkkkk', 'kwwaak', 'kaiiik', '.kjjjk', '...b..', '......'],
    sleepy: ['......', '......', 'kkkkkk', 'kkkkkk', 'kawaik', 'kijjjk', '..bb..'],
    happy: ['......', '......', '..kk..', '.k..k.', 'k....k', '......', '......'],
  };
  function eyes(b, L, o) {
    const ir = ramp(L.iris);
    const key = { k: '#2a1a24', a: ir.o, i: ir.s, j: ir.l, w: '#ffffff', b: hsl2hex(rgb2hsl(hex2rgb(L.skin))[0] - 6, .35, .58) };
    if (L.eye === 'happy') key.k = '#3a2a2a';
    let rows = EYES[L.eye] || EYES.round;
    if (o.blink && L.eye !== 'happy') rows = ['......', '......', '......', '......', 'kkkkkk', '.kkkk.', '......'];
    stamp(b, 11, 19, rows, key);
    stamp(b, 23, 19, rows, key, true);
    // 반짝이는 눈은 아래쪽에 작은 반사광 하나 더
    if (!o.blink && (L.eye === 'sparkle' || L.eye === 'round')) { set(b, 15, 23, '#ffffff'); set(b, 24, 23, '#ffffff') }
    // 눈썹
    const bc = ramp(L.hair).o;
    if (L.brow === 'thick') { stamp(b, 11, 16, ['.kkkk', 'kkk..'], { k: bc }); stamp(b, 24, 16, ['kkkk.', '..kkk'], { k: bc }) }
    else if (L.brow === 'straight') { stamp(b, 12, 17, ['kkkk'], { k: bc }); stamp(b, 24, 17, ['kkkk'], { k: bc }) }
    else { stamp(b, 12, 17, ['.kkk', 'k...'], { k: bc }); stamp(b, 24, 17, ['kkk.', '...k'], { k: bc }) }
  }
  function mouth(b, L, o) {
    const lip = '#8a3a3a', in_ = '#c0505a', tongue = '#f08a8a';
    const blush = hsl2hex(rgb2hsl(hex2rgb(L.skin))[0] - 15, .75, .8);
    // 볼 터치
    if (L.blush === 'light') { for (const x of [10, 11, 28, 29]) set(b, x, 26, blush) }
    else if (L.blush !== 'none') {
      for (const x of [10, 11, 12, 27, 28, 29]) set(b, x, 26, blush);
      set(b, 11, 27, blush); set(b, 28, 27, blush);
      set(b, 11, 26, hsl2hex(350, .7, .9)); set(b, 28, 26, hsl2hex(350, .7, .9));
    }
    // 코: 아주 작은 그늘 한 칸
    set(b, 19, 25, ramp(L.skin).s);
    const m = o.talk ? 'open' : L.mouth;
    if (m === 'smile') stamp(b, 18, 27, ['k..k', '.kk.'], { k: lip });
    if (m === 'flat') stamp(b, 18, 28, ['.kk.'], { k: lip });
    if (m === 'open') stamp(b, 18, 27, ['kkkk', 'kiik', '.tt.'], { k: lip, i: in_, t: tongue });
    if (m === 'cat') stamp(b, 17, 27, ['k.kk.k'.slice(0, 6), '.k..k.'], { k: lip });
    if (m === 'grin') stamp(b, 17, 27, ['kkkkkk', 'kwwwwk', '.kiik.'], { k: lip, w: '#ffffff', i: in_ });
  }

  function hairFront(b, L, face) {
    const R = ramp(L.hair), st = L.hairStyle;
    const cap = ell(M(), 20, 16, 14.2, 12.2);
    const prof = BANGS[st];
    const m = M();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(cap, x, y) && y < prof(x)) put(m, x, y);
    // 옆머리: 얼굴 테두리를 따라 내려온다
    const [ly, ry] = SIDES[st];
    poly(m, [[6, 14], [10.5, 14], [10.5, ly - 3], [9, ly], [6.5, ly - 2], [5.6, 20]]);
    poly(m, [[29.5, 14], [34, 14], [34.4, 20], [33.5, ry - 2], [31, ry], [29.5, ry - 3]]);
    // 머리 모양별 덧붙임
    if (st === 'spiky') { poly(m, [[9, 8], [6, 2], [13, 5]]); poly(m, [[15, 5], [17, 0], [21, 4.5]]); poly(m, [[22, 4.5], [27, 0.5], [27, 6]]); poly(m, [[28, 6], [34, 4], [31.5, 10]]) }
    if (st === 'fluffy') { ell(m, 9, 10, 4, 4); ell(m, 31, 10, 4, 4); ell(m, 15, 5, 4.5, 3.5); ell(m, 25, 5, 4.5, 3.5); ell(m, 20, 4, 4, 3); ell(m, 7.5, 17, 3, 4); ell(m, 32.5, 17, 3, 4) }
        if (st === 'pony') { ell(m, 30, 6, 4, 3.6) }
    if (st === 'mushroom') { ell(m, 20, 13, 15, 8.5); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (y >= BANGS.mushroom(x)) put(m, x, y, 0); poly(m, [[5.6, 14], [10.5, 14], [10.5, 24], [6, 26]]); poly(m, [[29.5, 14], [34.4, 14], [34, 26], [29.5, 24]]) }
    if (st === 'sidepart') { poly(m, [[6, 12], [11, 8], [12, 15], [7, 17]]) }
    paint(b, m, R, { thin: true });
    // 앞머리 결: 끝이 갈라지는 곳에 그늘 줄
    const tips = [];
    for (let x = 8; x <= 32; x++) { const y = prof(x); if (at(m, x, y - 1) && !at(m, x, y)) tips.push([x, y - 1]) }
    for (const [x, y] of tips) { const p = prof(x - 1) ?? y + 1, n = prof(x + 1) ?? y + 1; if (y + 1 < p - 1 && y + 1 < n - 1) for (let k = 0; k < 3; k++) set(b, x, y - k, R.s) }
    for (let x = 9; x <= 31; x += st === 'spiky' ? 3 : 4) { const y = prof(x) - 1; for (let k = 1; k <= 3; k++) if (at(m, x, y - k)) set(b, x, y - k, R.s) }
    // 반사광: 정수리 아래로 둥근 호 하나, 다발 사이에서만 살짝 끊는다
    const ringY = st === 'buns' ? 9 : st === 'spiky' ? 9 : 8;
    for (let x = 10; x <= 30; x++) {
      const t = (x + .5 - 20) / 10, y = ringY + Math.round(t * t * 3);
      if (x === 15 || x === 24) continue;
      if (at(m, x, y)) set(b, x, y, R.h);
      if (Math.abs(x - 20) < 7 && at(m, x, y + 1)) set(b, x, y + 1, R.l);
      if (Math.abs(x - 20) < 4 && at(m, x, y - 1)) set(b, x, y - 1, R.l);
    }
    return m;
  }

  function accessories(b, L, o) {
    const has = k => (L.acc || []).includes(k);
    if (has('glassesSquare')) {
      const f = '#2a2430', g = 'rgba(255,255,255,0)';
      stamp(b, 10, 19, ['ffffffff', 'f......f', 'f......f', 'f......f', 'f......f', 'ffffffff'], { f });
      stamp(b, 22, 19, ['ffffffff', 'f......f', 'f......f', 'f......f', 'f......f', 'ffffffff'], { f });
      stamp(b, 18, 20, ['ffff'], { f }); set(b, 9, 20, f); set(b, 30, 20, f);
      set(b, 16, 20, '#e6f2ff'); set(b, 28, 20, '#e6f2ff');
    }
    if (has('glassesRound')) {
      const f = '#7a5a3a';
      const ring = ['..ffff..', '.f....f.', 'f......f', 'f......f', 'f......f', '.f....f.', '..ffff..'];
      stamp(b, 10, 18, ring, { f }); stamp(b, 22, 18, ring, { f });
      stamp(b, 18, 21, ['ffff'], { f });
      set(b, 12, 19, '#e6f2ff'); set(b, 24, 19, '#e6f2ff');
    }
    if (has('headset')) {
      const R = ramp('#4a4e60');
      const band = sub(ell(M(), 20, 15, 15.2, 13.2), ell(M(), 20, 15.5, 13.6, 11.8));
      for (let y = 15; y < H; y++) for (let x = 0; x < W; x++) put(band, x, y, 0);
      paint(b, band, R, { soft: false });
      paint(b, ell(M(), 6.5, 20.5, 2.6, 3.4), R);
      paint(b, ell(M(), 33.5, 20.5, 2.6, 3.4), R);
      for (const x of [6, 33]) { set(b, x, 20, '#7ae0c8'); set(b, x, 21, '#7ae0c8') }
      stamp(b, 7, 23, ['m.', '.m', '.m', 'mm'], { m: '#4a4e60' }); set(b, 10, 26, '#2a2c38');
    }
    if (has('beret')) {
      const R = ramp('#7fcab4');
      paint(b, poly(M(), [[9, 8], [14, 3.5], [22, 2], [30, 3.5], [33, 7], [31, 9], [12, 9.5]]), R);
      paint(b, rect(M(), 22, 0, 2, 2), R, { soft: false });
      for (let x = 10; x <= 31; x++) set(b, x, 9, get(b, x, 9) === R.o ? R.o : (get(b, x, 8) ? R.s : get(b, x, 9)));
      set(b, 14, 5, R.h); set(b, 15, 4, R.h); set(b, 16, 4, R.h); set(b, 17, 4, R.l);
      stamp(b, 27, 6, ['.y.', 'yyy', '.y.'], { y: '#f6e27a' });
    }
    if (has('starPins')) {
      const star = ['..s..', '.sss.', 'sssss', '.sss.', '.s.s.'];
      const R = ramp('#f7a8b8');
      stamp(b, 12, 11, star, { s: R.o }); stamp(b, 13, 12, ['.s.', 'sss', '.s.'], { s: R.b }); set(b, 14, 12, R.h);
      stamp(b, 24, 10, star, { s: R.o }); stamp(b, 25, 11, ['.s.', 'sss', '.s.'], { s: R.b }); set(b, 26, 11, R.h);
    }
    if (has('pearlPin')) { for (const [x, y] of [[27, 11], [29, 12], [31, 14]]) { set(b, x, y, '#f6f0ff'); set(b, x + 1, y, '#d6cbe6') } }
    if (has('earring')) { set(b, 8, 25, '#f4e3b0'); set(b, 8, 26, '#e8c86a'); set(b, 31, 25, '#f4e3b0'); set(b, 31, 26, '#e8c86a') }
    if (has('scrunchie')) { const R = ramp('#f3d36a'); paint(b, ell(M(), 31, 9.5, 2.6, 2.4), R); set(b, 30, 9, R.h) }
    if (has('bandaid')) { stamp(b, 27, 24, ['bbb', 'bpb'], { b: '#f3d2a8', p: '#e0b080' }) }
    if (has('badge')) {
      for (let y = 33; y <= 38; y++) { set(b, 17 + Math.floor((y - 33) / 3), y, '#3a7ad0') }
      stamp(b, 18, 39, ['oooo', 'owwo', 'obbo', 'oooo'], { o: '#2a3a5a', w: '#ffffff', b: '#7ab0f0' });
    }
    if (has('watch')) { set(b, 11, 42, '#e8d28a'); set(b, 12, 42, '#c9a84a') }
  }

  // ── 뒷모습 ──
  function bodyBack(b, L, o) {
    const skin = skinRamp(L.skin), top = ramp(L.topColor), inner = ramp(L.inner), bot = ramp(L.bottomColor), shoe = ramp(L.shoes);
    const step = o.step || 0, legY = 44, footY = 51;
    const lL = step === 1 ? -1 : 0, rL = step === 2 ? -1 : 0;
    if (L.bottom === 'pants') {
      paint(b, rect(M(), 15, legY, 4, footY - legY + lL), bot);
      paint(b, rect(M(), 21, legY, 4, footY - legY + rL), bot);
    } else {
      paint(b, rect(M(), 16, legY, 3, footY - legY + lL), skin, { soft: false });
      paint(b, rect(M(), 21, legY, 3, footY - legY + rL), skin, { soft: false });
      if (L.socks) { const sock = ramp(L.socks); paint(b, rect(M(), 16, 48, 3, footY - 48 + lL), sock, { soft: false }); paint(b, rect(M(), 21, 48, 3, footY - 48 + rL), sock, { soft: false }) }
    }
    paint(b, ell(M(), 16.5, footY + 1.2 + lL, 3, 1.6), shoe);
    paint(b, ell(M(), 23.5, footY + 1.2 + rL, 3, 1.6), shoe);
    if (L.bottom === 'skirt') {
      paint(b, poly(M(), [[14, 40], [26, 40], [28.5, 47], [11.5, 47]]), bot);
      for (const x of [15, 18, 22, 25]) { set(b, x, 45, bot.s); set(b, x, 46, bot.s) }
    } else paint(b, rect(M(), 15, 41, 10, 4), bot);
    const sway = step ? (step === 1 ? 1 : -1) : 0;
    const sleeve = ['vest', 'knitVest'].includes(L.top) ? inner : top;
    const wide = L.top === 'hoodie' || L.top === 'bomber' || L.top === 'trench';
    const torso = poly(M(), wide ? [[13.5, 33], [26.5, 33], [27, 43], [13, 43]] : [[14, 33], [26, 33], [25.5, 42], [14.5, 42]]);
    rect(torso, 14, 32, 12, 1);
    paint(b, torso, top);
    for (let y = 34; y <= 41; y++) set(b, 20, y, top.s); // 등 솔기
    if (L.top === 'hoodie') { paint(b, poly(M(), [[15, 31], [25, 31], [24, 37], [20, 39], [16, 37]]), top); for (let x = 17; x <= 23; x++) set(b, x, 33, top.s) }
    if (L.top === 'sailor') { paint(b, poly(M(), [[14, 32], [26, 32], [26, 39], [14, 39]]), inner, { soft: false }); for (let x = 15; x <= 25; x++) set(b, x, 37, '#ffffff') }
    if (L.top === 'trench') { for (let x = 14; x <= 26; x++) set(b, x, 39, top.s); set(b, 20, 40, '#6b4a2a') }
    if (L.top === 'bomber') for (let x = 13; x <= 27; x++) if (get(b, x, 42)) set(b, x, 42, top.o);
    paint(b, poly(M(), [[13, 33], [15, 34], [13.5, 42 - sway], [10.5, 42 - sway], [11, 35]]), sleeve);
    paint(b, poly(M(), [[27, 33], [25, 34], [26.5, 42 + sway], [29.5, 42 + sway], [29, 35]]), sleeve);
    paint(b, rect(M(), 11, 42 - sway, 3, 2), skin, { soft: false, thin: true });
    paint(b, rect(M(), 26, 42 + sway, 3, 2), skin, { soft: false, thin: true });
    paint(b, rect(M(), 18, 30, 4, 3), skin, { outline: false, soft: false });
  }
  function headBack(b, L) {
    const skin = skinRamp(L.skin), R = ramp(L.hair), st = L.hairStyle;
    paint(b, ell(M(), 8.5, 22.5, 1.5, 2.2), skin, { soft: false });
    paint(b, ell(M(), 31.5, 22.5, 1.5, 2.2), skin, { soft: false });
    const m = ell(M(), 20, 16, 14.2, 12.6);
    const nape = { wavy: 42, bob: 32, buns: 30, pony: 29, fluffy: 30, mushroom: 29, spiky: 28, sidepart: 29 }[st] || 29;
    if (st === 'wavy') poly(m, [[6, 16], [34, 16], [35, 34], [33, 42], [7, 42], [5, 34]]);
    else poly(m, [[6, 16], [34, 16], [33, nape - 2], [28, nape], [12, nape], [7, nape - 2]]);
    if (st === 'spiky') { poly(m, [[9, 8], [6, 2], [13, 5]]); poly(m, [[15, 5], [17, 0], [21, 4.5]]); poly(m, [[22, 4.5], [27, 0.5], [27, 6]]); poly(m, [[28, 6], [34, 4], [31.5, 10]]); poly(m, [[10, 26], [8, 31], [14, 28]]); poly(m, [[26, 28], [32, 31], [30, 26]]) }
    if (st === 'fluffy') { ell(m, 9, 10, 4, 4); ell(m, 31, 10, 4, 4); ell(m, 15, 5, 4.5, 3.5); ell(m, 25, 5, 4.5, 3.5); ell(m, 20, 4, 4, 3); ell(m, 9, 26, 4, 4); ell(m, 31, 26, 4, 4); ell(m, 20, 29, 6, 3) }
    if (st === 'buns') { ell(m, 8, 5, 4.6, 4.6); ell(m, 32, 5, 4.6, 4.6) }
    if (st === 'mushroom') ell(m, 20, 13, 15, 8.5);
    if (st === 'pony') { ell(m, 20, 7, 4, 3.6); poly(m, [[17, 8], [23, 8], [24, 22], [22, 36], [20, 40], [18, 36], [16, 22]]) }
    paint(b, m, R, { thin: true });
    // 머리 결: 정수리에서 목덜미로
    for (const [x0, x1] of [[13, 11], [17, 16], [23, 24], [27, 29]]) for (let y = 12; y < nape - 2; y++) { const x = Math.round(x0 + (x1 - x0) * (y - 12) / (nape - 14)); if (at(m, x, y)) set(b, x, y, R.s) }
    for (let x = 12; x <= 28; x++) { const t = (x + .5 - 20) / 9, y = 7 + Math.round(t * t * 3); if (x !== 16 && x !== 24 && at(m, x, y)) set(b, x, y, R.h); if (Math.abs(x - 20) < 6 && at(m, x, y + 1)) set(b, x, y + 1, R.l) }
    if (st === 'pony') for (let y = 14; y < 38; y += 3) set(b, 19, y, R.l);
    if (st === 'buns') for (const cx of [8, 32]) { set(b, cx - 2, 3, R.h); set(b, cx - 1, 2, R.h); set(b, cx + 1, 8, R.s) }
    return m;
  }
  function accBack(b, L) {
    const has = k => (L.acc || []).includes(k);
    if (has('headset')) {
      const R = ramp('#4a4e60');
      const band = sub(ell(M(), 20, 15, 15.2, 13.2), ell(M(), 20, 15.5, 13.6, 11.8));
      for (let y = 15; y < H; y++) for (let x = 0; x < W; x++) put(band, x, y, 0);
      paint(b, band, R, { soft: false });
      paint(b, ell(M(), 6.5, 20.5, 2.6, 3.4), R); paint(b, ell(M(), 33.5, 20.5, 2.6, 3.4), R);
    }
    if (has('beret')) { const R = ramp('#7fcab4'); paint(b, poly(M(), [[8, 9], [13, 3.5], [22, 2], [30, 3.5], [33, 8], [30, 10], [11, 10]]), R); paint(b, rect(M(), 18, 0, 2, 2), R, { soft: false }) }
    if (has('scrunchie')) { const R = ramp('#f3d36a'); paint(b, ell(M(), 20, 9.5, 3, 2.2), R) }
    if (has('glassesSquare') || has('glassesRound')) { const f = has('glassesSquare') ? '#2a2430' : '#7a5a3a'; set(b, 7, 20, f); set(b, 32, 20, f) }
    if (has('pearlPin')) { set(b, 27, 11, '#f6f0ff'); set(b, 29, 12, '#f6f0ff') }
    if (has('starPins')) { const R = ramp('#f7a8b8'); stamp(b, 13, 12, ['.s.', 'sss', '.s.'], { s: R.b }); stamp(b, 24, 11, ['.s.', 'sss', '.s.'], { s: R.b }) }
    if (has('badge')) { set(b, 16, 33, '#3a7ad0'); set(b, 24, 33, '#3a7ad0'); for (let x = 17; x <= 23; x++) set(b, x, 32, '#3a7ad0') }
  }

  function build(L, o = {}) {
    if (o.back) {
      const b = Board();
      bodyBack(b, L, o);
      headBack(b, L);
      accBack(b, L);
      return b;
    }
    const b = Board();
    hairBack(b, L);
    body(b, L, o);
    const face = head(b, L, o);
    eyes(b, L, o);
    mouth(b, L, o);
    if ((L.acc || []).includes('glassesSquare') || (L.acc || []).includes('glassesRound')) accessories(b, { ...L, acc: L.acc.filter(a => a.startsWith('glasses')) }, o);
    hairFront(b, L, face);
    accessories(b, { ...L, acc: (L.acc || []).filter(a => !a.startsWith('glasses')) }, o);
    return b;
  }

  // 그림 파일(직원별 앞, 뒤, 왼쪽, 오른쪽)이 있으면 그것을 쓴다. 한 칸은 80×112(이 모듈 단위의 두 배).
  // 그림 묶음은 여러 개일 수 있다(직원 그림, 면접 지원자 그림). 그림이 없는 사람(새로 채용한 직원 등)은 코드로 그린 캐릭터를 쓴다.
  // alias: 화면의 사람 아이디를 그림 아이디로 바꾼다(지원자 a01 → 지원자 그림 applicant-7)
  const SHEETS = [], ALIAS = {};
  function useSheets(ids, urls) {
    const sh = { ids, img: {}, fw: 80, fh: 112 }; SHEETS.push(sh);
    return Promise.all(Object.entries(urls).map(([d, u]) => new Promise(res => {
      const im = new Image(); im.onload = () => { sh.img[d] = im; cache.clear(); res(true) }; im.onerror = () => res(false); im.src = u;
    })));
  }
  const cache = new Map();
  function sprite(id, o = {}) {
    id = ALIAS[id] || id;
    const dir = o.back ? 'back' : o.dir === 'left' || o.dir === 'right' ? o.dir : 'front';
    for (const SHEET of SHEETS) {
      const i = SHEET.ids.indexOf(id);
      if (i < 0 || !SHEET.img[dir]) continue;
      const key = `${id}|sheet|${dir}`;
      if (cache.has(key)) return cache.get(key);
      const cv = document.createElement('canvas'); cv.width = SHEET.fw; cv.height = SHEET.fh;
      cv.getContext('2d').drawImage(SHEET.img[dir], i * SHEET.fw, 0, SHEET.fw, SHEET.fh, 0, 0, SHEET.fw, SHEET.fh);
      cache.set(key, cv);
      return cv;
    }
    const key = `${id}|${o.back ? 1 : 0}|${o.blink ? 1 : 0}|${o.talk ? 1 : 0}|${o.step || 0}`;
    if (cache.has(key)) return cache.get(key);
    const b = build(lookOf(id), o);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = b.px[y * W + x]; if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1) } }
    cache.set(key, cv);
    return cv;
  }
  // (x, y)를 발 가운데로 해서 scale배로 그린다(크기는 이 모듈 단위 40×56 기준)
  function draw(ctx, id, x, y, o = {}) {
    const s = o.scale || 1, cv = sprite(id, o);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cv, Math.round(x - (W / 2) * s), Math.round(y - 55 * s + (o.bob || 0) * s), W * s, H * s);
  }
  // 얼굴만 잘라 그린다(목록, 정보 창용). 칸의 가로세로 비율에 맞춰 위쪽을 잘라 채운다
  function face(ctx, id, dx, dy, dw, dh, o = {}) {
    const cv = sprite(id, o), k = cv.width / W;
    const ch = 34, cw = Math.min(W, ch * dw / dh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cv, (W - cw) / 2 * k, 0, cw * k, ch * k, dx, dy, dw, dh);
  }
  window.Chars = { W, H, LOOKS, lookOf, sprite, draw, face, useSheets, ALIAS };
})();
