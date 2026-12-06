// 스토리기획팀 상황판 장면(맵 한 장 768×432). 작성: 시스템구축팀 과장
// 맵 여섯 개(층 구조는 부장이 준 미니맵, 2026-12-06 새 그림): 윗줄 공용 로비 - 사무실 - 회의실, 가운데 줄 비서실(로비 아래) - 탕비실(사무실 아래), 아랫줄 부장실(비서실 아래).
// 맵 사이는 문마다 있는 포탈로 오간다(로비↔사무실, 사무실↔회의실, 로비↔비서실, 사무실↔탕비실, 비서실↔부장실, 비서실↔탕비실).
// 맵마다 바탕 그림 한 장(maps/<맵>.webp, 1536×864)을 깔고, 사람보다 앞에 오는 집기(책상, 의자 등받이, 탁자)는
// 같은 그림에서 오려 낸 조각(maps/<맵>-fg.png, 위치는 maps/pieces.js)을 앞뒤 순서에 맞춰 덧그린다. 조각은 system/maps.py가 만든다.
// 아래 자리와 길의 좌표는 원본 그림(1672×941) 기준으로 적고, 불러올 때 장면 단위로 바꾼다.
// Office.render(g, map, st, people, t): 바탕, 조각, 사람을 앞뒤 순서대로 그리고 이름표 자리를 돌려준다.
(function () {
  const W = 768, H = 432, K = W / 1672;
  const I = v => Math.round(v * K * 10) / 10;

  // ── 그리기 도구 ──
  let g = null;
  const R = (x, y, w, h, c) => { if (!c || w <= 0 || h <= 0) return; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) };
  const px = (x, y, c) => R(x, y, 1, 1, c);
  function ellipse(cx, cy, rx, ry, c) {
    g.fillStyle = c;
    for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + .5)) ** 2))); g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1) }
  }
  const shadow = (cx, cy, rx, ry, a = .22) => ellipse(cx, cy, rx, ry, `rgba(20,12,30,${a})`);
  function text(s, x, y, c, size = 8, align = 'center') {
    g.font = `${size}px Galmuri9, Galmuri11, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`; g.textAlign = align; g.textBaseline = 'top';
    g.fillStyle = c; g.fillText(s, x, y);
  }
  // 포탈 안내판. sy는 판의 위끝
  function portalSign(x, sy, label, dir) {
    const w = Math.max(48, label.length * 9 + 22), sx = x - w / 2;
    R(x - 1, sy + 12, 2, 10, '#6a4a2e');
    R(sx - 1, sy - 1, w + 2, 14, '#3a3048'); R(sx, sy, w, 12, '#fdf6e6'); R(sx, sy, w, 1, '#ffffff');
    text(dir === 'left' ? `◀ ${label}` : dir === 'up' ? `▲ ${label}` : dir === 'down' ? `▼ ${label}` : `${label} ▶`, x, sy + 2, '#3a3048', 8);
  }
  // 승강기 층 표시판 글자: 검은 판 가운데에 밝은 주황 글자(승강기 표시등 색)와 옅은 빛
  function floorText(x, y) {
    g.font = `9px Galmuri9, Galmuri11, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.shadowColor = 'rgba(255,170,60,.85)'; g.shadowBlur = 3; g.fillStyle = '#ffc24a'; g.fillText(FLOOR, x, y + .5); g.restore();
  }
  // 화장실 문 표지판(남자 파랑, 여자 빨강). x는 문 가운데, y는 판의 위끝(장면 단위)
  function wcSign(x, y, female) {
    const w = '#ffffff';
    R(x - 7, y - 1, 14, 16, '#3a2a1e'); R(x - 6, y, 12, 14, female ? '#d2475a' : '#3a6fd0');
    R(x - 1, y + 2, 2, 2, w);
    if (female) { R(x - 2, y + 5, 4, 1, w); R(x - 3, y + 6, 6, 2, w); R(x - 4, y + 8, 8, 2, w) } else R(x - 2, y + 5, 4, 5, w);
    R(x - 2, y + 10, 1, 2, w); R(x + 1, y + 10, 1, 2, w);
  }
  // 윗몸만 그린다(앉은 자리). 그림 파일 캐릭터는 두 배 크기라 원본에서 두 배로 잘라 온다
  function upper(id, x, top, rows, o) { const sp = Chars.sprite(id, o), k = sp.width / 40; g.drawImage(sp, 0, 0, 40 * k, rows * k, Math.round(x - 20), Math.round(top), 40, rows) }
  function cupAt(x, y) { R(x, y, 5, 6, '#3a3048'); R(x + 1, y + 1, 3, 4, '#ffffff'); R(x + 1, y + 1, 3, 1, '#6a3a1a'); px(x + 2, y - 2, 'rgba(255,255,255,.7)'); px(x + 3, y - 4, 'rgba(255,255,255,.5)') }

  // ── 그림 ──
  const MAPS = { meet: { name: '회의실' }, office: { name: '사무실' }, lounge: { name: '탕비실' }, boss: { name: '부장실' }, secretary: { name: '비서실' }, lobby: { name: '공용 로비' } };
  const ART = {};
  for (const m of Object.keys(MAPS)) {
    const pieces = (window.MAP_PIECES || {})[m] || [], a = ART[m] = { bg: new Image(), fg: pieces.length ? new Image() : null, pieces, ready: false };
    let left = a.fg ? 2 : 1;
    const done = () => { if (--left === 0) { a.ready = true; BG.clear() } };
    a.bg.onload = done; a.bg.src = `maps/${m}.webp`;
    if (a.fg) { a.fg.onload = done; a.fg.src = `maps/${m}-fg.png` }
  }

  // 앉은 그림(sprites/sit-<자세>.png, 칸 크기와 기준점은 sprites/sit.js). 그림이 없는 직원은 선 그림의 윗몸만 그린다
  // 면접 지원자 앉은 그림은 sprites/applicants-sit-front.png와 applicants-sit.js(앞모습만). 화면의 지원자 아이디는 Chars.ALIAS로 그림 아이디로 바꾼다
  const SITI = {}, APPSITI = {};
  for (const pose of ['front', 'back', 'left', 'right']) { const im = new Image(); im.onload = () => { SITI[pose] = im }; im.src = `sprites/sit-${pose}.png` }
  { const im = new Image(); im.onload = () => { APPSITI.front = im }; im.src = 'sprites/applicants-sit-front.png' }
  const sitInfo = (id, pose) => {
    const M = window.SIT, i = M ? M.ids.indexOf(id) : -1; if (i >= 0 && SITI[pose]) return { i, m: M[pose], im: SITI[pose] };
    const A = window.APPSIT, aid = Chars.ALIAS[id] || id, j = A ? A.ids.indexOf(aid) : -1; return j >= 0 && A[pose] && APPSITI[pose] ? { i: j, m: A[pose], im: APPSITI[pose] } : null;
  };
  // 회의실 양 끝 자리: 방석 높이(y632) 아래에서 탁자와 겹치는 곳(다리)은 그리지 않는다
  function tableClip() {
    g.beginPath(); g.rect(0, 0, W, H);
    const half = y => { let r = 333 * Math.sqrt(Math.max(0, 1 - ((y - 599) / 82) ** 2)); if (y >= 640 && y < 718) r = Math.max(r, 322 * Math.sqrt(Math.max(0, 1 - ((y - 625) / 80) ** 2))); return r };
    const ys = []; for (let y = 632; y <= 718; y += 2) ys.push(y);
    ys.forEach((y, k) => { const x = I(838.5 - half(y)); k ? g.lineTo(x, I(y)) : g.moveTo(x, I(y)) });
    for (const y of ys.slice().reverse()) g.lineTo(I(838.5 + half(y)), I(y));
    g.closePath(); g.clip('evenodd');
  }
  function seated(id, s, o) {
    const q = sitInfo(id, s.o);
    if (!q) { upper(id, s.x, s.top, s.rows, o); return }
    const { i, m, im } = q;
    if (s.clip) { g.save(); tableClip() }
    g.drawImage(im, i * m.cw, 0, m.cw, m.ch, s.ax - m.ax / 2, s.ay - m.ay / 2, m.cw / 2, m.ch / 2);
    if (s.clip) g.restore();
  }

  // ── 자리 ──
  // 앉는 자리: x, 앉은 그림의 기준점 sit [x, y], 앞뒤 기준선 z, 걸어 들어와 멈추는 곳 stop, 보는 쪽 o(front, back, left, right)
  //   기준점: 앞모습은 발끝, 뒷모습은 엉덩이 아랫선, 옆모습은 무릎 앞끝과 허벅지 아랫면(system/sit_sprites.py)
  //   top, cut: 앉은 그림이 없는 직원은 선 그림을 top부터 cut까지 윗몸만 그린다
  // 선 자리: stand, x, y(발 위치)
  // path: 맵의 큰 길에서 그 자리까지 걷는 길(첫 점은 큰 길 위)
  function spot(s) {
    const o = { ...s, x: I(s.x), map: s.map };
    if (s.stand) { o.y = I(s.y); o.z = I(s.y); o.Y = o.y }
    else { o.top = I(s.top); o.rows = I(s.cut) - I(s.top); o.z = I(s.z); o.Y = I(s.stop); if (s.tag) o.tag = I(s.tag); o.ax = I(s.sit[0]); o.ay = I(s.sit[1]) }
    o.path = [...s.path, [s.x, s.stand ? s.y : s.stop]].map(([x, y]) => ({ x: I(x), y: I(y) }));
    return o;
  }
  // 사무실: 위쪽 큰 길 y400, 섬 아래 길 y730, 세로 통로 x685·x1170, 팀장 자리 뒤 y372
  const OFF_TOP = 400, OFF_LOW = 730, OFF_COR = [685, 1170];
  const offFront = x => ({ x, sit: [x, 524], top: 402, cut: 489, z: 470, stop: 455, o: 'front', path: [[x, OFF_TOP]] });
  const offBack = x => { const c = OFF_COR.reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a); return { x, sit: [x, 665], top: 539, cut: 643.5, z: 704, stop: 708, tag: 691.5, o: 'back', path: [[c, OFF_TOP], [c, OFF_LOW], [x, OFF_LOW]] } };
  const SEATS = {
    r1: offFront(332), r2: offFront(508), r4: offFront(863), s1: offFront(1018),
    r5: offBack(335), r3: offBack(519), i1: offBack(873), i2: offBack(1043),
    lead: { x: 1388, sit: [1388, 468], top: 356, cut: 443, z: 440, stop: 430, o: 'front', path: [[1170, OFF_TOP], [1170, 372], [1388, 372]] },
  };
  for (const [k, s] of Object.entries(SEATS)) SEATS[k] = spot({ ...s, map: 'office' });
  // 자리별 모니터(일하는 사람의 상태 색으로 켠다)
  const MONS = {
    r1: [319, 469, 383, 516], r2: [443, 469, 504, 516], r4: [853, 470, 916, 516], s1: [968, 470, 1031, 516],
    r5: [314, 541, 385, 588], r3: [451, 541, 511, 588], i1: [849, 541, 903, 588], i2: [971, 541, 1041, 588], lead: [1402, 422, 1490, 478],
  };
  for (const k in MONS) MONS[k] = MONS[k].map(I);
  const MON_Z = { lead: I(560) + .1 }, MON_Z0 = I(600) + .1;

  // 회의실: 큰 길 y410, 왼쪽 통로 x390, 오른쪽 통로 x1290, 탁자 앞 길 y825. 0번(가운데 안쪽)은 팀장 자리
  const MT = 410, ML = 390, MR = 1290, MB = 825;
  const far = x => ({ x, sit: [x, x === 837 ? 541 : 556], top: 429, cut: 533, z: 470, stop: 455, o: 'front', path: [[x, MT]] });
  const near = (x, c) => ({ x, sit: [x, 722], top: 595, cut: 699, z: 790, stop: 812, tag: 746, o: 'back', path: [[c, MT], [c, MB], [x, MB]] });
  const MEET = [
    far(837), far(649), far(1027),
    { x: 495, sit: [511, 636], clip: 1, top: 540, cut: 632, z: 720, stop: 640, o: 'right', path: [[ML, MT], [ML, 640]] },
    { x: 1182, sit: [1166, 636], clip: 1, top: 540, cut: 632, z: 720, stop: 640, o: 'left', path: [[MR, MT], [MR, 640]] },
    near(645, ML), near(837, ML), near(1032, MR),
  ].map(s => spot({ ...s, map: 'meet' }));
  const PRESENT = spot({ map: 'meet', stand: 1, x: 600, y: 440, path: [[600, MT]] });
  // 회의실 큰 화면(진행 단계와 회의록)
  const SCREEN = [650, 108, 1028, 300].map(I);

  // 탕비실: 큰 길 y405, 세로 통로 x500(왼쪽)·x1300(오른쪽), 깔개 앞 길 y740, 바 의자 앞 길 y680
  const LT = 405;
  const sofa = x => ({ x, sit: [x - 2, 576], top: 452, cut: 556, z: 600, stop: 618, o: 'front', path: [[500, LT], [500, 740], [735, 740], [735, 618]] });
  const stool = x => ({ x, sit: [x - 1, 537], top: 415, cut: 519, z: 545, stop: 640, tag: 600, o: 'back', path: [[500, LT], [500, 680], [x, 680]] });
  // act: 그 자리에서 하는 일(앉아 쉬며 대화 seat, 차 마시기 pantry, 자판기 vend, TV tv, 화장실 toilet). grp: 가까이 앉은 자리 묶음
  // face: 'back'이면 선 사람이 벽(기계, TV)을 보고 선다. hide: 도착하면 문 안으로 들어가 보이지 않는다(화장실)
  // sex: 화장실 구분(왼쪽 문 남자, 오른쪽 문 여자, 부장 지시 2026-12-06). 한 화장실에 두 사람까지 들어간다
  // 0~10번은 예전 번호를 그대로 둔다(즐겨 가는 자리 번호)
  const stand = (x, y, act, more = {}) => ({ stand: 1, x, y, act, face: 'back', path: [[x, LT]], ...more });
  const REST = [
    { ...sofa(784), act: 'seat', grp: 'set' }, { ...sofa(892), act: 'seat', grp: 'set' }, { ...sofa(998), act: 'seat', grp: 'set' },
    { ...stool(177), act: 'seat', grp: 'bar' }, { ...stool(280), act: 'seat', grp: 'bar' },
    { stand: 1, cup: 1, x: 575, y: 412, path: [[575, LT]], act: 'pantry', grp: 'kitchen' },
    { x: 645, sit: [706, 646], top: 544, cut: 636, z: 660, stop: 740, o: 'right', path: [[500, LT], [500, 740]], act: 'seat', grp: 'set' },
    { x: 1140, sit: [1076, 646], top: 544, cut: 636, z: 660, stop: 740, o: 'left', path: [[1300, LT], [1300, 740]], act: 'seat', grp: 'set' },
    stand(1220, 410, 'vend', { grp: 'vend' }),
    { stand: 1, cup: 1, x: 488, y: 414, path: [[500, LT]], act: 'pantry', grp: 'kitchen' },
    { ...stool(382), act: 'seat', grp: 'bar' },
    stand(381, 402, 'pantry', { grp: 'kitchen', what: 'coffee' }), stand(283, 402, 'pantry', { grp: 'kitchen', what: 'snack' }),
    stand(850, 405, 'tv', { grp: 'tv' }), stand(940, 405, 'tv', { grp: 'tv' }),
    stand(1339, 405, 'vend', { grp: 'vend', what: 'snack' }),
    stand(1497, 398, 'toilet', { hide: 1, sex: '남' }), stand(1600, 398, 'toilet', { hide: 1, sex: '여' }),
    stand(1497, 398, 'toilet', { hide: 1, sex: '남' }), stand(1600, 398, 'toilet', { hide: 1, sex: '여' }),
  ].map(s => spot({ ...s, map: 'lounge' }));

  // 부장실(큰 길 y800), 비서실(큰 길 y820), 공용 로비(큰 길 y800). 자리 번호 bs
  // 부장실: 책상 앞 손님 의자 둘(뒷모습, 과장 보고와 일대일 인사 업무), 더 오면 의자 사이 뒤에 선다. 부장 자리(큰 의자)에는 부장 캐릭터가 앉는다(아래 CHIEF)
  // 비서실: 부장실 차례를 기다리는 1인 의자 둘(앞모습), 더 오면 탁자 앞과 깔개 왼쪽에 선다. 비서 자리는 비워 둔다
  // 공용 로비: 면접 지원자가 들어오는 곳. 0번은 승강기 앞(지원자가 나타나고 사라지는 곳, 그리지 않음), 나머지는 승강기 앞에서 기다리는 선 자리
  const BB = 800, SB = 820;
  const guest = x => ({ x, sit: [x, 642], top: 515, cut: 619, z: 744, stop: 780, tag: 700, o: 'back', path: [[x, BB]] });
  const wait = x => ({ x, sit: [x, 668], top: 544, cut: 648, z: 700, stop: 748, o: 'front', path: [[x, SB]] });
  const EXTRA = {
    boss: [guest(1074), guest(1272), { stand: 1, x: 1173, y: 790, path: [[1173, BB]] }],
    secretary: [wait(1090), wait(1455), { stand: 1, x: 1272, y: 760, path: [[1272, SB]] }, { stand: 1, x: 960, y: 760, path: [[960, SB]] }],
    lobby: [{ stand: 1, hide: 1, x: 585, y: 530, path: [[585, BB]] }, ...[480, 640, 800, 960, 1120, 1280].map(x => ({ stand: 1, x, y: 690, path: [[x, BB]] }))],
  };
  for (const [m, list] of Object.entries(EXTRA)) EXTRA[m] = list.map(s => spot({ ...s, map: m }));
  // 부장 캐릭터(부장 지시, 2026-12-06): 지원자 그림 셋째 장의 첫째 사람(17번 그림)을 부장실 책상 뒤 큰 의자에 앞모습으로 앉힌다.
  // 부장실 밖으로 나가지 않고 직원 움직임, 직원 목록, 정보 창에 넣지 않는다. 책상과 모니터는 앞쪽 조각(system/maps.py)이 아랫몸을 가린다.
  // 얼굴(턱 y430)이 모니터 위끝(y441)보다 위에 오도록 발끝을 y500에 둔다
  const CHIEF_ID = 'chief', CHIEF_LOOK = 'applicant-17';
  Chars.ALIAS[CHIEF_ID] = CHIEF_LOOK;
  const CHIEF = spot({ map: 'boss', x: 1185, sit: [1185, 500], top: 373, cut: 470, z: 500, stop: 500, o: 'front', path: [[1185, 500]] });

  // ── 포탈 ── to: 이어지는 맵, dir: 안내판 화살표(그 맵이 미니맵에서 어느 쪽인가)
  // 새 미니맵(부장 제공, 2026-12-06)의 문을 잇는다: 로비-사무실, 사무실-회의실, 로비-비서실, 사무실-탕비실, 비서실-부장실, 비서실-탕비실(부장 지시로 추가)
  // 부장이 자리를 정한 포탈: 사무실의 공용 로비(왼쪽 위 서랍장 앞), 비서실의 부장실(가운데 문 앞), 부장실의 비서실(왼쪽 위 화분 앞), 탕비실의 사무실(싱크대 아래)
  const PORTALS = {
    office: [{ to: 'lobby', dir: 'left', x: 125, y: 410, path: [[125, OFF_TOP]] }, { to: 'meet', dir: 'right', x: 1570, y: 868, path: [[1170, OFF_TOP], [1170, OFF_LOW], [1480, OFF_LOW], [1480, 868]] },
      { to: 'lounge', dir: 'down', x: 105, y: 868, path: [[90, OFF_TOP], [90, 868]] }],
    meet: [{ to: 'office', dir: 'left', x: 105, y: 868, path: [[ML, MT], [ML, 868]] }],
    lounge: [{ to: 'secretary', dir: 'left', x: 105, y: 866, path: [[500, LT], [500, 770], [105, 770]] }, { to: 'office', dir: 'up', x: 40, y: 440, path: [[40, LT]] }],
    boss: [{ to: 'secretary', dir: 'up', x: 80, y: 525, path: [[80, BB]] }],
    secretary: [{ to: 'lobby', dir: 'up', x: 105, y: 868, path: [[105, SB]] }, { to: 'boss', dir: 'down', x: 888, y: 490, path: [[888, SB]] },
      { to: 'lounge', dir: 'right', x: 1570, y: 868, path: [[1570, SB]] }],
    lobby: [{ to: 'secretary', dir: 'down', x: 105, y: 868, path: [[105, BB]] }, { to: 'office', dir: 'right', x: 1570, y: 868, path: [[1570, BB]] }],
  };
  for (const list of Object.values(PORTALS)) for (const q of list) { q.path = [...q.path, [q.x, q.y]].map(([x, y]) => ({ x: I(x), y: I(y) })); q.x = I(q.x); q.y = I(q.y) }
  // 벽 명판 글자 자리(가운데 x, 글자 위끝 y)
  const PLAQUE = { office: ['스토리기획팀', 697, 52], meet: ['회의실', 837, 47], lounge: ['탕비실', 890, 56], boss: ['부장실', 1572, 112], secretary: ['부장실', 878, 62] };  // 비서실 가운데 문 위 명판은 문 너머 방 이름(부장실)
  // 층(부장 지시, 2026-12-06): 스토리기획팀은 1층, 시스템구축팀은 2층. 지금 그리는 층은 1층이다.
  // 공용 로비 승강기 두 대 위 검은 표시판(가운데 x, y)에 '1층'을 밝은 글자로 얹는다(그림 파일은 고치지 않는다)
  const FLOOR = '1층', FLOOR_SIGNS = { lobby: [[585.5, 117.5], [899.5, 117.5]] };
  // 2층으로 가는 포탈(공용 로비 오른쪽 계단 꼭대기 층계참, 그림은 system/maps.py가 더한다). 2층 화면이 아직 없어
  // PORTALS에 넣지 않는다: 걷는 길과 미니맵에 들지 않고, 반짝임과 안내판만 그린다
  const UPSTAIRS = { lobby: [{ label: '2층 시스템구축팀', dir: 'up', x: I(1310), y: I(272) }] };

  // ── 바탕(바뀔 때만 다시 그려 둔다) ──
  const BG = new Map();
  function bg(ctx, map, st) {
    const key = [map, ctx.canvas.width, st.stage, st.meeting, st.lines, ART[map].ready].join('|');
    let cv = BG.get(key);
    if (!cv) {
      if (BG.size > 8) BG.clear();
      cv = document.createElement('canvas'); cv.width = ctx.canvas.width; cv.height = ctx.canvas.height;
      const gg = cv.getContext('2d'); gg.setTransform(ctx.getTransform()); gg.imageSmoothingEnabled = false;
      const keep = g; g = gg; drawBg(map, st); g = keep;
      BG.set(key, cv);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, 0); ctx.restore();
  }
  function drawBg(map, st) {
    const a = ART[map];
    if (a.ready) g.drawImage(a.bg, 0, 0, W, H); else R(0, 0, W, H, '#cf9f6e');
    if (PLAQUE[map]) { const [s, x, y] = PLAQUE[map]; text(s, I(x), I(y), '#3a2a10', 8) }
    for (const [x, y] of FLOOR_SIGNS[map] || []) floorText(I(x), I(y));
    if (map === 'meet') screen(st);
  }
  // 회의실 화면: 위에 진행 단계, 아래에 회의록 줄(회의 중일 때)
  function screen(st) {
    const [x0, y0, x1, y1] = SCREEN, w = x1 - x0;
    R(x0, y0, w, y1 - y0, st.meeting ? '#1d3766' : '#232a40');
    const S = st.stages || [], si = S.indexOf(st.stage), step = (w - 16) / Math.max(1, S.length);
    for (let i = 0; i < S.length; i++) {
      const bx = x0 + 8 + i * step, by = y0 + 8, col = i < si ? '#7bd389' : i === si ? '#f2c45c' : '#4a5270';
      R(bx, by, step - 6, 10, col); R(bx, by, step - 6, 2, 'rgba(255,255,255,.35)');
      if (i < S.length - 1) R(bx + step - 6, by + 4, 6, 2, '#6a7398');
    }
    text(st.meeting || st.stage || '', x0 + w / 2, y0 + 24, '#f2c45c', 8);
    const n = st.meeting ? Math.min(st.lines ?? 5, 9) : 0;
    for (let k = 0; k < n; k++) R(x0 + 10, y0 + 40 + k * 5, 60 + ((k * 53) % 90), 2, k === n - 1 ? '#ffffff' : '#9fc0ff');
    if (!st.meeting) { R(x0 + 10, y0 + 42, 70, 2, '#5a6488'); R(x0 + 10, y0 + 48, 110, 2, '#4a5270') }
  }
  // 켜진 모니터: 일하는 사람의 상태 색으로 화면을 밝힌다
  function screenOn(m, c, t) {
    const [x0, y0, x1, y1] = m, h = (y1 - y0) * .68;
    g.globalAlpha = .55; R(x0 + 2, y0 + 2, x1 - x0 - 4, h - 2, c || '#7ab0f0'); g.globalAlpha = 1;
    R(x0 + 4, y0 + 4 + (t % 3), (x1 - x0) * .45, 1, 'rgba(255,255,255,.75)');
    R(x0 + 4, y0 + h * .55, (x1 - x0) * .6, 1, 'rgba(255,255,255,.45)');
  }

  // ── 전체 장면 ──
  // st: { phase, stage, stages, meeting, lines }
  // people: [{ id, map, seat?: 'r1'…'lead', meet?: 0…7, present?: true, rest?: 0…10, x?, y?, step?, back?, dir?, talk?, blink?, state, color }]
  // sctx: 안내판 층(미니맵보다 앞에 놓인 캔버스). 주면 포탈 안내판을 장면 대신 이 층에 그린다
  function render(ctx, map, st = {}, people = [], t = 0, sctx = null) {
    g = ctx; g.imageSmoothingEnabled = false;
    st = { stage: '대기', ...st };
    const items = [], tags = [];
    const add = (y, f) => items.push({ y, f });
    const here = people.filter(p => (p.map || placeMap(p)) === map);
    const look = p => ({ talk: p.talk, blink: p.blink });
    const a = ART[map];
    bg(ctx, map, st);
    if (map === 'lounge') { wcSign(687, 92, false); wcSign(738, 92, true) }
    if (a.ready && a.fg) for (const P of a.pieces) add(P.z, () => g.drawImage(a.fg, P.sx, 0, P.w, P.h, P.x / 2, P.y / 2, P.w / 2, P.h / 2));
    // 포탈: 그림 속 포탈에 반짝임과 안내판을 덧그린다
    for (const q of PORTALS[map]) add(q.y, () => {
      const ph = t % 8;
      for (let k = 0; k < 10; k++) { const an = k / 10 * Math.PI * 2 + ph * .6; px(q.x + Math.cos(an) * 10, q.y - 18 + Math.sin(an) * 22, '#ffffff') }
      if (!sctx) portalSign(q.x, q.y - 66, MAPS[q.to].name, q.dir);
    });
    for (const q of UPSTAIRS[map] || []) add(q.y, () => {
      const ph = t % 8;
      for (let k = 0; k < 10; k++) { const an = k / 10 * Math.PI * 2 + ph * .6; px(q.x + Math.cos(an) * 7, q.y - 12 + Math.sin(an) * 15, '#ffffff') }
      if (!sctx) portalSign(q.x, q.y - 52, q.label, q.dir);
    });
    const sit = (p, s) => {
      if (s.hide) return;
      if (s.stand) { add(s.z, () => { Chars.draw(g, p.id, s.x, s.y, s.face === 'back' ? { back: true } : look(p)); if (s.cup) cupAt(s.x + 8, s.y - 15) }); tags.push({ id: p.id, x: s.x, y: s.y - 52 }); return }
      const o = s.o === 'back' ? { back: true } : s.o === 'front' ? look(p) : { dir: s.o };
      add(s.z, () => seated(p.id, s, o));
      const q = sitInfo(p.id, s.o), hx = q ? s.ax + q.m.hx[q.i] / 2 : s.x, hy = q ? s.ay + q.m.top[q.i] / 2 + 2 : s.top + 2;
      tags.push(s.o === 'back' ? { id: p.id, x: hx, y: s.tag, below: 1, hy } : { id: p.id, x: hx, y: hy });
    };
    for (const p of here) {
      if (map === 'office' && SEATS[p.seat]) {
        sit(p, SEATS[p.seat]);
        if (p.state && p.state !== '대기' && MONS[p.seat]) add(MON_Z[p.seat] || MON_Z0, () => screenOn(MONS[p.seat], p.color, t));
      }
      if (map === 'meet' && MEET[p.meet]) sit(p, MEET[p.meet]);
      if (map === 'meet' && p.present) sit(p, PRESENT);
      if (map === 'lounge' && REST[p.rest]) sit(p, REST[p.rest]);
      if (EXTRA[map] && p.bs !== undefined && EXTRA[map][p.bs]) sit(p, EXTRA[map][p.bs]);
    }
    if (map === 'boss') sit({ id: CHIEF_ID }, CHIEF);  // 부장 자리. 이름표 자리는 아이디 'chief'로 돌려준다
    // 걷는 사람
    for (const p of here) if (p.x !== undefined && p.seat === undefined && p.meet === undefined && p.rest === undefined && p.bs === undefined && !p.present) {
      add(p.y, () => { shadow(p.x, p.y, 9, 3, .25); Chars.draw(g, p.id, p.x, p.y, { step: p.step, back: p.back, dir: p.dir, bob: p.bob, ...look(p) }) });
      tags.push({ id: p.id, x: p.x, y: p.y - 52 });
    }
    items.sort((a, b) => a.y - b.y).forEach(i => i.f());
    if (sctx) {
      sctx.save(); sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, sctx.canvas.width, sctx.canvas.height); sctx.restore();
      g = sctx; g.imageSmoothingEnabled = false;
      for (const q of PORTALS[map]) portalSign(q.x, q.y - 66, MAPS[q.to].name, q.dir);
      for (const q of UPSTAIRS[map] || []) portalSign(q.x, q.y - 52, q.label, q.dir);
      g = ctx;
    }
    for (const tg of tags) { tg.hy ??= tg.y; tg.map = map }
    return tags;
  }
  function placeMap(p) {
    if (p.seat !== undefined) return 'office';
    if (p.meet !== undefined || p.present) return 'meet';
    if (p.rest !== undefined) return 'lounge';
    if (p.bs !== undefined && p.map) return p.map;
    return 'office';
  }

  window.Office = { W, H, MAPS, PORTALS, SEATS, MEET, PRESENT, REST, EXTRA, CHIEF, CHIEF_ID, render, placeMap, clearCache: () => BG.clear() };
})();
