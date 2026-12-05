// 스토리기획팀 사무실 장면(도트, 768×432). 작성: 시스템 구축 담당(과장 한도윤)
// 위에서 비스듬히 내려다보는 시점. 가운데 업무 공간, 왼쪽 회의실과 휴게실, 오른쪽 탕비실과 화장실.
// Office.background(g, s): 벽, 바닥, 붙박이 집기. Office.deskBack / deskFront: 자리마다 파티션과 책상(사람은 그 사이에 그린다).
(function () {
  const W = 768, H = 432;

  // ── 색 ──
  const hx = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] };
  const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const A = hx(a), B = hx(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)) };
  const dk = (c, t = .25) => mix(c, '#1a1424', t), lt = (c, t = .25) => mix(c, '#ffffff', t);
  // 바탕 한 색으로 테두리, 그늘, 바탕, 밝은 면, 반사광
  const ramp = c => ({ o: mix(c, '#140c18', .62), s: dk(c, .2), b: c, l: lt(c, .18), h: lt(c, .45) });

  let g = null;
  const R = (x, y, w, h, c) => { if (!c) return; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) };
  const px = (x, y, c) => R(x, y, 1, 1, c);
  // 윗면(w×d)과 앞면(w×h)이 있는 상자. 테두리 1칸.
  function box(x, y, w, d, h, c, o = {}) {
    const C = typeof c === 'string' ? ramp(c) : c;
    const F = o.front ? (typeof o.front === 'string' ? ramp(o.front) : o.front) : C;
    if (o.shadow !== false) R(x + 2, y + d + h, w, 3, 'rgba(20,12,30,.22)');
    R(x - 1, y - 1, w + 2, d + h + 2, C.o);
    R(x, y, w, d, C.l); R(x, y, w, 1, C.h); R(x, y + d - 1, w, 1, C.b);
    R(x, y + d, w, h, F.b); R(x, y + d, w, 1, F.s); R(x, y + d + h - 1, w, 1, F.s);
    R(x + w - 1, y + d, 1, h, F.s);
  }
  // 둥근 그림자
  function shadow(cx, cy, rx, ry, a = .22) {
    g.fillStyle = `rgba(20,12,30,${a})`;
    for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(1 - (y / (ry + .5)) ** 2)); g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1) }
  }
  function ellipse(cx, cy, rx, ry, c) {
    g.fillStyle = c;
    for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + .5)) ** 2))); g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1) }
  }
  function text(s, x, y, c, size = 8, align = 'center') {
    g.font = `${size}px Galmuri9, Galmuri11, "Apple SD Gothic Neo", sans-serif`; g.textAlign = align; g.textBaseline = 'top';
    g.fillStyle = c; g.fillText(s, x, y);
  }

  // ── 배치(좌표) ──
  const WALL = 88;               // 뒷벽 아래 끝(바닥 시작)
  const LX = 200, RX = 560;      // 세로 벽(두께 8): 왼쪽 열 | 업무 공간 | 오른쪽 열
  const MID = 276;               // 왼쪽·오른쪽 열을 나누는 가로 벽 윗면, 앞면은 282~340
  const LOW = 340;               // 휴게실·화장실 바닥 시작
  // 자리: x는 책상 가운데, y는 책상 앞 모서리(책상 윗면 y-18~y, 앞면 y~y+12)
  const SEATS = {
    lead: { x: 384, y: 150, wide: 1 },
    r1: { x: 258, y: 222 }, r2: { x: 326, y: 222 }, r3: { x: 442, y: 222 }, r4: { x: 510, y: 222 },
    r5: { x: 258, y: 330 }, s1: { x: 326, y: 330 }, i1: { x: 442, y: 330, small: 1 }, i2: { x: 510, y: 330, small: 1 },
  };
  // 회의실 자리: 탁자 뒤에 앉는다(얼굴이 보이게). 팀장은 화면 옆에 선다.
  const TABLE = { x: 110, y: 214 };
  const MEET = [
    { x: 22, y: 190, stand: 1 },
    { x: 58, y: 197 }, { x: 84, y: 197 }, { x: 110, y: 197 }, { x: 136, y: 197 }, { x: 162, y: 197 },
    { x: 71, y: 162, back: 1 }, { x: 149, y: 162, back: 1 },
  ];
  // 쉬는 자리: 대기 중인 직원이 가 있는 곳
  const REST = [
    { x: 70, y: 362, sofa: 1, room: '휴게실' }, { x: 104, y: 362, sofa: 1, room: '휴게실' }, { x: 138, y: 362, sofa: 1, room: '휴게실' },
    { x: 612, y: 150, room: '탕비실', cup: 1 }, { x: 684, y: 214, room: '탕비실', cup: 1 }, { x: 650, y: 230, room: '탕비실', cup: 1 },
    { x: 176, y: 414, room: '휴게실', cup: 1 }, { x: 726, y: 214, room: '탕비실', cup: 1 },
  ];
  // 걷는 길: 복도와 문
  const DOORS = { meet: { x: 204, y: 252 }, lounge: { x: 204, y: 398 }, pantry: { x: 564, y: 252 }, toilet: { x: 564, y: 398 } };

  // ── 바닥 ──
  function floorCarpet(x, y, w, h, a, b) {
    R(x, y, w, h, a);
    for (let j = y; j < y + h; j += 24) for (let i = x; i < x + w; i += 24) {
      const alt = ((i - x) / 24 + (j - y) / 24) % 2 === 1;
      if (alt) R(i, j, Math.min(24, x + w - i), Math.min(24, y + h - j), b);
      // 카펫 결: 성긴 점
      for (let k = 0; k < 6; k++) px(i + ((k * 7 + j) % 23), j + ((k * 11 + i) % 23), alt ? dk(b, .06) : lt(a, .05));
    }
    for (let j = y; j < y + h; j += 24) R(x, j, w, 1, dk(a, .1));
    for (let i = x; i < x + w; i += 24) R(i, y, 1, h, dk(a, .1));
  }
  function floorWood(x, y, w, h, base) {
    const C = ramp(base);
    R(x, y, w, h, C.b);
    for (let j = y, r = 0; j < y + h; j += 8, r++) {
      R(x, j, w, 1, C.s);
      for (let i = x - ((r * 23) % 56); i < x + w; i += 56) { if (i > x) R(i, j, 1, 8, C.s); R(Math.max(x, i + 2), j + 1, 18, 1, C.l) }
      for (let k = 0; k < w; k += 37) px(x + ((k + r * 13) % w), j + 4, dk(base, .1));
    }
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

  // ── 벽 ──
  function backWall(x, w, wallC, lowC) {
    R(x, 0, w, 6, '#2a2236'); R(x, 6, w, 2, '#4a3f5a');                // 천장 끝
    R(x, 8, w, WALL - 8, wallC);
    for (let i = x; i < x + w; i += 4) px(i + ((i >> 2) % 3), 12 + ((i * 7) % 60), lt(wallC, .12)); // 벽지 결
    R(x, WALL - 26, w, 18, lowC); R(x, WALL - 26, w, 2, lt(lowC, .3)); R(x, WALL - 9, w, 1, dk(lowC, .2)); // 징두리 판
    for (let i = x + 10; i < x + w; i += 20) R(i, WALL - 23, 1, 13, dk(lowC, .12));
    R(x, WALL - 8, w, 8, dk(lowC, .35)); R(x, WALL - 8, w, 1, lt(lowC, .1)); // 걸레받이
  }
  // 가로 벽: 윗면(6)과 앞면(58)
  function midWall(x, w, faceC, doorGaps = []) {
    R(x, MID, w, 6, '#4a3f5a'); R(x, MID, w, 1, '#6a5f7a');
    R(x, MID + 6, w, LOW - MID - 6, faceC);
    for (let i = x; i < x + w; i += 4) px(i + ((i >> 2) % 3), MID + 12 + ((i * 7) % 40), lt(faceC, .1));
    R(x, LOW - 8, w, 8, dk(faceC, .4)); R(x, LOW - 8, w, 1, lt(faceC, .05));
    R(x, LOW, w, 3, 'rgba(20,12,30,.18)');
  }
  // 세로 벽: 위에서 본 두께 8, 문 자리는 비운다
  function sideWall(x, y0, y1, gaps, glass) {
    let y = y0;
    const seg = (a, b) => {
      if (b <= a) return;
      if (glass) {
        R(x, a, 8, b - a, '#5a6a8a'); R(x + 2, a, 4, b - a, 'rgba(190,225,255,.55)'); R(x + 3, a, 1, b - a, 'rgba(255,255,255,.7)');
        for (let k = a + 30; k < b; k += 40) R(x, k, 8, 2, '#5a6a8a');
      } else { R(x, a, 8, b - a, '#4a3f5a'); R(x + 1, a, 1, b - a, '#6a5f7a'); R(x + 7, a, 1, b - a, '#2a2236') }
    };
    for (const [a, b] of gaps) { seg(y, a); R(x, a, 8, 2, '#2a2236'); R(x, b - 2, 8, 2, '#2a2236'); y = b }
    seg(y, y1);
  }

  // ── 창문, 시계, 액자 ──
  function windowAt(x, y, w, h, phase) {
    const sky = phase === '낮' ? ['#8ccdf2', '#cdeeff', '#ffffff'] : phase === '저녁' ? ['#f2875a', '#ffc98a', '#ffe7b0'] : ['#141c42', '#283368', '#c9d2ff'];
    R(x - 3, y - 3, w + 6, h + 6, '#5a4f6a'); R(x - 2, y - 2, w + 4, h + 4, '#f1ece4');
    R(x, y, w, h, sky[0]); R(x, y, w, Math.round(h * .45), sky[1]);
    // 바깥 풍경: 건물 실루엣
    const bld = phase === '밤' ? '#1e2448' : phase === '저녁' ? '#a85a5a' : '#9fb6cf';
    for (let i = 0; i < w; i += 9) { const bh = 8 + ((i * 7) % 13); R(x + i, y + h - bh, 8, bh, bld); if (phase === '밤') for (let k = 2; k < bh - 2; k += 4) px(x + i + 2 + (k % 3), y + h - bh + k, '#f6e08a') }
    if (phase === '낮') { R(x + 8, y + 8, 12, 3, '#ffffffcc'); R(x + 12, y + 6, 8, 2, '#ffffffcc') }
    if (phase === '밤') { px(x + 6, y + 5, '#fff'); px(x + w - 9, y + 9, '#fff'); R(x + w - 16, y + 6, 4, 4, '#f4f0c8') }
    // 창살과 블라인드
    R(x + Math.floor(w / 2) - 1, y, 2, h, '#f1ece4'); R(x, y + Math.floor(h / 2), w, 2, '#f1ece4');
    R(x - 2, y - 2, w + 4, 8, '#e9e3d8'); for (let k = 0; k < 4; k++) R(x - 2, y - 2 + k * 2, w + 4, 1, '#d6cfc2');
    R(x - 4, y + h + 2, w + 8, 3, '#d9d2c6'); R(x - 4, y + h + 5, w + 8, 1, '#a89f92'); // 창턱
    g.fillStyle = 'rgba(255,255,255,.18)'; for (let k = 0; k < h; k++) g.fillRect(x + w - 10 - Math.floor(k / 2), y + k, 3, 1);
  }
  function clock(x, y) {
    ellipse(x, y, 8, 8, '#3a3048'); ellipse(x, y, 7, 7, '#fbf8f0'); ellipse(x, y, 6, 6, '#ffffff');
    R(x, y - 5, 1, 5, '#2a2236'); R(x, y, 4, 1, '#c33a3a'); px(x, y, '#2a2236');
    for (const [a, b] of [[0, -6], [6, 0], [0, 5], [-6, 0]]) px(x + a, y + b, '#8a8098');
  }
  function poster(x, y, w, h, c1, c2) {
    R(x - 1, y - 1, w + 2, h + 2, '#3a3048'); R(x, y, w, h, c1); R(x + 3, y + 3, w - 6, h * .55, c2);
    R(x + 3, y + h * .7, w - 6, 2, lt(c1, .5)); R(x + 3, y + h * .7 + 4, w - 10, 2, lt(c1, .35));
  }
  function plant(x, y, big) {
    // (x, y)는 화분 바닥 가운데
    const s = big ? 1.4 : 1;
    shadow(x + 2, y + 1, 10 * s, 3);
    box(x - 7 * s, y - 14 * s, 14 * s, 3, 11 * s, '#c46a3e', { shadow: false });
    R(x - 6 * s, y - 13 * s, 12 * s, 2, '#5a3a22');
    const leaf = ['#2f7a3e', '#3f9a4e', '#5cbc62', '#8ad67a'];
    const pts = big ? [[-10, -40, 9], [8, -44, 9], [-2, -54, 9], [-14, -26, 7], [12, -28, 7], [0, -32, 9]] : [[-7, -28, 6], [6, -30, 6], [0, -38, 6], [-1, -22, 6]];
    for (const [dx, dy, r] of pts) {
      ellipse(x + dx, y + dy + 1, r, r - 1, leaf[0]); ellipse(x + dx, y + dy, r - 1, r - 2, leaf[1]);
      ellipse(x + dx - 1, y + dy - 1, r - 3, r - 4, leaf[2]); px(x + dx - 2, y + dy - 3, leaf[3]); px(x + dx - 1, y + dy - 3, leaf[3]);
    }
    R(x - 1, y - 18 * s, 2, 6 * s, '#3a5a2a');
  }

  // ── 회의실 ──
  function meetingRoom(st) {
    backWall(0, LX, '#c9d4e0', '#8fa0b8');
    // 큰 화면: 진행 단계
    const sx = 26, sy = 14, sw = 148, sh = 50;
    R(sx - 3, sy - 3, sw + 6, sh + 6, '#2a2236'); R(sx - 2, sy - 2, sw + 4, sh + 4, '#4a4458');
    R(sx, sy, sw, sh, st.meeting ? '#1d3766' : '#232a40');
    const STAGES = st.stages || [];
    const si = STAGES.indexOf(st.stage);
    for (let i = 0; i < STAGES.length; i++) {
      const bx = sx + 8 + i * 23, by = sy + 9;
      const col = i < si ? '#7bd389' : i === si ? '#f2c45c' : '#4a5270';
      R(bx, by, 16, 12, dk(col, .35)); R(bx + 1, by + 1, 14, 10, col); R(bx + 1, by + 1, 14, 2, lt(col, .4));
      if (i < STAGES.length - 1) R(bx + 16, by + 5, 7, 2, '#6a7398');
      if (i < si) { R(bx + 4, by + 6, 2, 2, '#1f5a2e'); R(bx + 6, by + 7, 2, 2, '#1f5a2e'); R(bx + 8, by + 4, 2, 3, '#1f5a2e'); R(bx + 10, by + 3, 2, 2, '#1f5a2e') }
    }
    if (st.meeting) { R(sx + 8, sy + 28, 70, 3, '#f2c45c'); R(sx + 8, sy + 34, 120, 2, '#9fc0ff'); R(sx + 8, sy + 39, 96, 2, '#9fc0ff'); R(sx + 8, sy + 44, 108, 2, '#9fc0ff') }
    else { R(sx + 8, sy + 30, 60, 2, '#5a6488'); R(sx + 8, sy + 36, 90, 2, '#4a5270') }
    R(sx + sw / 2 - 10, sy + sh + 3, 20, 3, '#2a2236');
    floorCarpet(0, WALL, LX, MID - WALL, '#5d6c95', '#56648b');
    // 탁자와 의자
    const T = TABLE;
    for (const m of MEET) if (!m.stand) chairBack(m.x, m.y, '#3a4466');
    shadow(T.x + 3, T.y + 22, 82, 8);
    box(T.x - 70, T.y - 6, 140, 26, 10, '#a06a3e', { front: '#7a4a2a', shadow: false });
    R(T.x - 68, T.y - 4, 136, 2, '#c8905a');
    // 탁자 위: 노트북, 서류, 물병
    for (const dx of [-59, -33, -7, 19, 45]) { R(T.x + dx, T.y + 4, 14, 9, '#3a3d4a'); R(T.x + dx + 1, T.y + 5, 12, 7, '#5a7ab8'); R(T.x + dx + 1, T.y + 5, 12, 1, '#8ab0e8') }
    R(T.x - 66, T.y + 8, 10, 7, '#f4f1e8'); R(T.x + 60, T.y + 6, 3, 8, '#8fd3ff'); R(T.x + 60, T.y + 5, 3, 1, '#2a6a9a');
    plant(186, MID - 2);
    R(8, 104, 30, 50, '#3a3048'); R(9, 105, 28, 48, '#f4f6fa'); R(9, 105, 28, 2, '#ffffff'); R(12, 112, 18, 1, '#c33a3a'); R(12, 118, 14, 1, '#3a6ac3'); R(12, 124, 20, 1, '#3a3a3a'); R(12, 130, 10, 1, '#3a3a3a'); // 이동식 화이트보드
    R(11, 154, 2, 14, '#8a8f98'); R(33, 154, 2, 14, '#8a8f98'); R(8, 167, 8, 2, '#5a5f68'); R(30, 167, 8, 2, '#5a5f68');
  }
  function chairBack(x, y, c) {
    const C = ramp(c);
    R(x - 11, y - 28, 22, 16, C.o); R(x - 10, y - 27, 20, 14, C.b); R(x - 10, y - 27, 20, 2, C.l);
    for (let k = x - 8; k < x + 9; k += 3) R(k, y - 24, 1, 10, C.s);
  }

  // ── 업무 공간 ──
  function officeArea(st) {
    backWall(LX + 8, RX - LX - 8, '#efe6d6', '#b89a76');
    windowAt(262, 12, 70, 52, st.phase); windowAt(350, 12, 68, 52, st.phase); windowAt(436, 12, 70, 52, st.phase);
    clock(530, 30);
    // 팀 현판
    R(212, 14, 46, 18, '#3a3048'); R(213, 15, 44, 16, '#f2c45c'); R(213, 15, 44, 2, '#ffe29a'); R(213, 29, 44, 2, '#c89a30');
    text('스토리기획팀', 235, 18, '#3a2a10', 8);
    floorCarpet(LX + 8, WALL, RX - LX - 8, H - WALL, '#8d97ad', '#858fa5');
    // 가운데 통로 깔개
    R(372, WALL, 24, H - WALL, '#7a849c'); for (let y = WALL; y < H; y += 6) R(372, y, 24, 1, '#717b92'); R(372, WALL, 1, H - WALL, '#6a7389'); R(395, WALL, 1, H - WALL, '#6a7389');
    // 책장(뒷벽 왼쪽)
    bookshelf(214, 40, 40, 58);
    // 서류 캐비닛(뒷벽 오른쪽)
    cabinet(508, 66, 44, 30);
    plant(548, 120, true);
    // 복합기(오른쪽 아래)
    printer(522, 404);
    plant(222, 420);
    R(216, 260, 4, 0, '#000');
  }
  function bookshelf(x, y, w, h) {
    shadow(x + w / 2 + 2, y + h + 14, w / 2 + 2, 3);
    box(x, y, w, 6, h + 8, '#7a4e2e', { front: '#6a4026', shadow: false });
    const cols = ['#c0504d', '#3d7fd6', '#f2c45c', '#4f8a3c', '#7a5cb0', '#e2dccb', '#d08a2a', '#2a9d8f'];
    for (let s = 0; s < 4; s++) {
      const sy = y + 9 + s * 15; R(x + 2, sy, w - 4, 12, '#3a2414');
      for (let b = 0, bx = x + 3; bx < x + w - 5; b++) { const bw = 3 + ((b + s) % 2), bh = 8 + ((b * 3 + s) % 4); const c = cols[(b * 3 + s * 2) % cols.length]; R(bx, sy + 12 - bh, bw, bh, c); R(bx, sy + 12 - bh, bw, 1, lt(c, .35)); bx += bw + ((b + s) % 5 === 0 ? 2 : 0) }
      R(x + 2, sy + 12, w - 4, 2, '#8a5a36');
    }
  }
  function cabinet(x, y, w, h) {
    box(x, y, w, 6, h, '#a8b0bf', { front: '#98a0b0' });
    for (let k = 0; k < 3; k++) { R(x + 3, y + 9 + k * 9, w - 6, 1, '#7a8290'); R(x + w / 2 - 3, y + 11 + k * 9, 6, 2, '#5a6270') }
    R(x + 6, y + 1, 10, 4, '#f4f1e8'); R(x + 20, y + 2, 8, 3, '#e2dccb'); // 위에 놓인 서류
  }
  function printer(x, y) {
    shadow(x + 18, y + 2, 20, 4);
    box(x, y - 30, 36, 14, 18, '#e6e8ee', { front: '#d4d8e0', shadow: false });
    R(x + 4, y - 28, 28, 3, '#3a3d4a'); R(x + 22, y - 24, 8, 4, '#2a3a5a'); px(x + 24, y - 23, '#7bd389'); px(x + 27, y - 23, '#f2c45c');
    R(x + 6, y - 13, 24, 2, '#8a8f98'); R(x + 8, y - 34, 18, 5, '#ffffff'); R(x + 8, y - 34, 18, 1, '#d6d6de');
  }

  // 자리: 뒤쪽(파티션, 의자 등받이)
  function deskBack(seat, o = {}) {
    const s = SEATS[seat] || seat, x = s.x, y = s.y;
    if (s.wide) {
      // 팀장 자리: 높은 등받이 의자
      const C = ramp('#3a2e3a');
      R(x - 13, y - 48, 26, 30, C.o); R(x - 12, y - 47, 24, 28, C.b); R(x - 12, y - 47, 24, 3, C.l); R(x - 8, y - 43, 16, 20, C.s);
      return;
    }
    const pw = s.small ? 58 : 64, fab = s.small ? '#8a9a86' : '#7e8ea8';
    // 파티션: 알루미늄 테두리 + 천
    R(x - pw / 2 - 1, y - 45, pw + 2, 28, '#3a3048');
    R(x - pw / 2, y - 44, pw, 26, fab);
    for (let k = 0; k < pw; k += 2) for (let j = 0; j < 24; j += 3) px(x - pw / 2 + k + (j % 2), y - 42 + j, dk(fab, .07));
    R(x - pw / 2, y - 44, pw, 3, '#dfe4ec'); R(x - pw / 2, y - 44, pw, 1, '#ffffff');
    R(x - pw / 2, y - 44, 2, 26, '#c9ced8'); R(x + pw / 2 - 2, y - 44, 2, 26, '#c9ced8');
    // 파티션에 붙인 메모와 사진
    const notes = o.notes ?? ((x * 7 + y) % 3);
    if (notes > 0) { R(x - pw / 2 + 6, y - 38, 7, 7, '#fff3a0'); R(x - pw / 2 + 7, y - 36, 5, 1, '#b8a040') }
    if (notes > 1) { R(x - pw / 2 + 16, y - 39, 8, 6, '#ffffff'); R(x - pw / 2 + 17, y - 38, 6, 4, '#8ac0e8'); R(x - pw / 2 + 17, y - 36, 6, 2, '#6aa860') }
    chairBack(x, y + 2, '#33364a'); // 비어 있어도 의자는 둔다
  }
  // 자리: 앞쪽(책상, 모니터, 키보드, 서류). 사람을 그린 뒤에 그린다.
  function deskFront(seat, o = {}) {
    const s = SEATS[seat] || seat, x = s.x, y = s.y, t = o.t || 0;
    const w = s.wide ? 100 : s.small ? 56 : 64;
    const wood = s.wide ? '#8a5a36' : '#d4b088', front = s.wide ? '#6a4026' : '#b89068';
    shadow(x + 3, y + 14, w / 2 + 2, 3);
    box(x - w / 2, y - 18, w, 18, 12, wood, { front, shadow: false });
    R(x - w / 2 + 2, y + 2, w - 4, 1, dk(front, .15));
    // 모니터(비스듬히): 화면 색이 상태
    const mx = x + (s.wide ? 22 : 12), my = y - 38;
    const on = o.state && o.state !== '대기';
    R(mx - 1, my - 1, 22, 17, '#1a1624'); R(mx, my, 20, 15, '#2c2a3a');
    const sc = on ? o.color || '#7ab0f0' : '#3a3f55';
    R(mx + 2, my + 2, 16, 11, sc);
    if (on) { R(mx + 3, my + 3 + (t % 3), 9, 1, 'rgba(255,255,255,.7)'); R(mx + 3, my + 7, 12, 1, 'rgba(255,255,255,.45)'); R(mx + 3, my + 10, 7, 1, 'rgba(255,255,255,.45)') }
    else R(mx + 3, my + 3, 4, 2, 'rgba(255,255,255,.12)');
    R(mx + 8, my + 15, 4, 4, '#2c2a3a'); R(mx + 5, my + 18, 10, 2, '#1a1624');
    // 키보드와 마우스
    R(x - 11, y - 11, 20, 6, '#2a2836'); R(x - 10, y - 10, 18, 4, '#e8e8ee'); for (let k = 0; k < 18; k += 2) px(x - 10 + k, y - 9, '#b8b8c6');
    R(x + 12, y - 9, 3, 4, '#e8e8ee'); px(x + 13, y - 9, '#9a9aa8');
    // 서류 더미: 마친 작업 수
    const n = Math.min(o.papers || 0, 10);
    for (let i = 0; i < n; i++) { R(x - w / 2 + 4, y - 9 - i * 2, 12, 2, i % 2 ? '#f4f1e8' : '#e2dccb'); px(x - w / 2 + 4, y - 9 - i * 2, '#c8c2b0') }
    // 개인 소품
    if (o.item) ITEMS[o.item]?.(x - w / 2 + (n ? 20 : 6), y - 8);
    if (s.wide) {
      R(x - 34, y - 7, 18, 5, '#3a2a14'); R(x - 33, y - 6, 16, 3, '#f2c45c'); // 명패
      R(x - 44, y - 12, 6, 7, '#f4f1e8'); R(x - 43, y - 13, 4, 2, '#c8a46a'); // 결재판
    }
  }
  // 직원마다 다른 책상 소품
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

  // ── 휴게실 ──
  function lounge() {
    midWall(0, LX, '#d9c7b4');
    poster(36, 290, 28, 22, '#e07a5f', '#f2cc8f'); poster(140, 292, 24, 20, '#3d405b', '#81b29a');
    floorWood(0, LOW, LX, H - LOW, '#c89a6a');
    // 러그
    R(48, 384, 112, 42, '#7a5c8a'); R(50, 386, 108, 38, '#9a7aaa'); for (let i = 54; i < 156; i += 8) R(i, 388, 4, 34, '#a888b8');
    // 자판기
    shadow(26, 414, 18, 4);
    box(8, 300, 36, 8, 104, '#c0393b', { front: '#d84a4a', shadow: false });
    R(12, 314, 22, 50, '#1a2a3a'); for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) { const c = ['#f2c45c', '#7bd389', '#3d7fd6', '#e07a9a'][(r + k) % 4]; R(14 + k * 5, 317 + r * 12, 4, 8, c); R(14 + k * 5, 317 + r * 12, 4, 2, lt(c, .4)) }
    R(12, 314, 22, 50, 'rgba(255,255,255,.08)'); R(36, 318, 5, 22, '#2a2a2a'); for (let k = 0; k < 4; k++) px(38, 321 + k * 4, '#f2c45c');
    R(14, 376, 24, 10, '#2a1a1a'); R(16, 378, 20, 6, '#1a1010');
    // 소파
    sofa(104, 362);
    // 탁자
    shadow(106, 412, 26, 4);
    box(80, 398, 52, 12, 6, '#f1ece4', { front: '#d9d2c6', shadow: false });
    R(88, 400, 6, 5, '#ffffff'); R(89, 401, 4, 3, '#8a5a36'); R(110, 401, 12, 6, '#e05a4a'); R(111, 402, 10, 1, '#f08a7a'); // 커피, 과자
    plant(186, 428, true);
  }
  function sofa(cx, seatY) {
    const C = ramp('#5d7fb0');
    shadow(cx + 2, seatY + 30, 62, 5);
    // 등받이
    R(cx - 58, seatY - 30, 116, 24, C.o); R(cx - 57, seatY - 29, 114, 22, C.b); R(cx - 57, seatY - 29, 114, 3, C.l);
    for (const dx of [-38, 0, 38]) { R(cx + dx - 17, seatY - 26, 34, 17, C.l); R(cx + dx - 17, seatY - 26, 34, 2, C.h); R(cx + dx + 16, seatY - 26, 1, 17, C.s) }
  }
  function sofaFront(cx, seatY) {
    const C = ramp('#5d7fb0');
    // 앉는 면과 앞면, 팔걸이
    R(cx - 58, seatY - 8, 116, 30, C.o);
    R(cx - 57, seatY - 7, 114, 12, C.l); for (const dx of [-38, 0, 38]) { R(cx + dx - 17, seatY - 7, 34, 1, C.h); R(cx + dx + 17, seatY - 7, 1, 12, C.s) }
    R(cx - 57, seatY + 5, 114, 16, C.b); R(cx - 57, seatY + 5, 114, 1, C.s); R(cx - 57, seatY + 20, 114, 1, C.s);
    for (const sx of [-58, 48]) { R(cx + sx, seatY - 20, 10, 42, C.o); R(cx + sx + 1, seatY - 19, 8, 40, C.b); R(cx + sx + 1, seatY - 19, 8, 3, C.l); R(cx + sx + 1, seatY - 19, 1, 40, C.l) }
    R(cx - 54, seatY + 21, 4, 3, '#3a2a1a'); R(cx + 50, seatY + 21, 4, 3, '#3a2a1a');
  }

  // ── 탕비실 ──
  function pantry() {
    backWall(RX + 8, W - RX - 8, '#e8eef0', '#9ab8c0');
    // 타일 벽(조리대 뒤)
    for (let y = 36; y < 72; y += 6) for (let x = RX + 8; x < 720; x += 8) { R(x + ((y / 6) % 2) * 4, y, 7, 5, '#f8fbfb'); R(x + ((y / 6) % 2) * 4, y + 5, 7, 1, '#c8d6da') }
    // 위 수납장
    box(600, 8, 116, 3, 24, '#f1ece4', { front: '#e4ddd0', shadow: false });
    for (let k = 0; k < 4; k++) { R(600 + k * 29, 12, 1, 23, '#c8c0b0'); R(600 + k * 29 + 12, 26, 6, 1, '#8a8090') }
    floorTile(RX + 8, WALL, W - RX - 8, MID - WALL, '#f2efe8', '#e2ddd2');
    // 조리대
    box(596, 72, 128, 16, 34, '#f4f1ec', { front: '#8fa6b0', shadow: false });
    R(596, 72, 128, 2, '#ffffff');
    for (let k = 0; k < 4; k++) { R(597 + k * 32, 90, 1, 32, '#7a909a'); R(610 + k * 32, 100, 6, 2, '#e4ecf0') }
    R(596, 88, 128, 2, '#d8dee2');
    // 커피 머신
    R(604, 46, 22, 32, '#2a2632'); R(605, 47, 20, 30, '#3a3644'); R(608, 50, 14, 6, '#5a5668'); px(610, 52, '#7bd389'); px(613, 52, '#f2c45c');
    R(611, 62, 8, 4, '#1a1820'); R(612, 70, 6, 6, '#ffffff'); R(613, 71, 4, 2, '#6a3a1a');
    // 전자레인지
    R(636, 56, 32, 20, '#3a3644'); R(637, 57, 30, 18, '#d6d8de'); R(639, 59, 20, 14, '#2a3040'); R(640, 60, 6, 3, 'rgba(255,255,255,.3)'); R(661, 60, 4, 1, '#3a3644'); R(661, 63, 4, 1, '#3a3644'); R(661, 67, 4, 5, '#9aa0aa');
    // 싱크대
    R(676, 76, 30, 8, '#9aa6b0'); R(678, 77, 26, 6, '#c8d2d8'); R(689, 64, 2, 12, '#9aa6b0'); R(689, 64, 8, 2, '#9aa6b0');
    // 컵과 주전자
    R(710, 68, 6, 8, '#e05a4a'); R(711, 66, 4, 2, '#3a3644'); R(670, 70, 4, 6, '#ffffff'); R(670, 70, 4, 1, '#3d7fd6');
    // 냉장고
    shadow(748, 128, 18, 4);
    box(730, 34, 34, 8, 86, '#e8ecf0', { front: '#d8dee4', shadow: false });
    R(730, 72, 34, 1, '#a8b0b8'); R(758, 50, 2, 16, '#8a929a'); R(758, 78, 2, 26, '#8a929a');
    R(736, 54, 6, 5, '#f2c45c'); R(744, 58, 5, 6, '#7bd389'); R(737, 82, 7, 5, '#e07a9a'); // 자석 메모
    // 정수기
    shadow(582, 128, 10, 3);
    box(572, 74, 20, 6, 48, '#f4f6fa', { front: '#e4e8ee', shadow: false });
    R(575, 58, 14, 16, '#9fd8ff'); R(576, 58, 12, 3, '#c8ecff'); R(577, 64, 2, 8, '#e4f6ff');
    R(576, 92, 4, 3, '#3d7fd6'); R(584, 92, 4, 3, '#e05a4a'); R(575, 98, 14, 2, '#8a929a');
    // 작은 탁자와 의자
    shadow(686, 236, 20, 4);
    R(684, 214, 4, 20, '#6a6a7a'); R(676, 232, 20, 3, '#5a5a6a');
    ellipse(686, 206, 22, 8, '#5a4a3a'); ellipse(686, 205, 21, 7, '#c8a07a'); ellipse(683, 203, 14, 3, '#dab48e');
    R(678, 200, 6, 6, '#ffffff'); R(679, 201, 4, 2, '#7a4a20');
    for (const sx of [652, 720]) { shadow(sx + 1, 236, 9, 3); R(sx - 1, 222, 2, 12, '#6a6a7a'); ellipse(sx, 220, 9, 4, '#3a3048'); ellipse(sx, 219, 8, 3, '#e07a5f'); }
    plant(752, MID - 2);
  }

  // ── 화장실 ──
  function toilet() {
    midWall(RX + 8, W - RX - 8, '#d6e2e6');
    // 안내판
    R(642, 286, 44, 12, '#3a3048'); R(643, 287, 42, 10, '#ffffff'); text('화장실', 664, 288, '#3a3048', 8);
    // 문 두 개
    for (const [dx, c, sign] of [[598, '#4a78c8', 'm'], [690, '#d0567a', 'w']]) {
      R(dx - 2, 300, 44, 40, '#5a4f6a'); R(dx, 302, 40, 38, '#f1ece4');
      R(dx + 2, 304, 36, 36, dk(c, .05)); R(dx + 2, 304, 36, 2, lt(c, .3)); R(dx + 2, 304, 2, 36, lt(c, .15));
      R(dx + 32, 322, 3, 5, '#f2c45c');
      // 사람 그림
      ellipse(dx + 20, 311, 3, 3, '#ffffff');
      if (sign === 'm') { R(dx + 16, 315, 8, 10, '#ffffff'); R(dx + 17, 325, 2, 8, '#ffffff'); R(dx + 21, 325, 2, 8, '#ffffff') }
      else { R(dx + 17, 315, 6, 4, '#ffffff'); R(dx + 15, 319, 10, 7, '#ffffff'); R(dx + 17, 326, 2, 7, '#ffffff'); R(dx + 21, 326, 2, 7, '#ffffff') }
    }
    floorTile(RX + 8, LOW, W - RX - 8, H - LOW, '#e4eef2', '#d4e2e8', 12);
    // 손 소독제, 휴지통, 화분
    R(652, 318, 8, 12, '#ffffff'); R(653, 320, 6, 6, '#8fd3c1'); R(655, 314, 2, 4, '#3a3048');
    shadow(742, 428, 9, 3); R(734, 408, 16, 20, '#8a929a'); R(733, 406, 18, 3, '#6a727a');
    plant(584, 430);
    // 비상구 표시
    R(600, 352, 0, 0, '#000');
  }

  // 전체 배경
  function background(ctx, st = {}) {
    g = ctx; g.imageSmoothingEnabled = false;
    st = { phase: '낮', stage: '대기', meeting: null, ...st };
    meetingRoom(st); officeArea(st); lounge(); pantry(); toilet();
    // 세로 벽(문 자리 비움)
    sideWall(LX, WALL, MID, [[228, 268]], true);
    sideWall(LX, MID, H, [[372, 418]]);
    sideWall(RX, WALL, MID, [[228, 268]]);
    sideWall(RX, MID, H, [[372, 418]]);
    // 바깥 벽
    R(0, WALL, 4, H - WALL, '#4a3f5a'); R(W - 4, WALL, 4, H - WALL, '#4a3f5a');
    // 방 이름 표찰(문 옆 벽)
    for (const [x, y, s] of [[180, 72, '회의실'], [178, 300, '휴게실'], [742, 16, '탕비실']]) { R(x - 18, y, 36, 11, '#3a3048'); R(x - 17, y + 1, 34, 9, '#f6f1e6'); text(s, x, y + 1, '#3a3048', 8) }
  }
  // 회의실 탁자 앞쪽 의자(사람보다 앞에 그린다)
  function meetFront() { for (const m of MEET) if (m.front) { const C = ramp('#3a4466'); R(m.x - 11, m.y - 8, 22, 12, C.o); R(m.x - 10, m.y - 7, 20, 10, C.b); R(m.x - 10, m.y - 7, 20, 2, C.l) } }

  window.Office = {
    W, H, SEATS, MEET, REST, DOORS, TABLE, WALL, LX, RX, MID, LOW,
    background, deskBack: (c, s, o) => { g = c; deskBack(s, o) }, deskFront: (c, s, o) => { g = c; deskFront(s, o) },
    sofaFront: c => { g = c; sofaFront(104, 362) }, meetFront: c => { g = c; meetFront() },
    tableFront: c => { g = c; const T = TABLE; box(T.x - 70, T.y - 6, 140, 26, 10, '#a06a3e', { front: '#7a4a2a', shadow: false }); R(T.x - 68, T.y - 4, 136, 2, '#c8905a'); for (const dx of [-59, -33, -7, 19, 45]) { R(T.x + dx, T.y + 4, 14, 9, '#3a3d4a'); R(T.x + dx + 1, T.y + 5, 12, 7, '#5a7ab8'); R(T.x + dx + 1, T.y + 5, 12, 1, '#8ab0e8') } },
  };
})();
