// 사무실 배치도와 회의실 그림(SVG). 작성: 시스템 구축 담당(과장 한도윤)
import { label, pairValue, type Member, type Office } from './data'

const W = 760
const H = 500
const DESK_W = 132
const DESK_H = 84

// 가운데 빈 공간을 둘러싼 자리 배치: 친밀도 선이 다른 책상 뒤로 숨지 않는다
const CX = 380
const CY = 245
const RX = 290
const RY = 168
const at = (deg: number): [number, number] => {
  const t = (deg * Math.PI) / 180
  return [Math.round(CX + RX * Math.cos(t)), Math.round(CY + RY * Math.sin(t))]
}
const SEATS: Record<string, [number, number]> = {
  lead: at(-90),
  r1: at(-45),
  r2: at(0),
  r3: at(45),
  i1: at(90),
  i2: at(135),
  r4: at(180),
  r5: at(225),
}
// 새로 들어온 직원이 앉을 빈자리(모서리)
const SPARE: [number, number][] = [
  [80, 60],
  [680, 60],
  [80, 440],
  [680, 440],
]

export const STATE_COLOR: Record<string, string> = {
  '조사 중': '#2f6fb3',
  '기획 중': '#7a4fb5',
  '작성 중': '#1f8a83',
  '회의 중': '#d07a1f',
  '보고 중': '#b8434a',
  대기: '#8a8f98',
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

export function relColor(v: number): string {
  if (v >= 75) return '#1e8a4c'
  if (v >= 60) return '#6cae75'
  if (v > 40) return '#9aa0a6'
  if (v > 25) return '#e08a5b'
  return '#c8423b'
}

export function seatsOf(members: Member[]): Map<string, [number, number]> {
  const map = new Map<string, [number, number]>()
  const used = new Set<string>()
  const spare = [...SPARE]
  for (const m of members) {
    const pos = SEATS[m.seat]
    if (pos && !used.has(m.seat)) {
      map.set(m.name, pos)
      used.add(m.seat)
    } else if (spare.length > 0) {
      map.set(m.name, spare.shift()!)
    }
  }
  return map
}

function bar(x: number, y: number, w: number, v: number, color: string, name: string): string {
  const f = Math.max(0, Math.min(100, v)) / 100
  return (
    `<text x="${x}" y="${y + 7}" font-size="9" fill="#555">${name}</text>` +
    `<rect x="${x + 30}" y="${y}" width="${w}" height="7" rx="3" fill="#e4e6ea"/>` +
    `<rect x="${x + 30}" y="${y}" width="${(w * f).toFixed(1)}" height="7" rx="3" fill="${color}"/>` +
    `<text x="${x + 34 + w}" y="${y + 7}" font-size="9" fill="#333">${v}</text>`
  )
}

export function officeSvg(o: Office, selected: string | null, showAll: boolean): string {
  const seats = seatsOf(o.members)
  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="'Pretendard','Apple SD Gothic Neo','Noto Sans KR',sans-serif">`,
    `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="14" fill="#f7f5f0" stroke="#c9c2b3" stroke-width="2"/>`,
    `<text x="20" y="28" font-size="13" font-weight="700" fill="#5b5446">스토리기획팀 사무실</text>`,
    `<rect x="${W - 92}" y="${H - 10}" width="60" height="6" fill="#c9c2b3"/>`,
    `<text x="${W - 62}" y="${H - 14}" font-size="9" text-anchor="middle" fill="#8a8170">출입문</text>`,
    `<ellipse cx="${CX}" cy="${CY}" rx="${RX - 120}" ry="${RY - 80}" fill="#efe9dd" opacity="0.6"/>`,
  )

  // 친밀도 선
  const names = o.members.map(m => m.name)
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i]!
      const b = names[j]!
      const v = pairValue(o, a, b)
      const pa = seats.get(a)
      const pb = seats.get(b)
      if (v === undefined || !pa || !pb) continue
      const involved = selected !== null && (a === selected || b === selected)
      const faint = selected !== null && !involved
      const color = relColor(v)
      const width = involved ? 3 : 1.4
      const opacity = faint ? 0.12 : involved ? 0.95 : 0.45
      parts.push(
        `<line x1="${pa[0]}" y1="${pa[1]}" x2="${pb[0]}" y2="${pb[1]}" stroke="${color}" stroke-width="${width}" opacity="${opacity}"><title>${esc(`${a} ↔ ${b}: ${v}`)}</title></line>`,
      )
      if (involved || (showAll && selected === null)) {
        const mx = (pa[0] + pb[0]) / 2
        const my = (pa[1] + pb[1]) / 2
        parts.push(
          `<circle cx="${mx}" cy="${my}" r="11" fill="#fff" stroke="${color}" stroke-width="1.5"/>`,
          `<text x="${mx}" y="${my + 4}" font-size="10" font-weight="700" text-anchor="middle" fill="${color}">${v}</text>`,
        )
      }
    }
  }

  // 책상
  for (const m of o.members) {
    const pos = seats.get(m.name)
    if (!pos) continue
    const [cx, cy] = pos
    const x = cx - DESK_W / 2
    const y = cy - DESK_H / 2
    const st = o.status[m.name]
    const state = st?.state ?? '대기'
    const sc = STATE_COLOR[state] ?? '#8a8f98'
    const isSel = selected === m.name
    const stat = o.stats[m.name]
    const isLead = m.seat === 'lead'
    parts.push(
      `<g><title>${esc(`${label(m)}\n${state}: ${st?.task ?? ''}`)}</title>`,
      `<rect x="${x}" y="${y}" width="${DESK_W}" height="${DESK_H}" rx="9" fill="${isLead ? '#fffaf0' : '#ffffff'}" stroke="${isSel ? '#222' : '#b9b3a6'}" stroke-width="${isSel ? 3 : 1.2}"/>`,
      `<rect x="${x}" y="${y}" width="6" height="${DESK_H}" rx="3" fill="${sc}"/>`,
      `<text x="${x + 14}" y="${y + 17}" font-size="12" font-weight="700" fill="#222">${esc(label(m))}${m.role ? `<tspan font-size="10" fill="#8a6d1f"> ${esc(m.role)}</tspan>` : ''}</text>`,
      `<rect x="${x + 14}" y="${y + 23}" width="${state.length * 10 + 12}" height="15" rx="7" fill="${sc}"/>`,
      `<text x="${x + 20}" y="${y + 34}" font-size="10" fill="#fff">${esc(state)}</text>`,
      `<text x="${x + 14}" y="${y + 51}" font-size="9.5" fill="#444">${esc(cut(st?.task ?? '', 15))}</text>`,
    )
    if (stat) {
      parts.push(bar(x + 14, y + 58, 62, stat.열정, '#e0782f', '열정'), bar(x + 14, y + 70, 62, stat.행복도, '#2f8fd0', '행복도'))
    }
    parts.push('</g>')
  }

  // 범례
  let lx = 20
  const ly = H - 14
  parts.push(`<text x="${lx}" y="${ly}" font-size="9" fill="#666">친밀도</text>`)
  lx += 38
  for (const [v, t] of [
    [80, '75+'],
    [65, '60+'],
    [50, '41~59'],
    [35, '26~40'],
    [10, '25-'],
  ] as const) {
    parts.push(
      `<line x1="${lx}" y1="${ly - 3}" x2="${lx + 18}" y2="${ly - 3}" stroke="${relColor(v)}" stroke-width="3"/>`,
      `<text x="${lx + 22}" y="${ly}" font-size="9" fill="#666">${t}</text>`,
    )
    lx += 58
  }

  parts.push('</svg>')
  return parts.join('')
}

export function meetingSvg(o: Office): string {
  const cx = W / 2
  const cy = 190
  const rx = 230
  const ry = 110
  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 380" font-family="'Pretendard','Apple SD Gothic Neo','Noto Sans KR',sans-serif">`,
    `<rect x="4" y="4" width="${W - 8}" height="372" rx="14" fill="#f2f4f7" stroke="#b9c0cb" stroke-width="2"/>`,
    `<text x="20" y="28" font-size="13" font-weight="700" fill="#3d4654">회의실 · ${esc(o.current.meeting ?? '')}</text>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx - 70}" ry="${ry - 40}" fill="#d9c7a8" stroke="#a88f68" stroke-width="2"/>`,
    `<text x="${cx}" y="${cy + 5}" font-size="12" text-anchor="middle" fill="#5a4a30">발언 ${o.minutes.length}건</text>`,
  )
  const n = o.members.length
  const spoke = new Map<string, number>()
  for (const mi of o.minutes) {
    for (const m of o.members) if (mi.file.endsWith(`-${m.name}.md`)) spoke.set(m.name, (spoke.get(m.name) ?? 0) + 1)
  }
  const last = o.minutes.at(-1)?.file ?? ''
  o.members.forEach((m, i) => {
    const t = -Math.PI / 2 + (2 * Math.PI * i) / n
    const x = cx + rx * Math.cos(t)
    const y = cy + ry * Math.sin(t)
    const st = o.status[m.name]?.state ?? '대기'
    const inMeeting = st === '회의 중' || m.seat === 'lead'
    const speaking = last.endsWith(`-${m.name}.md`)
    parts.push(
      `<circle cx="${x}" cy="${y}" r="26" fill="${inMeeting ? '#fff' : '#eceff3'}" stroke="${speaking ? '#d07a1f' : '#8a93a2'}" stroke-width="${speaking ? 4 : 1.5}"/>`,
      `<text x="${x}" y="${y - 2}" font-size="10" text-anchor="middle" fill="#333">${esc(m.rank)}</text>`,
      `<text x="${x}" y="${y + 11}" font-size="11" font-weight="700" text-anchor="middle" fill="#222">${esc(m.name)}</text>`,
      `<text x="${x}" y="${y + 40}" font-size="9" text-anchor="middle" fill="#666">발언 ${spoke.get(m.name) ?? 0}</text>`,
    )
  })
  parts.push('</svg>')
  return parts.join('')
}
