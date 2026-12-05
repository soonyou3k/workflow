// 픽셀아트 사무실. 작성: 시스템 구축 담당(과장 한도윤)
import { label, pairValue, STAGES, type Member, type Office } from './data'

export const W = 960
export const H = 690
const P = 5 // 픽셀 한 칸 크기

const FONT = `font-family="'Galmuri11','DungGeunMo','Pretendard','Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif"`

export const STATE_COLOR: Record<string, string> = {
  '조사 중': '#3d7fd6',
  '기획 중': '#8a5cd0',
  '작성 중': '#2a9d8f',
  '회의 중': '#e08a2a',
  '보고 중': '#d0454d',
  대기: '#8a8f98',
}
const WORKING = new Set(['조사 중', '기획 중', '작성 중', '보고 중'])

// 직원별 옷과 머리 색(명단 순서)
const LOOKS: { shirt: string; hair: string }[] = [
  { shirt: '#34497a', hair: '#2b1d14' },
  { shirt: '#c0504d', hair: '#4a2c1a' },
  { shirt: '#4f8a3c', hair: '#1b1b1b' },
  { shirt: '#d08a2a', hair: '#3a2a1a' },
  { shirt: '#7a5cb0', hair: '#5a3a2a' },
  { shirt: '#2f8fb0', hair: '#6b4226' },
  { shirt: '#d0608a', hair: '#2a2a2a' },
  { shirt: '#6a6f78', hair: '#4a3020' },
  { shirt: '#8a6d1f', hair: '#2b2b2b' },
  { shirt: '#3a8a7a', hair: '#5a3a1a' },
]
export function lookOf(o: Office, name: string) {
  const i = Math.max(0, o.members.findIndex(m => m.name === name))
  return LOOKS[i % LOOKS.length]!
}

const BOARD_LABEL: Record<string, string> = {
  '각자 기획': '각자 기획',
  '아이디어 회의': '아이디어',
  '3안 디벨롭': '3안',
  '2안 압축': '2안',
  '최종안 결정': '최종안',
  보고: '보고',
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const cut = (s: string, n: number) => ([...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s)

// 앉은 모습(정면). H 머리, S 피부, E 눈, M 입, C 옷, L 긴 머리
const SHORT = [
  '....HHHH....',
  '...HHHHHH...',
  '..HHHHHHHH..',
  '..HSSSSSSH..',
  '..SSESSESS..',
  '..SSSSSSSS..',
  '...SSMMSS...',
  '....SSSS....',
  '..CCCCCCCC..',
  '.CCCCCCCCCC.',
  '.CCCCCCCCCC.',
  'SCCCCCCCCCCS',
  'SCCCCCCCCCCS',
  '.CCCCCCCCCC.',
]
const LONG = [
  '....HHHH....',
  '...HHHHHH...',
  '..HHHHHHHH..',
  '.HHSSSSSSHH.',
  '.HSSESSESSH.',
  '.HSSSSSSSSH.',
  '.HHSSMMSSHH.',
  '.HH.SSSS.HH.',
  '.HCCCCCCCCH.',
  '.CCCCCCCCCC.',
  '.CCCCCCCCCC.',
  'SCCCCCCCCCCS',
  'SCCCCCCCCCCS',
  '.CCCCCCCCCC.',
]
const SPRITE_W = 12 * P
const SPRITE_H = 14 * P

function sprite(m: Member, look: { shirt: string; hair: string }, x: number, y: number, rows = 14): string {
  const map = m.gender === '여' ? LONG : SHORT
  const color: Record<string, string> = {
    H: look.hair,
    L: look.hair,
    S: '#f2c9a0',
    M: '#c46a5a',
    C: look.shirt,
  }
  const body: string[] = []
  const eyes: string[] = []
  map.slice(0, rows).forEach((row, r) => {
    ;[...row].forEach((ch, c) => {
      if (ch === '.') return
      const px = x + c * P
      const py = y + r * P
      if (ch === 'E') eyes.push(`<rect x="${px}" y="${py}" width="${P}" height="${P}" fill="#2a2a2a"/>`)
      else body.push(`<rect x="${px}" y="${py}" width="${P}" height="${P}" fill="${color[ch]}"/>`)
    })
  })
  // 눈 깜빡임
  const blink = `<animate attributeName="opacity" values="1;1;0;1" keyTimes="0;0.92;0.96;1" dur="${3.5 + (m.name.length % 3)}s" repeatCount="indefinite"/>`
  return body.join('') + `<g>${eyes.join('')}${blink}</g>`
}

type Spot = { x: number; dy: number; lead?: boolean }

const DESKS: Record<string, Spot> = {
  lead: { x: 310, dy: 212, lead: true },
  r1: { x: 82, dy: 392 },
  r2: { x: 232, dy: 392 },
  r3: { x: 382, dy: 392 },
  r4: { x: 532, dy: 392 },
  r5: { x: 82, dy: 572 },
  i1: { x: 382, dy: 572 },
  i2: { x: 532, dy: 572 },
}
const SPARE: Spot[] = [
  { x: 232, dy: 572 },
  { x: 120, dy: 212 },
  { x: 500, dy: 212 },
]

export function spotsOf(members: Member[]): Map<string, Spot> {
  const map = new Map<string, Spot>()
  const used = new Set<string>()
  const spare = [...SPARE]
  for (const m of members) {
    const d = DESKS[m.seat]
    if (d && !used.has(m.seat)) {
      map.set(m.name, d)
      used.add(m.seat)
    } else if (spare.length > 0) {
      map.set(m.name, spare.shift()!)
    }
  }
  return map
}

// 회의실 탁자 둘레 자리
const MCX = 800
const MCY = 392
function meetingSpot(i: number, n: number): { x: number; y: number; front: boolean } {
  const t = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(n, 1)
  const x = MCX + 122 * Math.cos(t)
  const y = MCY + 104 * Math.sin(t)
  return { x: Math.round(x), y: Math.round(y), front: Math.sin(t) > 0.2 }
}

function bubble(cx: number, bottom: number, text: string, color: string): string {
  const t = cut(text, 13)
  const w = Math.max(48, [...t].length * 11 + 16)
  const x = cx - w / 2
  const y = bottom - 24
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="20" fill="#fff" stroke="#2b2b2b" stroke-width="2"/>` +
    `<rect x="${cx - 4}" y="${bottom - 4}" width="8" height="4" fill="#fff"/>` +
    `<rect x="${cx - 4}" y="${bottom - 4}" width="2" height="6" fill="#2b2b2b"/>` +
    `<rect x="${cx + 2}" y="${bottom - 4}" width="2" height="6" fill="#2b2b2b"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="4" height="16" fill="${color}"/>` +
    `<text x="${x + 10}" y="${y + 14}" font-size="11" fill="#222" ${FONT}>${esc(t)}</text>`
  )
}

function bars(x: number, y: number, m: Member, o: Office): string {
  const s = o.stats[m.name]
  if (!s) return ''
  const one = (yy: number, v: number, c: string, t: string) => {
    const f = Math.max(0, Math.min(100, v)) / 100
    return (
      `<text x="${x}" y="${yy + 6}" font-size="8" fill="#5a4a3a" ${FONT}>${t}</text>` +
      `<rect x="${x + 16}" y="${yy}" width="52" height="6" fill="#3b3024"/>` +
      `<rect x="${x + 17}" y="${yy + 1}" width="${(50 * f).toFixed(0)}" height="4" fill="${c}"/>` +
      `<text x="${x + 72}" y="${yy + 6}" font-size="8" fill="#5a4a3a" ${FONT}>${v}</text>`
    )
  }
  return one(y, s.열정, '#f08a3a', '열정') + one(y + 9, s.행복도, '#4aa8e8', '행복')
}

function room(o: Office): string {
  const p: string[] = []
  // 바닥과 벽
  p.push(
    `<defs>`,
    `<pattern id="wood" width="64" height="16" patternUnits="userSpaceOnUse"><rect width="64" height="16" fill="#c99d66"/><rect y="14" width="64" height="2" fill="#a97f4c"/><rect x="40" width="2" height="14" fill="#b48a55"/></pattern>`,
    `<pattern id="wood2" width="64" height="16" patternUnits="userSpaceOnUse" patternTransform="translate(24 8)"><rect width="64" height="16" fill="#c99d66"/><rect y="14" width="64" height="2" fill="#a97f4c"/><rect x="40" width="2" height="14" fill="#b48a55"/></pattern>`,
    `<pattern id="carpet" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#7f9fb0"/><rect width="8" height="8" fill="#87a7b8"/><rect x="8" y="8" width="8" height="8" fill="#87a7b8"/></pattern>`,
    `</defs>`,
    `<rect width="${W}" height="${H}" fill="url(#wood)"/>`,
    `<rect width="${W}" height="96" fill="#e9dcc2"/>`,
    `<rect y="0" width="${W}" height="8" fill="#d7c6a5"/>`,
    `<rect y="92" width="${W}" height="8" fill="#9c7f5a"/>`,
  )
  // 창문
  for (const wx of [30, 150]) {
    p.push(
      `<rect x="${wx}" y="18" width="96" height="58" fill="#6b5844"/>`,
      `<rect x="${wx + 4}" y="22" width="88" height="50" fill="#9fd3f0"/>`,
      `<rect x="${wx + 12}" y="34" width="24" height="8" fill="#fff"/><rect x="${wx + 20}" y="28" width="12" height="6" fill="#fff"/>`,
      `<rect x="${wx + 46}" y="22" width="4" height="50" fill="#6b5844"/>`,
      `<rect x="${wx + 4}" y="46" width="88" height="4" fill="#6b5844"/>`,
    )
  }
  // 화이트보드: 업무 흐름
  const bx = 268
  const bw = 352
  p.push(
    `<rect x="${bx}" y="12" width="${bw}" height="72" fill="#5a5a5a"/>`,
    `<rect x="${bx + 4}" y="16" width="${bw - 8}" height="64" fill="#fbfbf7"/>`,
    `<text x="${bx + 12}" y="32" font-size="11" fill="#333" ${FONT}>업무 흐름 · ${esc(cut(o.current.project ?? '진행 중인 업무 없음', 14))}</text>`,
  )
  const cur = STAGES.indexOf(o.current.stage as (typeof STAGES)[number])
  const sw = (bw - 24) / STAGES.length
  STAGES.forEach((s, i) => {
    const sx = bx + 12 + i * sw
    const done = cur >= 0 && i < cur
    const now = i === cur
    p.push(
      `<rect x="${sx}" y="42" width="${sw - 6}" height="26" fill="${now ? '#f0a03a' : done ? '#9fd39a' : '#e4e4e4'}" stroke="${now ? '#a05a10' : '#999'}" stroke-width="2"/>`,
      `<text x="${sx + (sw - 6) / 2}" y="59" font-size="10" text-anchor="middle" fill="#222" ${FONT}>${esc(BOARD_LABEL[s] ?? s)}</text>`,
    )
    if (now) p.push(`<rect x="${sx + (sw - 6) / 2 - 4}" y="70" width="8" height="6" fill="#d0454d"><animate attributeName="y" values="70;73;70" dur="0.8s" repeatCount="indefinite"/></rect>`)
  })
  // 책장과 화분
  p.push(
    `<rect x="642" y="22" width="80" height="70" fill="#7a5a3a"/>`,
    ...[0, 1, 2].map(r => `<rect x="646" y="${26 + r * 22}" width="72" height="18" fill="#5a3f26"/>`),
    ...[0, 1, 2].flatMap(r =>
      [0, 1, 2, 3, 4, 5].map(
        c => `<rect x="${650 + c * 11}" y="${28 + r * 22 + (c % 2) * 3}" width="8" height="${16 - (c % 2) * 3}" fill="${['#c0504d', '#4f8a3c', '#3d7fd6', '#e0b02a', '#8a5cd0', '#2a9d8f'][(c + r) % 6]}"/>`,
      ),
    ),
    `<rect x="12" y="104" width="20" height="18" fill="#a0603a"/><rect x="8" y="84" width="28" height="22" fill="#3f8a3a"/><rect x="14" y="78" width="16" height="10" fill="#4fa04a"/>`,
  )
  // 회의실
  p.push(
    `<rect x="640" y="100" width="312" height="${H - 108}" fill="url(#carpet)"/>`,
    `<rect x="636" y="100" width="6" height="190" fill="#8a7a66"/><rect x="636" y="360" width="6" height="${H - 368}" fill="#8a7a66"/>`,
    `<rect x="740" y="104" width="120" height="22" fill="#4a3a2a"/>`,
    `<text x="800" y="120" font-size="12" text-anchor="middle" fill="#ffe9b0" ${FONT}>회의실${o.current.meeting ? ' · 회의 중' : ''}</text>`,
  )
  if (o.current.meeting) {
    p.push(`<text x="800" y="144" font-size="10" text-anchor="middle" fill="#1d2a33" ${FONT}>${esc(cut(o.current.meeting, 18))} · 발언 ${o.minutes.length}건</text>`)
  }
  return p.join('')
}

function table(): string {
  return (
    `<ellipse cx="${MCX}" cy="${MCY + 6}" rx="92" ry="52" fill="#5a3f26"/>` +
    `<ellipse cx="${MCX}" cy="${MCY}" rx="92" ry="52" fill="#a0703c"/>` +
    `<ellipse cx="${MCX - 20}" cy="${MCY - 14}" rx="40" ry="14" fill="#b8844c"/>` +
    `<rect x="${MCX - 14}" y="${MCY - 6}" width="12" height="16" fill="#fff"/><rect x="${MCX + 6}" y="${MCY - 2}" width="12" height="16" fill="#f4f0e0"/>`
  )
}

function desk(s: Spot, occupied: boolean): string {
  const w = s.lead ? 124 : 104
  const x = s.x - w / 2
  const y = s.dy
  const chair = occupied ? '' : `<rect x="${s.x - 20}" y="${y - 38}" width="40" height="38" fill="#4a4a5a"/><rect x="${s.x - 15}" y="${y - 33}" width="30" height="28" fill="#5c5c70"/>`
  return (
    chair +
    `<rect x="${x}" y="${y}" width="${w}" height="30" fill="${s.lead ? '#6b4426' : '#8a5a32'}"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="6" fill="${s.lead ? '#8a5a32' : '#a8743f'}"/>` +
    `<rect x="${x + 4}" y="${y + 30}" width="6" height="14" fill="#5a3a20"/><rect x="${x + w - 10}" y="${y + 30}" width="6" height="14" fill="#5a3a20"/>` +
    `<rect x="${x + w - 22}" y="${y - 10}" width="12" height="10" fill="#e8e8e8"/><rect x="${x + w - 10}" y="${y - 6}" width="4" height="4" fill="#e8e8e8"/>`
  )
}

function laptop(cx: number, y: number, color: string, on: boolean): string {
  // 노트북 뒷면. 위쪽 띠가 화면 불빛(상태 색)
  return (
    `<rect x="${cx - 20}" y="${y - 22}" width="40" height="24" fill="#9aa0a8"/>` +
    `<rect x="${cx - 20}" y="${y - 22}" width="40" height="4" fill="${color}">${on ? '<animate attributeName="opacity" values="1;0.55;1" dur="1.2s" repeatCount="indefinite"/>' : ''}</rect>` +
    `<rect x="${cx - 4}" y="${y - 12}" width="8" height="8" fill="#c8ccd2"/>`
  )
}

export function officePixelSvg(o: Office, selected: string | null): string {
  const spots = spotsOf(o.members)
  const inMeeting = (m: Member) => o.current.meeting !== null && (o.status[m.name]?.state === '회의 중' || (m.seat === 'lead' && o.current.meeting !== null))
  const attendees = o.members.filter(inMeeting)
  const lastSpeaker = o.minutes.at(-1)?.file ?? ''
  const pos = new Map<string, { x: number; y: number }>()

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">`,
    room(o),
  ]

  // 책상 줄(뒤에서 앞으로)
  const desks = o.members
    .map(m => ({ m, s: spots.get(m.name) }))
    .filter((d): d is { m: Member; s: Spot } => d.s !== undefined)
    .sort((a, b) => a.s.dy - b.s.dy)

  for (const { m, s } of desks) {
    const away = inMeeting(m)
    const st = o.status[m.name]
    const state = st?.state ?? '대기'
    const color = STATE_COLOR[state] ?? '#8a8f98'
    const look = lookOf(o, m.name)
    const sx = s.x - SPRITE_W / 2
    const sy = s.dy - 11 * P
    if (!away) {
      const anim = WORKING.has(state)
        ? `<animateTransform attributeName="transform" type="translate" values="0 0;0 -2;0 0" dur="${0.45 + (m.age % 3) * 0.08}s" repeatCount="indefinite"/>`
        : ''
      parts.push(`<g>${sprite(m, look, sx, sy)}${anim}</g>`)
      // 화면 불빛이 얼굴에
      if (WORKING.has(state)) parts.push(`<rect x="${sx + 2 * P}" y="${sy + 3 * P}" width="${8 * P}" height="${4 * P}" fill="${color}" opacity="0.12"/>`)
      pos.set(m.name, { x: s.x, y: sy + 5 * P })
    }
    parts.push(desk(s, !away), laptop(s.x, s.dy + 2, color, !away && WORKING.has(state)))
    // 이름표와 상태
    const plateY = s.dy + 46
    parts.push(
      `<rect x="${s.x - 48}" y="${plateY}" width="96" height="16" fill="${selected === m.name ? '#ffe27a' : '#f7efdc'}" stroke="#3b3024" stroke-width="2"/>`,
      `<text x="${s.x}" y="${plateY + 12}" font-size="11" text-anchor="middle" fill="#222" ${FONT}>${esc(label(m))}</text>`,
      `<rect x="${s.x - 48}" y="${plateY + 18}" width="${[...state].length * 10 + 10}" height="12" fill="${color}"/>`,
      `<text x="${s.x - 43}" y="${plateY + 28}" font-size="9" fill="#fff" ${FONT}>${esc(away ? '회의실' : state)}</text>`,
      bars(s.x - 48, plateY + 34, m, o),
    )
    if (!away && st?.task) parts.push(bubble(s.x, sy - 2, st.task, color))
    if (m.role) parts.push(`<rect x="${s.x + 50}" y="${plateY}" width="32" height="16" fill="#e0b02a" stroke="#3b3024" stroke-width="2"/><text x="${s.x + 66}" y="${plateY + 12}" font-size="10" text-anchor="middle" fill="#222" ${FONT}>${esc(m.role)}</text>`)
  }

  // 회의실 참석자: 탁자 뒤쪽 → 탁자 → 앞쪽 순서로 그린다
  const seatsAt = attendees.map((m, i) => ({ m, sp: meetingSpot(i, attendees.length) }))
  const drawAt = (m: Member, x: number, y: number) => {
    const look = lookOf(o, m.name)
    const sx = x - SPRITE_W / 2
    const sy = y - 11 * P
    const speaking = lastSpeaker.endsWith(`-${m.name}.md`)
    const anim = speaking ? `<animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0" dur="0.6s" repeatCount="indefinite"/>` : ''
    parts.push(`<g>${sprite(m, look, sx, sy, 12)}${anim}</g>`)
    parts.push(
      `<rect x="${x - 34}" y="${y + 2}" width="68" height="13" fill="#f7efdc" stroke="#3b3024" stroke-width="1.5"/>`,
      `<text x="${x}" y="${y + 12}" font-size="9" text-anchor="middle" fill="#222" ${FONT}>${esc(m.name)}</text>`,
    )
    if (speaking) parts.push(bubble(x, sy - 2, '발언 중', '#e08a2a'))
    pos.set(m.name, { x, y: sy + 5 * P })
  }
  for (const { m, sp } of seatsAt.filter(a => !a.sp.front)) drawAt(m, sp.x, sp.y)
  parts.push(table())
  for (const { m, sp } of seatsAt.filter(a => a.sp.front)) drawAt(m, sp.x, sp.y)
  if (attendees.length === 0) {
    parts.push(`<text x="${MCX}" y="${MCY + 90}" font-size="10" text-anchor="middle" fill="#1d2a33" ${FONT}>비어 있음</text>`)
  }

  // 고른 직원의 친밀도 선
  if (selected && pos.has(selected)) {
    const a = pos.get(selected)!
    parts.push(`<g opacity="0.9">`)
    for (const m of o.members) {
      if (m.name === selected) continue
      const b = pos.get(m.name)
      const v = pairValue(o, selected, m.name)
      if (!b || v === undefined) continue
      const c = relColor(v)
      // 다른 사람 얼굴 위를 지나지 않게 휘어서 긋는다
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const bend = Math.min(70, 18 + len * 0.18) * (dx >= 0 ? -1 : 1)
      const cx = (a.x + b.x) / 2 + (-dy / len) * bend
      const cy = (a.y + b.y) / 2 + (dx / len) * bend
      const mx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x
      const my = 0.25 * a.y + 0.5 * cy + 0.25 * b.y
      parts.push(
        `<path d="M${a.x} ${a.y} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}" fill="none" stroke="${c}" stroke-width="4" stroke-dasharray="8 4" shape-rendering="auto"/>`,
        `<rect x="${mx - 14}" y="${my - 9}" width="28" height="18" fill="#fff" stroke="${c}" stroke-width="2"/>`,
        `<text x="${mx}" y="${my + 4}" font-size="11" text-anchor="middle" fill="${c}" font-weight="700" ${FONT}>${v}</text>`,
      )
    }
    parts.push(`</g>`)
    parts.push(
      `<rect x="${a.x - 6}" y="${a.y - 62}" width="12" height="8" fill="#ffd23a" stroke="#3b3024" stroke-width="2"><animate attributeName="y" values="${a.y - 62};${a.y - 56};${a.y - 62}" dur="0.7s" repeatCount="indefinite"/></rect>`,
    )
  }

  parts.push('</svg>')
  return parts.join('')
}

export function relColor(v: number): string {
  if (v >= 75) return '#1e8a4c'
  if (v >= 60) return '#4fa05a'
  if (v > 40) return '#7a808a'
  if (v > 25) return '#e07a3b'
  return '#c8423b'
}
