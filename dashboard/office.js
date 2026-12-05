// 스토리기획팀 사무실 장면(도트, 맵 한 장 768×432). 작성: 시스템 구축 담당(과장 한도윤)
// 맵 세 개: 회의실 ← 사무실 → 휴게 공간. 맵 사이는 포탈로 오간다.
// 사무실은 마주 보는 책상 두 섬과 팀장 자리, 회의실은 타원 탁자, 휴게 공간은 탕비실·라운지·화장실.
// Office.render(g, map, st, people, t): 배경, 집기, 사람을 앞뒤 순서대로 그리고 이름표 자리를 돌려준다.
(function () {
  const W = 768, H = 432, WALL = 96;

  // ── 색 ──
  const hx = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] };
  const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const A = hx(a), B = hx(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)) };
  const dk = (c, t = .25) => mix(c, '#1a1424', t), lt = (c, t = .25) => mix(c, '#ffffff', t);
  const ramp = c => ({ o: mix(c, '#140c18', .62), s: dk(c, .2), b: c, l: lt(c, .18), h: lt(c, .45) });

  // ── 그리기 도구 ──
  let g = null;
  const R = (x, y, w, h, c) => { if (!c || w <= 0 || h <= 0) return; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) };
  const px = (x, y, c) => R(x, y, 1, 1, c);
  // 윗면(w×d)과 앞면(w×h)이 있는 상자
  function box(x, y, w, d, h, c, o = {}) {
    const C = typeof c === 'string' ? ramp(c) : c;
    const F = o.front ? (typeof o.front === 'string' ? ramp(o.front) : o.front) : C;
    if (o.shadow !== false) R(x + 2, y + d + h, w, 3, 'rgba(20,12,30,.22)');
    R(x - 1, y - 1, w + 2, d + h + 2, C.o);
    R(x, y, w, d, C.l); R(x, y, w, 1, C.h); R(x, y + d - 1, w, 1, C.b);
    R(x, y + d, w, h, F.b); R(x, y + d, w, 1, F.s); R(x, y + d + h - 1, w, 1, F.s);
    R(x + w - 1, y + d, 1, h, F.s);
  }
  function ellipse(cx, cy, rx, ry, c) {
    g.fillStyle = c;
    for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + .5)) ** 2))); g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1) }
  }
  const shadow = (cx, cy, rx, ry, a = .22) => ellipse(cx, cy, rx, ry, `rgba(20,12,30,${a})`);
  function rrect(x, y, w, h, c, r = 2) { R(x + r, y, w - 2 * r, h, c); R(x, y + r, w, h - 2 * r, c); if (r > 1) { R(x + 1, y + 1, w - 2, h - 2, c) } }
  function text(s, x, y, c, size = 8, align = 'center') {
    g.font = `${size}px Galmuri9, Galmuri11, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`; g.textAlign = align; g.textBaseline = 'top';
    g.fillStyle = c; g.fillText(s, x, y);
  }

  // ── 바닥 ──
  function floorWood(x, y, w, h, base) {
    const C = ramp(base);
    R(x, y, w, h, C.b);
    for (let j = y, r = 0; j < y + h; j += 8, r++) {
      R(x, j, w, 1, C.s);
      for (let i = x - ((r * 29) % 64); i < x + w; i += 64) { if (i > x) R(i, j, 1, 8, C.s); R(Math.max(x, i + 3), j + 2, 22, 1, lt(base, .1)) }
      for (let k = 0; k < w; k += 41) px(x + ((k + r * 17) % w), j + 5, dk(base, .08));
    }
  }
  function floorCarpet(x, y, w, h, a) {
    R(x, y, w, h, a);
    for (let j = y; j < y + h; j += 3) for (let i = x + ((j / 3) % 2) * 2; i < x + w; i += 5) px(i, j, lt(a, .05));
    for (let j = y + 1; j < y + h; j += 7) for (let i = x + ((j * 3) % 11); i < x + w; i += 13) px(i, j, dk(a, .07));
  }
  function floorTile(x, y, w, h, a, b, size = 16) {
    for (let j = y; j < y + h; j += size) for (let i = x; i < x + w; i += size) {
      const alt = (((i - x) / size) + ((j - y) / size)) % 2;
      R(i, j, Math.min(size, x + w - i), Math.min(size, y + h - j), alt ? b : a);
      R(i, j, Math.min(size, x + w - i), 1, lt(alt ? b : a, .3));
    }
    for (let j = y; j < y + h; j += size) R(x, j + size - 1, w, 1, dk(a, .12));
    for (let i = x; i < x + w; i += size) R(i + size - 1, y, 1, h, dk(a, .12));
  }
  // 둥근 모서리 러그(테두리 무늬)
  function rug(x, y, w, h, c, edge) {
    const C = ramp(c);
    R(x + 2, y + h, w - 2, 2, 'rgba(20,12,30,.12)');
    rrect(x, y, w, h, C.s, 4); rrect(x + 1, y + 1, w - 2, h - 2, C.b, 4);
    R(x + 5, y + 4, w - 10, 1, edge || C.l); R(x + 5, y + h - 5, w - 10, 1, edge || C.l);
    R(x + 4, y + 5, 1, h - 10, edge || C.l); R(x + w - 5, y + 5, 1, h - 10, edge || C.l);
    for (let i = x + 10; i < x + w - 10; i += 12) { px(i, y + 2, C.h); px(i, y + h - 3, C.h) }
  }
  function ovalRug(cx, cy, rx, ry, c) {
    const C = ramp(c);
    ellipse(cx, cy + 2, rx, ry, 'rgba(20,12,30,.12)');
    ellipse(cx, cy, rx, ry, C.s); ellipse(cx, cy, rx - 2, ry - 1, C.b);
    ellipse(cx, cy, rx - 8, ry - 4, C.l); ellipse(cx, cy, rx - 10, ry - 5, C.b);
  }

  // ── 벽 ──
  function backWall(x, w, wallC, lowC) {
    R(x, 0, w, 6, '#2a2236'); R(x, 6, w, 2, '#4a3f5a');
    R(x, 8, w, WALL - 8, wallC);
    for (let i = x; i < x + w; i += 4) px(i + ((i >> 2) % 3), 12 + ((i * 7) % 64), lt(wallC, .12));
    R(x, WALL - 28, w, 20, lowC); R(x, WALL - 28, w, 2, lt(lowC, .3)); R(x, WALL - 9, w, 1, dk(lowC, .2));
    for (let i = x + 10; i < x + w; i += 20) R(i, WALL - 25, 1, 15, dk(lowC, .12));
    R(x, WALL - 8, w, 8, dk(lowC, .35)); R(x, WALL - 8, w, 1, lt(lowC, .1));
    R(x, WALL, w, 3, 'rgba(20,12,30,.14)');
  }
  function windowAt(x, y, w, h, phase) {
    const sky = phase === '낮' ? ['#8ccdf2', '#cdeeff'] : phase === '저녁' ? ['#f2875a', '#ffc98a'] : ['#141c42', '#283368'];
    R(x - 3, y - 3, w + 6, h + 6, '#5a4f6a'); R(x - 2, y - 2, w + 4, h + 4, '#f1ece4');
    R(x, y, w, h, sky[0]); R(x, y, w, Math.round(h * .45), sky[1]);
    const bld = phase === '밤' ? '#1e2448' : phase === '저녁' ? '#a85a5a' : '#9fb6cf';
    for (let i = 0; i < w; i += 9) { const bh = 8 + (((i + x) * 7) % 13); R(x + i, y + h - bh, 8, bh, bld); if (phase === '밤') for (let k = 2; k < bh - 2; k += 4) px(x + i + 2 + (k % 3), y + h - bh + k, '#f6e08a') }
    if (phase === '낮') { R(x + 8, y + 8, 12, 3, '#ffffffcc'); R(x + 12, y + 6, 8, 2, '#ffffffcc') }
    if (phase === '밤') { px(x + 6, y + 5, '#fff'); R(x + w - 16, y + 6, 4, 4, '#f4f0c8') }
    R(x + Math.floor(w / 2) - 1, y, 2, h, '#f1ece4');
    // 반쯤 내린 블라인드
    R(x - 2, y - 2, w + 4, 12, '#e9e3d8'); for (let k = 0; k < 6; k++) R(x - 2, y - 2 + k * 2, w + 4, 1, '#d6cfc2');
    R(x + 6, y + 10, 1, 8, '#b8afa2'); px(x + 6, y + 18, '#8a8072');
    R(x - 4, y + h + 2, w + 8, 3, '#d9d2c6'); R(x - 4, y + h + 5, w + 8, 1, '#a89f92');
    g.fillStyle = 'rgba(255,255,255,.18)'; for (let k = 10; k < h; k++) g.fillRect(x + w - 10 - Math.floor(k / 2), y + k, 3, 1);
  }
  function clock(x, y) {
    ellipse(x, y, 8, 8, '#3a3048'); ellipse(x, y, 7, 7, '#fbf8f0'); ellipse(x, y, 6, 6, '#ffffff');
    R(x, y - 5, 1, 5, '#2a2236'); R(x, y, 4, 1, '#c33a3a'); px(x, y, '#2a2236');
    for (const [a, b] of [[0, -6], [6, 0], [0, 5], [-6, 0]]) px(x + a, y + b, '#8a8098');
  }
  function frame(x, y, w, h, c1, c2) {
    R(x - 2, y - 2, w + 4, h + 4, '#6a4a2e'); R(x - 1, y - 1, w + 2, h + 2, '#f1ece4'); R(x, y, w, h, c1);
    ellipse(x + w * .3, y + h * .35, Math.max(2, w * .12), Math.max(2, w * .12), c2);
    g.fillStyle = dk(c1, .25); for (let i = 0; i < w; i++) { const hh = Math.round(h * .3 + Math.sin(i / w * 6) * h * .1); g.fillRect(x + i, y + h - hh, 1, hh) }
  }
  function plaque(x, y, s, w) {
    R(x - w / 2, y, w, 15, '#3a3048'); R(x - w / 2 + 1, y + 1, w - 2, 13, '#f2c45c'); R(x - w / 2 + 1, y + 1, w - 2, 2, '#ffe29a'); R(x - w / 2 + 1, y + 12, w - 2, 2, '#c89a30');
    text(s, x, y + 3, '#3a2a10', 8);
  }
  function plant(x, y, size = 1, pot = '#c46a3e') {
    const s = size;
    shadow(x + 2, y + 1, 10 * s, 3);
    box(x - 7 * s, y - 14 * s, 14 * s, 3, 11 * s, pot, { shadow: false });
    R(x - 6 * s, y - 13 * s, 12 * s, 2, '#5a3a22');
    const leaf = ['#2f7a3e', '#3f9a4e', '#5cbc62', '#8ad67a'];
    const pts = s > 1.2 ? [[-10, -40, 9], [8, -44, 9], [-2, -54, 9], [-14, -26, 7], [12, -28, 7], [0, -32, 9]] : [[-7, -28, 6], [6, -30, 6], [0, -38, 6], [-1, -22, 6]];
    for (const [dx, dy, r] of pts) {
      ellipse(x + dx, y + dy + 1, r, r - 1, leaf[0]); ellipse(x + dx, y + dy, r - 1, r - 2, leaf[1]);
      ellipse(x + dx - 1, y + dy - 1, r - 3, r - 4, leaf[2]); px(x + dx - 2, y + dy - 3, leaf[3]); px(x + dx - 1, y + dy - 3, leaf[3]);
    }
    R(x - 1, y - 18 * s, 2, 6 * s, '#3a5a2a');
  }
  function bookshelf(x, y, w, h, wood = '#7a4e2e') {
    shadow(x + w / 2 + 2, y + h + 14, w / 2 + 2, 3);
    box(x, y, w, 6, h + 8, wood, { front: dk(wood, .12), shadow: false });
    const cols = ['#c0504d', '#3d7fd6', '#f2c45c', '#4f8a3c', '#7a5cb0', '#e2dccb', '#d08a2a', '#2a9d8f'];
    const rows = Math.floor((h - 2) / 15);
    for (let s = 0; s < rows; s++) {
      const sy = y + 9 + s * 15; R(x + 2, sy, w - 4, 12, '#3a2414');
      for (let b = 0, bx = x + 3; bx < x + w - 5; b++) {
        const bw = 3 + ((b + s) % 2), bh = 8 + ((b * 3 + s) % 4); const c = cols[(b * 3 + s * 2 + x) % cols.length];
        if ((b + s) % 7 === 3) { ellipse(bx + 3, sy + 9, 3, 3, '#4f9a4e'); bx += 8; continue }
        R(bx, sy + 12 - bh, bw, bh, c); R(bx, sy + 12 - bh, bw, 1, lt(c, .35)); bx += bw + ((b + s) % 5 === 0 ? 2 : 0);
      }
      R(x + 2, sy + 12, w - 4, 2, lt(wood, .1));
    }
  }
  function lamp(x, y, c = '#f2c45c') {
    R(x, 0, 1, y - 6, '#3a3048');
    R(x - 9, y - 6, 19, 2, dk(c, .3)); R(x - 11, y - 4, 23, 6, c); R(x - 11, y - 4, 23, 1, lt(c, .4)); R(x - 11, y + 1, 23, 1, dk(c, .2));
    R(x - 3, y + 2, 7, 2, '#fff6cc');
    g.fillStyle = 'rgba(255,240,180,.07)'; for (let k = 0; k < 22; k++) g.fillRect(x - 12 - k, y + 4 + k * 2, 25 + k * 2, 2);
  }
  // 포탈: 맵 사이를 오가는 문. (x, y)는 바닥 가운데
  function portal(x, y, label, dir, t = 0) {
    const ph = t % 8;
    ellipse(x, y, 20, 6, 'rgba(120,220,255,.25)'); ellipse(x, y, 14, 4, 'rgba(190,245,255,.45)');
    for (let k = 0; k < 4; k++) {
      const r = (k * 2 + ph / 2) % 8, a = .75 - r / 11;
      g.globalAlpha = Math.max(.15, a);
      ellipse(x, y - 26, 8 + r * 1.5, 22 + r * 1.2, k % 2 ? '#5fd0ff' : '#9a7cff');
      ellipse(x, y - 26, 6 + r * 1.5, 20 + r * 1.2, 'rgba(0,0,0,0)');
    }
    g.globalAlpha = 1;
    ellipse(x, y - 26, 12, 26, '#3a8fe0'); ellipse(x, y - 26, 10, 23, '#5fc4ff'); ellipse(x, y - 26, 7, 19, '#a8eaff'); ellipse(x, y - 26, 4, 14, '#f0fcff');
    // 회오리 점
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 + ph * .6; px(x + Math.cos(a) * 10, y - 26 + Math.sin(a) * 22, '#ffffff') }
    for (let k = 0; k < 4; k++) { const yy = y - 6 - ((k * 13 + ph * 4) % 48); px(x - 8 + k * 5, yy, '#e8fbff') }
    // 안내판
    const w = g.measureText ? Math.max(48, label.length * 9 + 22) : 60;
    const sx = x - w / 2, sy = y - 76;
    R(x - 1, sy + 12, 2, 10, '#6a4a2e');
    R(sx - 1, sy - 1, w + 2, 14, '#3a3048'); R(sx, sy, w, 12, '#fdf6e6'); R(sx, sy, w, 1, '#ffffff');
    text(dir === 'left' ? `◀ ${label}` : `${label} ▶`, x, sy + 2, '#3a3048', 8);
  }

  // ── 의자 ──
  // 앞을 보고 앉은 사람 뒤의 등받이(사람보다 먼저 그린다). top은 등받이 위 끝
  function chairBehind(x, top, c = '#33364a', w = 30, h = 26) {
    const C = ramp(c);
    rrect(x - w / 2 - 1, top - 1, w + 2, h + 2, C.o, 3); rrect(x - w / 2, top, w, h, C.b, 3); R(x - w / 2 + 2, top + 1, w - 4, 2, C.l);
  }
  // 등을 보이고 앉은 사람 앞의 의자(사람 다음에 그린다). top은 등받이 위 끝
  function chairFront(x, top, c = '#33364a') {
    const C = ramp(c);
    shadow(x + 1, top + 30, 15, 3);
    rrect(x - 14, top - 1, 28, 19, C.o, 3); rrect(x - 13, top, 26, 17, C.b, 3); R(x - 11, top + 1, 22, 2, C.l);
    for (let k = x - 10; k <= x + 10; k += 3) R(k, top + 4, 1, 11, C.s);
    R(x - 15, top + 17, 30, 4, C.o); R(x - 14, top + 17, 28, 2, C.s);
    R(x - 1, top + 21, 3, 6, '#8a8f98'); R(x, top + 21, 1, 6, '#c8ccd4');
    R(x - 12, top + 27, 25, 2, '#4a4e5a'); for (const dx of [-12, 0, 11]) R(x + dx, top + 28, 3, 2, '#2a2a32');
  }
  // 앞을 보고 앉은 사람 앞의 의자 앉는 면(사람 다음에 그린다). y는 앉는 면
  function chairSeatFront(x, y, c = '#33364a') {
    const C = ramp(c);
    rrect(x - 13, y - 3, 26, 8, C.o, 2); R(x - 12, y - 2, 24, 3, C.l); R(x - 12, y + 1, 24, 3, C.b);
    R(x - 1, y + 5, 3, 6, '#8a8f98'); R(x - 11, y + 11, 23, 2, '#4a4e5a');
  }

  // ── 책상 위 ──
  const ITEMS = {
    mug: (x, y) => { R(x, y - 5, 6, 6, '#3a3048'); R(x + 1, y - 4, 4, 4, '#ffffff'); R(x + 6, y - 3, 2, 2, '#3a3048'); px(x + 2, y - 6, '#c8c8d0') },
    cactus: (x, y) => { R(x, y - 3, 6, 4, '#c46a3e'); R(x + 2, y - 10, 2, 7, '#4f9a4e'); R(x + 1, y - 7, 1, 2, '#4f9a4e'); R(x + 4, y - 8, 1, 3, '#4f9a4e'); px(x + 2, y - 11, '#f08aa8') },
    figure: (x, y) => { R(x + 1, y - 9, 5, 5, '#f3cfae'); R(x, y - 10, 7, 3, '#3a3a5a'); R(x + 1, y - 4, 5, 4, '#e05a4a'); px(x + 2, y - 7, '#222'); px(x + 4, y - 7, '#222') },
    doll: (x, y) => { R(x, y - 8, 8, 7, '#f6c8d8'); R(x, y - 10, 2, 3, '#f6c8d8'); R(x + 6, y - 10, 2, 3, '#f6c8d8'); px(x + 2, y - 6, '#3a2a3a'); px(x + 5, y - 6, '#3a2a3a'); px(x + 3, y - 4, '#e05a7a') },
    books: (x, y) => { R(x, y - 3, 12, 3, '#3d7fd6'); R(x + 1, y - 6, 10, 3, '#c0504d'); R(x, y - 8, 11, 2, '#f2c45c') },
    energy: (x, y) => { R(x, y - 8, 4, 8, '#3a3a3a'); R(x, y - 6, 4, 3, '#7bd389'); R(x + 6, y - 7, 4, 7, '#3a3a3a'); R(x + 6, y - 5, 4, 2, '#7bd389') },
    tumbler: (x, y) => { R(x, y - 9, 5, 9, '#8fd3c1'); R(x, y - 10, 5, 2, '#f4f6fb'); R(x + 1, y - 6, 1, 4, '#c8f0e4') },
    trophy: (x, y) => { R(x + 1, y - 9, 6, 5, '#f2c45c'); R(x + 3, y - 4, 2, 3, '#c8a040'); R(x + 1, y - 1, 6, 2, '#7a5a20'); px(x + 2, y - 8, '#fff2b0') },
  };
  function papers(x, y, n) { for (let i = 0; i < Math.min(n, 10); i++) { R(x, y - i * 2, 12, 2, i % 2 ? '#f4f1e8' : '#e2dccb'); px(x, y - i * 2, '#c8c2b0') } }
  // 화면이 보이는 모니터. (x, y)는 받침 아래 가운데
  function monitorFront(x, y, o = {}) {
    const on = o.state && o.state !== '대기', t = o.t || 0;
    R(x - 12, y - 21, 24, 17, '#1a1624'); R(x - 11, y - 20, 22, 15, '#2c2a3a');
    R(x - 9, y - 18, 18, 11, on ? o.color || '#7ab0f0' : '#3a3f55');
    if (on) { R(x - 8, y - 17 + (t % 3), 10, 1, 'rgba(255,255,255,.75)'); R(x - 8, y - 13, 13, 1, 'rgba(255,255,255,.45)'); R(x - 8, y - 10, 8, 1, 'rgba(255,255,255,.45)') }
    else R(x - 8, y - 17, 4, 2, 'rgba(255,255,255,.12)');
    R(x - 2, y - 5, 4, 3, '#2c2a3a'); R(x - 5, y - 2, 10, 2, '#1a1624');
  }
  // 뒷면이 보이는 모니터. 켜져 있으면 뒤로 화면 빛이 샌다
  function monitorBack(x, y, o = {}) {
    const on = o.state && o.state !== '대기';
    if (on) { g.fillStyle = (o.color || '#7ab0f0') + '55'; g.fillRect(x - 14, y - 23, 28, 2) }
    R(x - 12, y - 21, 24, 15, '#1a1624'); R(x - 11, y - 20, 22, 13, '#4a4858'); R(x - 11, y - 20, 22, 1, '#6a6878');
    R(x - 3, y - 16, 6, 5, '#3a3848'); px(x + 8, y - 9, on ? o.color || '#7bd389' : '#5a5868');
    R(x - 2, y - 7, 4, 5, '#2c2a3a'); R(x - 5, y - 2, 10, 2, '#1a1624');
  }
  const keyboard = (x, y) => { R(x - 9, y, 18, 5, '#2a2836'); R(x - 8, y + 1, 16, 3, '#e8e8ee'); for (let k = 0; k < 16; k += 2) px(x - 8 + k, y + 2, '#b8b8c6') };

  // ════════════════ 사무실 ════════════════
  // 섬: 마주 보는 책상 네 개. Y는 가운데 칸막이 화단의 기준선
  const ISLANDS = [{ cx: 200, Y: 262 }, { cx: 440, Y: 262 }];
  const DW = 68, HW = 34; // 책상 한 칸 너비, 그 절반
  // 자리. face: 'front'는 얼굴이 보이게(섬 뒤쪽), 'back'은 등을 보이게(섬 앞쪽)
  const SEATS = {
    r1: { isl: 0, dx: -HW - 1, face: 'front' }, r2: { isl: 0, dx: HW + 1, face: 'front' },
    r5: { isl: 0, dx: -HW - 1, face: 'back' }, r3: { isl: 0, dx: HW + 1, face: 'back' },
    r4: { isl: 1, dx: -HW - 1, face: 'front' }, s1: { isl: 1, dx: HW + 1, face: 'front' },
    i1: { isl: 1, dx: -HW - 1, face: 'back', small: 1 }, i2: { isl: 1, dx: HW + 1, face: 'back', small: 1 },
    lead: { x: 648, Y: 222, face: 'front', wide: 1 },
  };
  for (const s of Object.values(SEATS)) { if (s.isl !== undefined) { s.x = ISLANDS[s.isl].cx + s.dx; s.Y = ISLANDS[s.isl].Y } s.map = 'office' }

  function officeBg(st) {
    backWall(0, W, '#f1e7d6', '#b89a76');
    // 왼쪽: 팀 게시판
    R(14, 18, 84, 52, '#6a4a2e'); R(16, 20, 80, 48, '#c89a62');
    for (let k = 0; k < 60; k++) px(17 + ((k * 37) % 78), 21 + ((k * 13) % 46), '#b88a52');
    const notes = [['#fff3a0', 20, 24], ['#a8e0ff', 38, 26], ['#ffc8d8', 58, 23], ['#c8f0b0', 76, 27], ['#fff3a0', 26, 44], ['#ffffff', 48, 46], ['#ffc8d8', 70, 45]];
    for (const [c, x, y] of notes) { R(x + 1, y + 1, 14, 13, 'rgba(0,0,0,.15)'); R(x, y, 14, 13, c); R(x + 2, y + 4, 9, 1, dk(c, .3)); R(x + 2, y + 7, 7, 1, dk(c, .3)); px(x + 7, y + 1, '#e05a4a') }
    // 창문(섬 위)
    for (const x of [122, 206, 362, 446]) windowAt(x, 14, 72, 50, st.phase);
    plaque(320, 20, '스토리기획팀', 66);
    R(294, 39, 52, 26, 'rgba(58,48,72,.5)'); R(295, 40, 50, 24, '#f8f8fa'); R(295, 40, 50, 1, '#ffffff');
    text('이번 주', 320, 42, '#c33a3a', 8); R(301, 54, 38, 1, '#7a8090'); R(301, 58, 26, 1, '#7a8090');
    // 팀장 쪽 벽: 창문, 시계, 액자
    windowAt(616, 14, 64, 50, st.phase);
    clock(706, 30); frame(724, 22, 30, 22, '#8ccdf2', '#ffe29a');
    // 바닥: 따뜻한 마루와 러그
    floorWood(0, WALL, W, H - WALL, '#cf9f6e');
    for (const I of ISLANDS) rug(I.cx - 96, I.Y - 52, 192, 112, '#8a9e7c', '#b8c8a0');
    rug(580, 178, 140, 84, '#a87a5a', '#d8b088');
    rug(250, 340, 196, 76, '#c08a6a', '#e8c0a0');
    // 조명
    for (const I of ISLANDS) { lamp(I.cx - 36, 150); lamp(I.cx + 36, 150) }
    lamp(648, 140, '#e8d8b8');
    // 집기(벽 쪽)
    bookshelf(84, 40, 30, 58);
    bookshelf(530, 40, 44, 58, '#8a5a36');
  }
  function officeProps(add, st, t) {
    // 벽 쪽 화분, 캐비닛
    add(116, () => plant(320, 116, 1.4));
    add(112, () => plant(592, 112));
    add(116, () => { box(136, 96, 140, 8, 14, '#b88a5a', { front: '#9a6e44' }); for (const x of [150, 190, 232, 262]) plant(x, 104, .7, '#e8e2d6') });
    add(116, () => { box(370, 96, 140, 8, 14, '#b88a5a', { front: '#9a6e44' }); ITEMS.books(384, 102); for (const x of [420, 460, 496]) plant(x, 104, .7, '#e8e2d6') });
    add(110, () => { box(14, 82, 50, 6, 24, '#a8b0bf', { front: '#98a0b0' }); for (let k = 0; k < 2; k++) { R(17, 92 + k * 10, 44, 1, '#7a8290'); R(35, 95 + k * 10, 8, 2, '#5a6270') } R(20, 83, 12, 4, '#f4f1e8'); ITEMS.mug(44, 87) });
    // 코트걸이
    add(160, () => { shadow(752, 160, 9, 3); R(750, 104, 3, 56, '#6a4a2e'); R(744, 158, 15, 3, '#5a3a22'); R(744, 106, 15, 2, '#6a4a2e'); R(742, 108, 9, 22, '#3d5a8a'); R(742, 108, 9, 3, '#5a7ab0'); R(753, 110, 8, 16, '#c0504d') });
    // 아래쪽: 협업 테이블
    add(388, () => {
      shadow(370, 390, 34, 6);
      R(368, 368, 4, 20, '#5a4a3a'); R(358, 386, 24, 3, '#4a3a2a');
      ellipse(370, 362, 34, 12, '#6a4a2e'); ellipse(370, 360, 33, 11, '#d8b088'); ellipse(367, 358, 22, 6, '#e6c49c');
      R(350, 356, 12, 8, '#f4f1e8'); R(351, 357, 10, 1, '#c8c2b0'); R(376, 354, 14, 9, '#3a3d4a'); R(377, 355, 12, 6, '#7ab0f0'); ITEMS.mug(392, 364);
    });
    for (const [sx, sy] of [[328, 374], [412, 374], [370, 404]]) add(sy + 6, () => { shadow(sx + 1, sy + 7, 9, 3); R(sx - 1, sy, 2, 7, '#6a6a7a'); ellipse(sx, sy, 9, 4, '#3a3048'); ellipse(sx, sy - 1, 8, 3, '#e8a35a') });
    add(400, () => {
      // 화이트보드(바퀴 달린)
      R(262, 334, 56, 40, '#3a3048'); R(263, 335, 54, 38, '#f8f8fa'); R(263, 335, 54, 2, '#ffffff');
      R(268, 342, 30, 1, '#3d7fd6'); R(268, 347, 40, 1, '#3a3a3a'); R(268, 352, 22, 1, '#3a3a3a'); R(296, 355, 14, 10, '#fff3a0'); R(268, 360, 18, 1, '#c33a3a');
      R(266, 373, 2, 26, '#8a8f98'); R(312, 373, 2, 26, '#8a8f98'); R(262, 398, 10, 2, '#5a5f68'); R(308, 398, 10, 2, '#5a5f68');
    });
    // 복합기와 소모품 선반
    add(392, () => {
      shadow(552, 392, 22, 4);
      box(532, 362, 40, 14, 20, '#e6e8ee', { front: '#d4d8e0', shadow: false });
      R(536, 364, 32, 3, '#3a3d4a'); R(556, 368, 8, 4, '#2a3a5a'); px(558, 369, '#7bd389'); px(561, 369, '#f2c45c');
      R(538, 379, 28, 2, '#8a8f98'); R(540, 358, 20, 5, '#ffffff'); R(540, 358, 20, 1, '#d6d6de');
      box(582, 360, 28, 6, 26, '#c8ccd4', { front: '#b8bcc6' }); R(585, 357, 10, 4, '#f4f1e8'); R(597, 356, 9, 5, '#3d7fd6');
    });
    add(420, () => plant(180, 420, 1.4));
    add(424, () => plant(640, 424));
    add(300, () => plant(712, 300));
    add(352, () => plant(96, 352, 1.4));
    // 팀장 자리 옆 서류장과 스탠드
    add(232, () => { box(720, 196, 30, 6, 30, '#a8b0bf', { front: '#98a0b0' }); for (let k = 0; k < 3; k++) { R(723, 205 + k * 9, 24, 1, '#7a8290'); R(732, 207 + k * 9, 6, 2, '#5a6270') } R(724, 192, 10, 5, '#f4f1e8'); ITEMS.cactus(740, 199) });
    add(236, () => { shadow(584, 236, 8, 2); R(583, 176, 2, 60, '#3a3048'); R(578, 234, 12, 2, '#3a3048'); R(574, 168, 20, 10, '#f6e6c0'); R(574, 168, 20, 1, '#fff6dc'); R(574, 177, 20, 1, '#d8c498') });
    // 포탈
    add(392, () => portal(42, 392, '회의실', 'left', t));
    add(392, () => portal(726, 392, '휴게 공간', 'right', t));
  }
  // 섬 하나: 뒤쪽 책상, 칸막이 화단, 앞쪽 책상(자리마다 앉은 사람 정보 o로)
  function islandBack(I, occ, t) {
    const Y = I.Y, top = Y - 24;
    R(I.cx - HW * 2 - 3, top - 1, DW * 2 + 6, 18, '#6a4a2e');
    for (const dx of [-HW - 1, HW + 1]) {
      const x = I.cx + dx; R(x - HW, top, DW, 16, '#e2c49a'); R(x - HW, top, DW, 1, '#f2dcb8'); R(x + HW - 1, top, 1, 16, '#c8a47a');
    }
    for (const dx of [-HW - 1, HW + 1]) {
      const x = I.cx + dx, o = occ[dx] || {}, side = dx < 0 ? 1 : -1;
      keyboard(x - 2 * side, top + 5);
      papers(x - side * 28 - 6, top + 11, o.papers || 0);
      if (o.item) ITEMS[o.item]?.(x - side * 19 - 3, top + 12);
      monitorBack(x + side * 18, top + 17, o);
    }
  }
  function islandDivider(I) {
    const Y = I.Y;
    box(I.cx - HW * 2 - 4, Y - 8, DW * 2 + 8, 5, 9, '#8a6a4a', { front: '#7a5a3e', shadow: false });
    const leaf = ['#2f7a3e', '#3f9a4e', '#5cbc62'];
    for (let x = I.cx - HW * 2 + 2; x <= I.cx + HW * 2 - 2; x += 9) { const h = 3 + ((x * 7) % 4); ellipse(x, Y - 9 - h / 2, 5, 3 + h / 3, leaf[0]); ellipse(x - 1, Y - 10 - h / 2, 4, 2 + h / 3, leaf[1]); px(x - 2, Y - 11 - h / 2, leaf[2]) }
    for (const x of [I.cx - 40, I.cx + 12]) { px(x, Y - 13, '#f6d36a'); px(x + 20, Y - 12, '#f6a8c8') }
  }
  function islandFront(I, occ, t) {
    const Y = I.Y, top = Y + 6;
    shadow(I.cx + 3, top + 30, HW * 2 + 6, 3);
    box(I.cx - HW * 2 - 3, top, DW * 2 + 6, 16, 10, '#e2c49a', { front: '#c8a47a', shadow: false });
    R(I.cx - 1, top, 2, 16, '#c8a47a'); R(I.cx - 1, top + 16, 2, 10, '#a8845a');
    for (const dx of [-HW - 1, HW + 1]) {
      const x = I.cx + dx, o = occ[dx] || {}, side = dx < 0 ? -1 : 1;
      R(x - 8, top + 19, 16, 1, '#a8845a'); R(x - 3, top + 21, 6, 1, '#a8845a'); // 서랍 손잡이
      monitorFront(x + side * -20, top + 8, { ...o, t });
      keyboard(x, top + 10);
      papers(x + side * 17, top + 13, o.papers || 0);
      if (o.item) ITEMS[o.item]?.(x + side * 26 - 3, top + 14);
    }
  }
  function leadDesk(o, t) {
    const x = SEATS.lead.x, Y = SEATS.lead.Y, top = Y - 20;
    shadow(x + 3, Y + 14, 52, 3);
    box(x - 50, top, 100, 20, 12, '#8a5a36', { front: '#6a4026', shadow: false });
    R(x - 48, top + 22, 96, 1, '#5a3420');
    monitorFront(x + 24, top + 12, { ...o, t });
    keyboard(x + 2, top + 9);
    papers(x - 44, top + 16, o.papers || 0);
    if (o.item) ITEMS[o.item]?.(x - 28, top + 16);
    R(x - 18, top + 13, 18, 5, '#3a2a14'); R(x - 17, top + 14, 16, 3, '#f2c45c'); // 명패
    R(x + 40, top + 4, 2, 10, '#3a3048'); R(x + 36, top + 2, 10, 4, '#f2c45c'); // 스탠드
    ellipse(x - 40, top + 4, 5, 5, '#4f9a4e'); R(x - 43, top + 6, 6, 4, '#e8e2d6');
  }

  // ════════════════ 회의실 ════════════════
  const TABLE = { x: 384, y: 262, rx: 150, ry: 42, th: 10 };
  const edgeY = (dx, far) => TABLE.y + (far ? -1 : 1) * TABLE.ry * Math.sqrt(Math.max(0, 1 - (dx / TABLE.rx) ** 2));
  // 자리 여덟 개: 먼 쪽 셋(얼굴), 양 끝 둘(얼굴), 가까운 쪽 셋(등). 0번은 상석
  const MEET = [
    { dx: 0, far: 1 }, { dx: -96, far: 1 }, { dx: 96, far: 1 },
    { dx: -178, end: 1 }, { dx: 178, end: 1 },
    { dx: -96, near: 1 }, { dx: 96, near: 1 }, { dx: 0, near: 1 },
  ].map(m => ({ ...m, map: 'meet', x: TABLE.x + m.dx, y: m.end ? TABLE.y + 8 : edgeY(m.dx, m.far) }));
  const PRESENT = { map: 'meet', x: 258, y: 140 };

  function meetBg(st) {
    backWall(0, W, '#d6dce6', '#8fa0b8');
    // 큰 화면: 진행 단계와 회의록
    const sx = 254, sy = 12, sw = 260, sh = 66;
    R(sx - 4, sy - 4, sw + 8, sh + 8, '#2a2236'); R(sx - 3, sy - 3, sw + 6, sh + 6, '#4a4458');
    R(sx, sy, sw, sh, st.meeting ? '#1d3766' : '#232a40');
    const STAGES = st.stages || [], si = STAGES.indexOf(st.stage);
    for (let i = 0; i < STAGES.length; i++) {
      const bx = sx + 14 + i * 40, by = sy + 8;
      const col = i < si ? '#7bd389' : i === si ? '#f2c45c' : '#4a5270';
      R(bx, by, 28, 12, dk(col, .35)); R(bx + 1, by + 1, 26, 10, col); R(bx + 1, by + 1, 26, 2, lt(col, .4));
      if (i < STAGES.length - 1) R(bx + 28, by + 5, 12, 2, '#6a7398');
      if (i < si) { R(bx + 10, by + 6, 2, 2, '#1f5a2e'); R(bx + 12, by + 7, 2, 2, '#1f5a2e'); R(bx + 14, by + 4, 2, 3, '#1f5a2e'); R(bx + 16, by + 3, 2, 2, '#1f5a2e') }
    }
    const n = st.meeting ? Math.min(st.lines ?? 5, 7) : 0;
    if (st.meeting) { R(sx + 14, sy + 26, 90, 3, '#f2c45c'); for (let k = 0; k < n; k++) R(sx + 14, sy + 33 + k * 4, 80 + ((k * 53) % 140), 2, k === n - 1 ? '#ffffff' : '#9fc0ff') }
    else { R(sx + 14, sy + 30, 70, 2, '#5a6488'); R(sx + 14, sy + 36, 110, 2, '#4a5270') }
    // 화이트보드
    R(40, 16, 120, 60, '#5a5f68'); R(42, 18, 116, 56, '#f8f8fa'); R(42, 18, 116, 2, '#ffffff');
    R(50, 26, 40, 1, '#c33a3a'); R(50, 32, 70, 1, '#3a3a3a'); R(50, 38, 56, 1, '#3a3a3a');
    ellipse(124, 50, 14, 9, '#3d7fd6'); ellipse(124, 50, 13, 8, '#f8f8fa'); R(98, 50, 12, 1, '#3d7fd6'); R(50, 58, 34, 1, '#3a3a3a');
    R(44, 72, 112, 3, '#8a8f98'); R(60, 71, 8, 2, '#c33a3a'); R(72, 71, 8, 2, '#3d7fd6');
    plaque(200, 22, '회의실', 44);
    windowAt(580, 14, 96, 50, st.phase);
    clock(712, 32);
    floorCarpet(0, WALL, W, H - WALL, '#5d6c95');
    ovalRug(TABLE.x, TABLE.y + 14, 236, 86, '#4a5880');
  }
  function meetProps(add, st, t) {
    add(120, () => { box(606, 98, 100, 8, 20, '#8a5a36', { front: '#6a4026' }); for (let k = 0; k < 4; k++) R(616 + k * 22, 108, 1, 18, '#5a3420');
      for (let k = 0; k < 5; k++) { R(614 + k * 8, 88, 4, 11, '#8fd3ff'); R(614 + k * 8, 87, 4, 2, '#2a6a9a') } R(664, 90, 12, 10, '#3a3048'); R(666, 86, 8, 4, '#3a3048'); R(680, 94, 6, 5, '#ffffff'); R(688, 94, 6, 5, '#ffffff') });
    add(118, () => plant(26, 118, 1.4));
    add(118, () => plant(232, 112));
    add(118, () => plant(744, 118, 1.4));
    add(424, () => plant(30, 424, 1.4));
    add(392, () => portal(726, 392, '사무실', 'right', t));
  }
  function tableDraw() {
    const T = TABLE;
    shadow(T.x + 4, T.y + T.th + 6, T.rx + 4, T.ry + 4, .2);
    ellipse(T.x, T.y + T.th, T.rx + 1, T.ry + 1, '#3a2414');
    ellipse(T.x, T.y + T.th, T.rx, T.ry, '#6a4026');
    ellipse(T.x, T.y, T.rx + 1, T.ry + 1, '#3a2414');
    ellipse(T.x, T.y, T.rx, T.ry, '#a06a3e');
    ellipse(T.x, T.y - 1, T.rx - 3, T.ry - 2, '#b47a48');
    ellipse(T.x - 8, T.y - 6, T.rx - 40, T.ry - 18, '#c08a54');
    for (let k = -3; k <= 3; k++) R(T.x - T.rx * .7, T.y + k * 9, T.rx * 1.4, 1, 'rgba(90,50,20,.18)');
    // 가운데: 화분과 회의 탁상 마이크
    ellipse(T.x, T.y - 2, 12, 5, '#3a3048'); ellipse(T.x, T.y - 3, 11, 4, '#e8e2d6');
    ellipse(T.x - 4, T.y - 10, 5, 5, '#3f9a4e'); ellipse(T.x + 4, T.y - 11, 5, 5, '#4fae5a'); ellipse(T.x, T.y - 15, 4, 4, '#5cbc62'); px(T.x + 2, T.y - 16, '#f6d36a');
    // 자리마다: 노트북 또는 서류, 물컵
    for (const m of MEET) {
      if (m.end) continue;
      const x = m.x, y = m.far ? m.y + 10 : m.y - 14;
      if (m.far) { R(x - 8, y - 1, 16, 2, '#3a3d4a'); R(x - 7, y - 8, 14, 7, '#2a2d3a'); R(x - 6, y - 7, 12, 5, '#5a7ab8'); R(x + 11, y - 4, 3, 5, '#bfe6ff') }
      else { R(x - 7, y, 14, 8, '#f4f1e8'); R(x - 6, y + 2, 10, 1, '#b8b2a0'); R(x - 6, y + 4, 8, 1, '#b8b2a0'); R(x + 10, y, 3, 5, '#bfe6ff') }
    }
    for (const m of MEET) if (m.end) { const x = TABLE.x + Math.sign(m.dx) * (TABLE.rx - 16); R(x - 5, TABLE.y - 4, 10, 7, '#f4f1e8'); R(x - 4, TABLE.y - 2, 7, 1, '#b8b2a0') }
  }

  // ════════════════ 휴게 공간 ════════════════
  const REST = [
    { x: 408, y: 156, pose: 'sofa' }, { x: 450, y: 156, pose: 'sofa' }, { x: 492, y: 156, pose: 'sofa' },
    { x: 112, y: 254, pose: 'stool' }, { x: 168, y: 254, pose: 'stool' },
    { x: 72, y: 170, pose: 'stand', cup: 1 }, { x: 524, y: 262, pose: 'beanbag' }, { x: 346, y: 236, pose: 'armchair' },
    { x: 584, y: 172, pose: 'stand', cup: 1 }, { x: 420, y: 372, pose: 'massage' },
  ].map(r => ({ ...r, map: 'lounge' }));

  function loungeBg(st) {
    // 탕비실 벽(타일), 라운지 벽, 화장실 벽
    backWall(0, 300, '#e8eef0', '#9ab8c0');
    for (let y = 40; y < 70; y += 6) for (let x = 4; x < 296; x += 8) { R(x + ((y / 6) % 2) * 4, y, 7, 5, '#f8fbfb'); R(x + ((y / 6) % 2) * 4, y + 5, 7, 1, '#c8d6da') }
    box(12, 8, 200, 3, 24, '#f1ece4', { front: '#e4ddd0', shadow: false });
    for (let k = 0; k < 5; k++) { R(12 + k * 40, 12, 1, 23, '#c8c0b0'); R(12 + k * 40 + 16, 26, 8, 1, '#8a8090') }
    backWall(300, 300, '#f3e2cf', '#c49a7a');
    backWall(600, 168, '#dfe9ec', '#9ab0b8');
    // 라운지 벽: TV, 액자, 무드등
    R(392, 14, 116, 60, '#1a1624'); R(394, 16, 112, 56, '#2a3a5a');
    g.fillStyle = '#3d5a8a'; for (let k = 0; k < 56; k++) g.fillRect(394, 16 + k, Math.round(112 * (.25 + .2 * Math.sin(k / 9))), 1);
    R(398, 20, 40, 3, '#9fd0ff'); R(398, 60, 60, 2, '#f2c45c'); R(444, 74, 12, 3, '#1a1624');
    frame(320, 22, 34, 26, '#f2cc8f', '#e07a5f'); frame(530, 20, 28, 34, '#81b29a', '#f4f1de');
    plaque(258, 18, '탕비실', 44);
    plaque(337, 56, '휴게 공간', 58);
    // 화장실 문
    R(660, 14, 60, 13, '#3a3048'); R(661, 15, 58, 11, '#ffffff'); text('화장실', 690, 16, '#3a3048', 8);
    for (const [dx, c, sign] of [[626, '#4a78c8', 'm'], [710, '#d0567a', 'w']]) {
      R(dx - 3, 32, 48, 64, '#5a4f6a'); R(dx - 1, 34, 44, 62, '#f1ece4');
      R(dx + 1, 36, 40, 60, dk(c, .05)); R(dx + 1, 36, 40, 2, lt(c, .3)); R(dx + 1, 36, 2, 60, lt(c, .15));
      R(dx + 34, 64, 3, 6, '#f2c45c');
      ellipse(dx + 21, 46, 3, 3, '#ffffff');
      if (sign === 'm') { R(dx + 17, 50, 8, 10, '#ffffff'); R(dx + 18, 60, 2, 8, '#ffffff'); R(dx + 22, 60, 2, 8, '#ffffff') }
      else { R(dx + 18, 50, 6, 4, '#ffffff'); R(dx + 16, 54, 10, 7, '#ffffff'); R(dx + 18, 61, 2, 7, '#ffffff'); R(dx + 22, 61, 2, 7, '#ffffff') }
    }
    // 바닥
    floorTile(0, WALL, 300, H - WALL, '#f2efe8', '#e2ddd2');
    floorWood(300, WALL, 300, H - WALL, '#c89a6a');
    floorTile(600, WALL, 168, H - WALL, '#e4eef2', '#d4e2e8', 12);
    rug(332, 186, 236, 100, '#7a5c8a', '#b898c8');
    rug(470, 352, 100, 58, '#e8a35a', '#f6d0a0');
    // 공간 사이 낮은 벽
    for (const x of [298, 598]) { R(x, WALL, 4, 70, '#4a3f5a'); R(x + 1, WALL, 1, 70, '#6a5f7a'); R(x, WALL + 70, 4, 4, '#2a2236') }
  }
  function loungeProps(add, st, t) {
    // 조리대와 가전
    add(130, () => {
      box(12, 94, 204, 14, 28, '#f4f1ec', { front: '#8fa6b0', shadow: false });
      for (let k = 0; k < 5; k++) { R(13 + k * 40, 110, 1, 26, '#7a909a'); R(26 + k * 40, 116, 8, 2, '#e4ecf0') }
      // 커피 머신
      R(22, 68, 24, 32, '#2a2632'); R(23, 69, 22, 30, '#3a3644'); R(26, 72, 16, 6, '#5a5668'); px(28, 74, '#7bd389'); px(31, 74, '#f2c45c');
      R(30, 84, 8, 4, '#1a1820'); R(31, 92, 6, 6, '#ffffff'); R(32, 93, 4, 2, '#6a3a1a');
      // 전자레인지
      R(58, 78, 34, 22, '#3a3644'); R(59, 79, 32, 20, '#d6d8de'); R(61, 81, 21, 16, '#2a3040'); R(62, 82, 6, 3, 'rgba(255,255,255,.3)'); R(85, 82, 4, 1, '#3a3644'); R(85, 85, 4, 1, '#3a3644'); R(85, 89, 4, 6, '#9aa0aa');
      // 싱크대
      R(110, 96, 34, 9, '#9aa6b0'); R(112, 97, 30, 7, '#c8d2d8'); R(125, 82, 2, 14, '#9aa6b0'); R(125, 82, 9, 2, '#9aa6b0');
      // 주전자, 컵, 과일 바구니
      R(156, 88, 9, 10, '#e8e8ee'); R(157, 86, 7, 2, '#3a3644'); R(165, 90, 2, 4, '#e8e8ee');
      for (let k = 0; k < 4; k++) { R(172 + k * 7, 92, 5, 6, ['#e05a4a', '#3d7fd6', '#f2c45c', '#7bd389'][k]); R(172 + k * 7, 92, 5, 1, '#ffffff') }
      ellipse(204, 96, 9, 4, '#a87a4a'); ellipse(200, 92, 3, 3, '#e05a4a'); ellipse(206, 91, 3, 3, '#f2c45c'); ellipse(210, 93, 3, 3, '#7bd389');
    });
    // 냉장고와 정수기
    add(140, () => { shadow(242, 140, 18, 4); box(224, 44, 36, 8, 90, '#e8ecf0', { front: '#d8dee4', shadow: false }); R(224, 84, 36, 1, '#a8b0b8'); R(254, 60, 2, 18, '#8a929a'); R(254, 90, 2, 30, '#8a929a'); R(230, 64, 6, 5, '#f2c45c'); R(238, 68, 5, 6, '#7bd389'); R(231, 94, 7, 5, '#e07a9a') });
    add(138, () => { shadow(280, 138, 10, 3); box(270, 84, 20, 6, 48, '#f4f6fa', { front: '#e4e8ee', shadow: false }); R(273, 68, 14, 16, '#9fd8ff'); R(274, 68, 12, 3, '#c8ecff'); R(274, 102, 4, 3, '#3d7fd6'); R(282, 102, 4, 3, '#e05a4a'); R(273, 108, 14, 2, '#8a929a') });
    // 아일랜드 식탁
    add(236, () => {
      shadow(142, 240, 70, 5);
      box(76, 206, 132, 16, 18, '#f1ece4', { front: '#7a5a3e', shadow: false });
      R(90, 208, 10, 6, '#ffffff'); R(91, 209, 8, 2, '#7a4a20'); R(120, 210, 14, 7, '#e05a4a'); R(121, 211, 12, 1, '#f08a7a'); R(176, 208, 12, 8, '#f4f1e8'); ellipse(152, 212, 6, 3, '#f6d36a');
    });
    // 소파(벽 앞, 얼굴이 보이게)
    add(120, () => sofaBack(450, 156, '#5d7fb0'));
    add(178, () => sofaFront(450, 156, '#5d7fb0'));
    // 탁자
    add(214, () => { shadow(452, 216, 40, 4); box(414, 196, 76, 12, 8, '#f1ece4', { front: '#d9d2c6', shadow: false }); R(424, 198, 6, 5, '#ffffff'); R(425, 199, 4, 2, '#8a5a36'); R(446, 199, 16, 6, '#e07a9a'); R(470, 198, 12, 7, '#f2c45c'); R(471, 199, 10, 1, '#fff0b0') });
    // 안락의자
    add(222, () => armBack(346, 236, '#e8a35a'));
    add(250, () => armFront(346, 236, '#e8a35a'));
    // 빈백
    add(270, () => beanFront(524, 262, '#7bd389'));
    add(266, () => beanFront(566, 270, '#f08aa8', true));
    // 자판기 둘
    add(140, () => {
      for (const [x, c] of [[530, '#c0393b'], [566, '#3d7fd6']]) {
        shadow(x + 15, 140, 16, 3);
        box(x, 50, 30, 8, 82, c, { front: lt(c, .12), shadow: false });
        R(x + 3, 62, 18, 40, '#1a2a3a'); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { const cc = ['#f2c45c', '#7bd389', '#ffffff', '#e07a9a'][(r + k + (x > 540)) % 4]; R(x + 5 + k * 6, 65 + r * 12, 4, 8, cc); R(x + 5 + k * 6, 65 + r * 12, 4, 2, lt(cc, .4)) }
        R(x + 23, 66, 4, 18, '#2a2a2a'); R(x + 4, 112, 22, 8, '#1a1010');
      }
    });
    add(286, () => bookshelf(314, 238, 26, 34, '#a87a4a'));
    add(150, () => plant(366, 150, 1.4));
    add(150, () => plant(282, 158));
    // 화장실 앞: 세면대, 손 소독제, 휴지통
    add(130, () => { box(610, 100, 40, 10, 22, '#f4f6fa', { front: '#dce4ea', shadow: false }); ellipse(630, 104, 12, 3, '#c8d6de'); R(629, 92, 2, 10, '#9aa6b0'); R(629, 92, 6, 2, '#9aa6b0'); R(612, 40 + 50, 0, 0, '#000') });
    add(126, () => { R(700, 108, 8, 12, '#ffffff'); R(701, 110, 6, 6, '#8fd3c1'); R(703, 104, 2, 4, '#3a3048') });
    add(150, () => { shadow(752, 150, 9, 3); R(744, 130, 16, 20, '#8a929a'); R(743, 128, 18, 3, '#6a727a') });
    add(424, () => plant(740, 424, 1.4));
    add(424, () => plant(250, 424));
    // 탕비실 아래: 간식 선반과 둥근 식탁
    add(262, () => { box(10, 196, 34, 8, 58, '#a87a4a', { front: '#8a5e36' });
      for (let r = 0; r < 3; r++) { R(12, 206 + r * 18, 30, 2, '#6a4a2e'); for (let k = 0; k < 4; k++) { const c = ['#e05a4a', '#f2c45c', '#3d7fd6', '#7bd389', '#e07a9a'][(r + k) % 5]; R(13 + k * 7, 196 + r * 18 + 10 - (k % 2) * 2, 6, 8 + (k % 2) * 2, c); R(13 + k * 7, 196 + r * 18 + 10 - (k % 2) * 2, 6, 1, lt(c, .4)) } } });
    add(356, () => { shadow(150, 360, 30, 5); R(148, 336, 4, 22, '#6a6a7a'); R(138, 356, 24, 3, '#5a5a6a'); ellipse(150, 330, 30, 11, '#5a4a3a'); ellipse(150, 329, 29, 10, '#f1ece4'); ellipse(147, 327, 18, 5, '#ffffff');
      R(136, 324, 6, 5, '#ffffff'); R(137, 325, 4, 2, '#6a3a1a'); R(152, 325, 14, 6, '#f2c45c'); R(153, 326, 12, 1, '#fff0b0') });
    for (const [sx, sy] of [[108, 336], [192, 336], [150, 366]]) add(sy + 6, () => { shadow(sx + 1, sy + 8, 9, 3); R(sx - 1, sy, 2, 8, '#6a6a7a'); ellipse(sx, sy, 9, 4, '#3a3048'); ellipse(sx, sy - 1, 8, 3, '#7bd389') });
    // 라운지 아래: 안마 의자, 보드게임 탁자, 스탠드
    add(350, () => armBack(420, 372, '#5a4a6a'));
    add(388, () => { armFront(420, 372, '#5a4a6a'); R(404, 392, 32, 6, '#3a2e48'); R(406, 393, 28, 2, '#7a6a8a'); px(430, 380, '#7bd389') });
    add(386, () => { shadow(520, 386, 26, 4); box(496, 366, 48, 12, 8, '#8a5a36', { front: '#6a4026', shadow: false });
      R(504, 368, 12, 8, '#f4f1e8'); for (let k = 0; k < 4; k++) px(506 + k * 3, 371, ['#e05a4a', '#3d7fd6', '#f2c45c', '#7bd389'][k]); R(522, 368, 8, 6, '#c0504d'); R(532, 370, 6, 4, '#ffffff') });
    for (const [cx, cy, c] of [[480, 396, '#f08aa8'], [560, 396, '#8fd3c1']]) add(cy + 4, () => { shadow(cx + 1, cy + 4, 12, 3); ellipse(cx, cy, 12, 5, dk(c, .3)); ellipse(cx, cy - 1, 11, 4, c); ellipse(cx - 2, cy - 2, 6, 2, lt(c, .3)) });
    add(330, () => { shadow(576, 330, 8, 2); R(575, 268, 2, 62, '#3a3048'); R(570, 328, 12, 2, '#3a3048'); R(566, 258, 20, 12, '#f6e6c0'); R(566, 258, 20, 1, '#fff6dc'); R(566, 269, 20, 1, '#d8c498') });
    // 화장실 앞: 거울과 긴 의자
    add(140, () => { R(612, 72, 36, 22, '#8a929a'); R(613, 73, 34, 20, '#cfe6f0'); R(616, 76, 8, 2, '#ffffff'); R(616, 80, 4, 2, '#ffffff') });
    add(300, () => { shadow(690, 300, 34, 4); box(656, 280, 68, 10, 8, '#b88a5a', { front: '#9a6e44', shadow: false }); R(660, 298, 3, 4, '#5a3a22'); R(716, 298, 3, 4, '#5a3a22') });
    add(330, () => { R(624, 296, 12, 24, '#3a3048'); R(625, 297, 10, 22, '#5a6a8a'); R(627, 286, 2, 12, '#e05a4a'); R(631, 288, 2, 10, '#3d7fd6') });
    add(392, () => portal(42, 392, '사무실', 'left', t));
  }
  function sofaBack(cx, y, c) {
    const C = ramp(c);
    shadow(cx + 2, y + 24, 76, 5);
    R(cx - 72, y - 34, 144, 28, C.o); R(cx - 71, y - 33, 142, 26, C.b); R(cx - 71, y - 33, 142, 3, C.l);
    for (const dx of [-42, 0, 42]) { R(cx + dx - 20, y - 30, 40, 20, C.l); R(cx + dx - 20, y - 30, 40, 2, C.h); R(cx + dx + 19, y - 30, 1, 20, C.s) }
    R(cx - 66, y - 28, 12, 10, '#f2c45c'); R(cx + 54, y - 28, 12, 10, '#f08aa8'); // 쿠션
  }
  function sofaFront(cx, y, c) {
    const C = ramp(c);
    R(cx - 72, y - 4, 144, 26, C.o);
    R(cx - 71, y - 3, 142, 8, C.l); for (const dx of [-42, 0, 42]) { R(cx + dx - 20, y - 3, 40, 1, C.h); R(cx + dx + 20, y - 3, 1, 8, C.s) }
    R(cx - 71, y + 5, 142, 16, C.b); R(cx - 71, y + 5, 142, 1, C.s); R(cx - 71, y + 20, 142, 1, C.s);
    for (const sx of [-74, 62]) { R(cx + sx, y - 22, 12, 44, C.o); R(cx + sx + 1, y - 21, 10, 42, C.b); R(cx + sx + 1, y - 21, 10, 3, C.l); R(cx + sx + 1, y - 21, 1, 42, C.l) }
    R(cx - 68, y + 21, 4, 3, '#3a2a1a'); R(cx + 64, y + 21, 4, 3, '#3a2a1a');
  }
  function armBack(cx, y, c) { const C = ramp(c); shadow(cx + 2, y + 22, 26, 4); R(cx - 22, y - 34, 44, 28, C.o); R(cx - 21, y - 33, 42, 26, C.b); R(cx - 19, y - 31, 38, 3, C.l) }
  function armFront(cx, y, c) {
    const C = ramp(c);
    R(cx - 22, y - 4, 44, 24, C.o); R(cx - 21, y - 3, 42, 7, C.l); R(cx - 21, y + 4, 42, 15, C.b); R(cx - 21, y + 4, 42, 1, C.s);
    for (const sx of [-24, 14]) { R(cx + sx, y - 20, 10, 40, C.o); R(cx + sx + 1, y - 19, 8, 38, C.b); R(cx + sx + 1, y - 19, 8, 3, C.l) }
    R(cx - 18, y + 19, 3, 4, '#5a3a22'); R(cx + 15, y + 19, 3, 4, '#5a3a22');
  }
  function beanFront(cx, y, c, empty) {
    const C = ramp(c);
    shadow(cx + 2, y + 12, 22, 5);
    if (empty) { ellipse(cx, y - 2, 18, 14, C.o); ellipse(cx, y - 3, 17, 13, C.b); ellipse(cx - 4, y - 7, 10, 7, C.l); return }
    ellipse(cx, y + 4, 22, 10, C.o); ellipse(cx, y + 3, 21, 9, C.b); ellipse(cx - 6, y, 12, 4, C.l);
  }
  function stool(x, y) { shadow(x + 1, y + 16, 9, 3); R(x - 1, y + 2, 2, 14, '#8a8f98'); R(x - 7, y + 14, 14, 2, '#6a6f78'); ellipse(x, y, 10, 4, '#3a3048'); ellipse(x, y - 1, 9, 3, '#e07a5f') }

  // ════════════════ 맵과 포탈 ════════════════
  const MAPS = { meet: { name: '회의실' }, office: { name: '사무실' }, lounge: { name: '휴게 공간' } };
  const PORTALS = {
    office: [{ to: 'meet', x: 42, y: 392 }, { to: 'lounge', x: 726, y: 392 }],
    meet: [{ to: 'office', x: 726, y: 392 }],
    lounge: [{ to: 'office', x: 42, y: 392 }],
  };

  // ── 사람 그리기 ──
  const spr = (id, o) => Chars.sprite(id, o);
  // 윗몸만 그린다(앉은 자리). 그림 파일 캐릭터는 두 배 크기라 원본에서 두 배로 잘라 온다
  function upper(id, x, top, rows, o) { const sp = spr(id, o), k = sp.width / 40; g.drawImage(sp, 0, 0, 40 * k, rows * k, Math.round(x - 20), Math.round(top), 40, rows) }
  function cupAt(x, y) { R(x, y, 5, 6, '#3a3048'); R(x + 1, y + 1, 3, 4, '#ffffff'); R(x + 1, y + 1, 3, 1, '#6a3a1a'); px(x + 2, y - 2, 'rgba(255,255,255,.7)'); px(x + 3, y - 4, 'rgba(255,255,255,.5)') }

  // 배경(벽, 바닥, 붙박이)은 바뀔 때만 다시 그려 둔다
  const BG = new Map();
  function bg(ctx, map, st, fn) {
    const key = [map, ctx.canvas.width, st.phase, st.stage, st.meeting, st.lines].join('|');
    let cv = BG.get(key);
    if (!cv) {
      if (BG.size > 8) BG.clear();
      cv = document.createElement('canvas'); cv.width = ctx.canvas.width; cv.height = ctx.canvas.height;
      const gg = cv.getContext('2d'); gg.setTransform(ctx.getTransform()); gg.imageSmoothingEnabled = false;
      const keep = g; g = gg; fn(st); g = keep;
      BG.set(key, cv);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, 0); ctx.restore();
  }

  // 전체 장면
  // st: { phase, stage, stages, meeting, lines }
  // people: [{ id, map, seat?: 'r1'…'lead', meet?: 0…7, present?: true, rest?: 0…8, x?, y?, step?, back?, talk?, blink?, cup?, state, color, papers, item }]
  function render(ctx, map, st = {}, people = [], t = 0) {
    g = ctx; g.imageSmoothingEnabled = false;
    st = { phase: '낮', stage: '대기', ...st };
    const items = [], tags = [];
    const add = (y, f) => items.push({ y, f });
    const here = people.filter(p => (p.map || placeMap(p)) === map);
    const look = p => ({ talk: p.talk, blink: p.blink });

    if (map === 'office') {
      bg(ctx, map, st, officeBg); officeProps(add, st, t);
      for (const I of ISLANDS) {
        const occBack = {}, occFront = {};
        for (const [k, s] of Object.entries(SEATS)) if (s.isl === ISLANDS.indexOf(I)) {
          const p = here.find(q => q.seat === k);
          const o = p ? { state: p.state, color: p.color, papers: p.papers, item: p.item } : (st.desks && st.desks[k]) || {};
          (s.face === 'front' ? occBack : occFront)[s.dx] = o;
          if (s.face === 'front') {
            const top = I.Y - 24;
            add(I.Y - 60, () => p ? chairBehind(s.x, top - 30) : chairBehind(s.x, top - 12, '#33364a', 26, 14));
            if (p) { add(I.Y - 59, () => upper(p.id, s.x, top - 40, 40, look(p))); tags.push({ id: p.id, x: s.x, y: top - 38 }) }
          } else {
            const ctop = I.Y + 28;
            if (p) { add(I.Y + 40, () => upper(p.id, s.x, I.Y - 10, 48, { back: true })); tags.push({ id: p.id, x: s.x, y: ctop + 32, below: 1, hy: I.Y - 8 }) }
            add(I.Y + 41, () => chairFront(s.x, ctop));
          }
        }
        add(I.Y - 8, () => islandBack(I, occBack, t));
        add(I.Y - 2, () => islandDivider(I));
        add(I.Y + 22, () => islandFront(I, occFront, t));
      }
      const L = SEATS.lead, lp = here.find(q => q.seat === 'lead');
      add(150, () => chairBehind(L.x, L.Y - 70, '#3a2e3a', 34, 40));
      if (lp) { add(151, () => upper(lp.id, L.x, L.Y - 20 - 40, 40, look(lp))); tags.push({ id: lp.id, x: L.x, y: L.Y - 58 }) }
      add(L.Y + 6, () => leadDesk(lp ? { state: lp.state, color: lp.color, papers: lp.papers, item: lp.item } : (st.desks && st.desks.lead) || {}, t));
    }
    if (map === 'meet') {
      bg(ctx, map, st, meetBg); meetProps(add, st, t);
      add(TABLE.y, () => tableDraw());
      MEET.forEach((m, i) => {
        const p = here.find(q => q.meet === i);
        if (m.far) {
          add(m.y - 30, () => chairBehind(m.x, m.y - 44, '#3a4466'));
          if (p) { add(m.y - 29, () => upper(p.id, m.x, m.y - 40, 42, look(p))); tags.push({ id: p.id, x: m.x, y: m.y - 38 }) }
        } else if (m.end) {
          add(m.y - 30, () => chairBehind(m.x, m.y - 40, '#3a4466'));
          if (p) { add(m.y - 2, () => upper(p.id, m.x, m.y - 44, 46, look(p))); tags.push({ id: p.id, x: m.x, y: m.y - 42 }) }
          add(m.y + 1, () => chairSeatFront(m.x, m.y, '#3a4466'));
        } else {
          if (p) { add(m.y + 10, () => upper(p.id, m.x, m.y - 30, 48, { back: true })); tags.push({ id: p.id, x: m.x, y: m.y + 42, below: 1, hy: m.y - 28 }) }
          add(m.y + 11, () => chairFront(m.x, m.y + 10, '#3a4466'));
        }
      });
      const pp = here.find(q => q.present);
      if (pp) { add(PRESENT.y, () => Chars.draw(g, pp.id, PRESENT.x, PRESENT.y, { talk: pp.talk })); tags.push({ id: pp.id, x: PRESENT.x, y: PRESENT.y - 52 }) }
    }
    if (map === 'lounge') {
      bg(ctx, map, st, loungeBg); loungeProps(add, st, t);
      REST.forEach((r, i) => {
        const p = here.find(q => q.rest === i);
        if (r.pose === 'stool') { add(r.y + 1, () => stool(r.x, r.y + 14)); if (p) { add(r.y, () => upper(p.id, r.x, r.y - 34, 50, { back: true })); tags.push({ id: p.id, x: r.x, y: r.y + 32, below: 1, hy: r.y - 32 }) } }
        if (!p) return;
        if (r.pose === 'sofa' || r.pose === 'armchair') { add(r.pose === 'sofa' ? 121 : 223, () => upper(p.id, r.x, r.y - 48, 46, look(p))); tags.push({ id: p.id, x: r.x, y: r.y - 46 }) }
        if (r.pose === 'massage') { add(351, () => upper(p.id, r.x, r.y - 48, 46, look(p))); tags.push({ id: p.id, x: r.x, y: r.y - 46 }) }
        if (r.pose === 'beanbag') { add(r.y - 1, () => upper(p.id, r.x, r.y - 36, 44, look(p))); tags.push({ id: p.id, x: r.x, y: r.y - 34 }) }
        if (r.pose === 'stand') { add(r.y, () => { Chars.draw(g, p.id, r.x, r.y, look(p)); if (r.cup) cupAt(r.x + 8, r.y - 15) }); tags.push({ id: p.id, x: r.x, y: r.y - 52 }) }
      });
    }
    // 걷는 사람
    for (const p of here) if (p.x !== undefined && p.seat === undefined && p.meet === undefined && p.rest === undefined && !p.present) {
      add(p.y, () => { shadow(p.x, p.y, 9, 3, .25); Chars.draw(g, p.id, p.x, p.y, { step: p.step, back: p.back, dir: p.dir, bob: p.bob, ...look(p) }); if (p.cup && !p.back && !p.dir) cupAt(p.x + 8, p.y - 15) });
      tags.push({ id: p.id, x: p.x, y: p.y - 52 });
    }
    items.sort((a, b) => a.y - b.y).forEach(i => i.f());
    for (const tg of tags) { tg.hy ??= tg.y; tg.map = map }
    return tags;
  }
  function placeMap(p) {
    if (p.seat !== undefined) return 'office';
    if (p.meet !== undefined || p.present) return 'meet';
    if (p.rest !== undefined) return 'lounge';
    return 'office';
  }

  window.Office = { W, H, WALL, MAPS, PORTALS, SEATS, MEET, PRESENT, REST, TABLE, ISLANDS, render, placeMap, clearCache: () => BG.clear() };
})();
