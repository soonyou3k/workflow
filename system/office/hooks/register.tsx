// 스토리기획팀 상황판과 접근 차단 장치. 작성: 시스템 구축 담당(과장 한도윤)
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { View } from '../types'
import { COLUMNS, findRoot, kst, label, loadOffice, readJson, readText, type Member, type Office } from './data'
import { judge, type Who } from './gate'
import { lookOf, officePixelSvg, relColor, STATE_COLOR } from './pixel'

const COLUMN_COLOR: Record<string, string> = { '할 일': '#8a8f98', '진행 중': '#3d7fd6', 검토: '#e08a2a', 완료: '#2a9d8f' }

const PANE = 'office'
const TITLE = '스토리기획팀 상황판'

const view = atom({ plugin: 'office', key: 'view' } as const, 'office' as View)
const selected = atom({ plugin: 'office', key: 'selected' } as const, null as string | null)
const tick = atom({ plugin: 'office', key: 'tick' } as const, 0)

const WORK_BUTTONS = ['내부회의', '보고'] as const
const HR_GENERAL = ['채용 공고', '면접'] as const
const HR_TARGET = ['업무평가', '정규직 전환', '승진', '포상', '연봉협상', '징계', '감봉', '해고'] as const

const WRITES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash'])

let root: string | null = null
const agentTypes = new Map<string, string>()

async function getRoot($: EngineInterface): Promise<string> {
  root ??= await findRoot($)
  return root
}

async function whoOf($: EngineInterface, agentId: string | undefined): Promise<Who> {
  if (agentId === undefined) return { kind: 'lead' }
  let type = agentTypes.get(agentId)
  if (type === undefined) {
    const list = await $.agent.list()
    type = list.find(a => a.id === agentId)?.type
    if (type !== undefined) agentTypes.set(agentId, type)
  }
  if (type === undefined) return { kind: 'other', type: 'unknown' }
  if (!type.startsWith('office:')) return { kind: 'other', type }
  const r = await getRoot($)
  const roster = await readJson<{ members: Member[] }>($, `${r}/company/roster.json`, { members: [] })
  const m = roster.members.find(x => x.agent === type)
  // 명단에 없는 직원 에이전트는 아무것도 할 수 없게 한다
  return m ? { kind: 'staff', name: m.name, rank: m.rank, id: m.id } : { kind: 'staff', name: '\u0000', rank: '\u0000', id: '\u0000' }
}

async function bump($: EngineInterface) {
  await update($, tick, n => n + 1)
}

// ── 버튼 요청: 기록을 남기고 팀장에게 바로 전달 ──
async function request($: EngineInterface, kind: string, target: Member | null) {
  const r = await getRoot($)
  const now = kst(await $.clock.now())
  const file = `${now.stamp}-${kind.replace(/\s/g, '')}${target ? `-${target.name}` : ''}.md`
  const who = target ? ` (대상: ${label(target)})` : ''
  await $.fs.write(
    `${r}/company/requests/${file}`,
    `# 상황판 요청: ${kind}\n\n- 요청 시각: ${now.text} (KST)\n- 요청자: 부장\n- 대상: ${target ? label(target) : '-'}\n- 처리 상태: 접수\n`,
  )
  await $.prompt.submit({
    text:
      `[상황판 요청] ${kind}${who}\n` +
      `- 요청 기록: company/requests/${file}\n` +
      `- 처리 기준: CLAUDE.md, system/README.md '버튼 처리 절차'`,
    consent: `부장이 상황판에서 [${kind}] 버튼을 눌렀습니다${who}.`,
  })
  $.ui.toast(`[${kind}] 요청을 팀장에게 보냈습니다.`)
  await bump($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const ran = await next(e)
    for (const [name, description] of [
      ['상황판', '스토리기획팀 상황판을 엽니다'],
      ['office', '스토리기획팀 상황판을 엽니다'],
      ['내부회의', '[내부회의] 버튼과 같습니다'],
      ['보고', '[보고] 버튼과 같습니다'],
    ] as const) {
      try {
        await $.command.register({ name, description })
      } catch {
        // 이름 규칙에 맞지 않으면 건너뛴다
      }
    }
    // 보는 화면, 버튼, 우체통은 HTML 상황판으로 옮겼다. 패널은 /상황판 으로만 연다.
    return ran
  })

  on('command.run', async ($, e, next) => {
    if (e.command === '상황판' || e.command === 'office') {
      await $.ui.open({ id: PANE, title: TITLE })
      return { text: '상황판을 열었습니다.' }
    }
    if (e.command === '내부회의' || e.command === '보고') {
      await request($, e.command, null)
      return { text: `[${e.command}] 요청을 팀장에게 보냈습니다.` }
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const ran = await next(e)
    if (ran.agentId) agentTypes.set(ran.agentId, e.subagentType)
    return ran
  })

  // ── 접근 차단 ──
  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    const r = await getRoot($)
    const who = await whoOf($, e.agentId)
    const cur = await readJson<{ stage?: string }>($, `${r}/company/current.json`, {})
    const dash = await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})
    const cwd = await $.session.cwd()
    const verdict = await judge(who, e.tool, input, {
      root: r,
      cwd,
      stage: cur.stage ?? '대기',
      slug: dash.slug,
      exists: p => $.fs.exists(p),
    })
    if (!verdict.allow) return { deny: `[접근 차단] ${verdict.reason}` }
    const ran = await next(e)
    if (WRITES.has(e.tool)) await bump($)
    return ran
  }).catch(($, e, next) => {
    if (next.called) return next(e)
    // 직원 쪽은 판단이 실패하면 막는다. 팀장 쪽은 장치 고장으로 손발이 묶이지 않게 통과시킨다.
    return e.agentId !== undefined ? { deny: '[접근 차단] 접근 판단에 실패해 막았습니다.' } : next(e)
  })

  // ── 상황판 그리기 ──
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const T = $.ui.resolve(e) as any
    const { Box, Text, Button, Markdown } = T
    const Svg = T.Svg as any

    await read($, tick)
    const v = await read($, view)
    const sel = await read($, selected)
    const r = await getRoot($)
    const o = await loadOffice($, r)
    const selMember = o.members.find(m => m.name === sel) ?? null
    const E = { Box, Text, Button, Markdown }

    const back = (
      <Button key="back" onPress={() => update($, view, () => 'office' as View)}>
        ← 사무실로
      </Button>
    )

    if (v === 'mailbox') {
      return <Box flexDirection="column">{await mailboxView($, r, E, back)}</Box>
    }
    if (v === 'staff' && selMember) {
      return <Box flexDirection="column">{await staffView($, o, selMember, E, back)}</Box>
    }

    const header = (
      <Box flexDirection="row" flexWrap="wrap">
        <Text bold>{o.current.project ? `과제: ${o.current.project}` : '진행 중인 과제 없음'}</Text>
        <Text dimColor>{`  ·  단계: ${o.current.stage}${o.current.meeting ? `  ·  회의: ${o.current.meeting}` : ''}`}</Text>
      </Box>
    )

    const office = Svg ? (
      <Svg
        source={officePixelSvg(o, sel)}
        alt="스토리기획팀 사무실: 직원 캐릭터, 지금 하는 일, 상태, 열정과 행복도, 회의실"
        isInteractive
      />
    ) : (
      <Box flexDirection="column">{textOffice(o, sel, Text)}</Box>
    )

    const toggle = (m: Member) => () => update($, selected, cur => (cur === m.name ? null : m.name))
    const nameTags = (
      <Box flexDirection="row" flexWrap="wrap">
        <Text dimColor>직원 고르기 </Text>
        {o.members.map(m => (
          <Button key={`seat-${m.id}`} onPress={toggle(m)} variant={sel === m.name ? 'primary' : 'secondary'}>
            {label(m)}
          </Button>
        ))}
      </Box>
    )

    const profile = selMember
      ? profileCard(
          o,
          selMember,
          E,
          () => update($, view, () => 'staff' as View),
          () => update($, selected, () => null),
        )
      : null

    const targetPress = (kind: string) => async () => {
      if (!selMember) {
        $.ui.toast('먼저 직원을 고르십시오.')
        return
      }
      await request($, kind, selMember)
    }

    const buttons = (
      <Box flexDirection="column" borderStyle="round" paddingX={1}>
        <Box flexDirection="row" flexWrap="wrap">
          <Text bold>업무 </Text>
          {WORK_BUTTONS.map(k => (
            <Button key={`w-${k}`} variant="primary" onPress={() => request($, k, null)}>
              {k}
            </Button>
          ))}
          <Text bold>  소통 </Text>
          <Button key="mailbox" onPress={() => update($, view, () => 'mailbox' as View)}>
            우체통
          </Button>
        </Box>
        <Box flexDirection="row" flexWrap="wrap">
          <Text bold>인사 </Text>
          {HR_GENERAL.map(k => (
            <Button key={`g-${k}`} onPress={() => request($, k, null)}>
              {k}
            </Button>
          ))}
          {HR_TARGET.map(k => (
            <Button key={`t-${k}`} onPress={targetPress(k)} dimColor={!selMember}>
              {k}
            </Button>
          ))}
        </Box>
        <Text dimColor>{selMember ? `대상: ${label(selMember)}` : '직원 대상 인사 버튼은 직원을 먼저 고른 뒤 누릅니다.'}</Text>
      </Box>
    )

    return (
      <Box flexDirection="column">
        {header}
        {office}
        {nameTags}
        {profile}
        <Box flexDirection="row" flexWrap="wrap">
          <Box flexDirection="column" flexGrow={3} minWidth={40}>
            {boardView(o, E)}
          </Box>
          <Box flexDirection="column" flexGrow={2} minWidth={30}>
            {timelineView(o, E)}
          </Box>
        </Box>
        {o.current.meeting ? minutesView(o, E) : null}
        {buttons}
      </Box>
    )
  })
}

type Entry = { time: string; text: string; m: Member }

function timeline(o: Office, only?: string): Entry[] {
  const out: Entry[] = []
  for (const m of o.members) {
    if (only && m.name !== only) continue
    for (const h of o.status[m.name]?.history ?? []) out.push({ time: h.time, text: h.text, m })
  }
  return out.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0))
}

function boardView(o: Office, E: any) {
  const { Box, Text } = E
  const byName = new Map(o.members.map(m => [m.name, m]))
  return (
    <Box flexDirection="column">
      <Text bold>작업보드</Text>
      {o.cards.length === 0 && (
        <Text dimColor>{o.current.project ? '등록된 업무 카드가 없습니다.' : '과제가 시작되면 업무 카드가 여기에 쌓입니다.'}</Text>
      )}
      {o.cards.length > 0 && (
        <Box flexDirection="row">
          {COLUMNS.map(col => {
            const cards = o.cards.filter(c => c.column === col)
            return (
              <Box key={`col-${col}`} flexDirection="column" flexGrow={1} width="25%" borderStyle="round" borderColor={COLUMN_COLOR[col]} paddingX={1}>
                <Text bold color={COLUMN_COLOR[col]}>{`${col} ${cards.length}`}</Text>
                {cards.map(c => {
                  const m = byName.get(c.assignee)
                  const color = lookOf(o, c.assignee).shirt
                  return (
                    <Box key={`card-${c.id}`} flexDirection="column" borderStyle="single" borderColor={color} paddingX={1}>
                      <Text>{c.title}</Text>
                      <Text color={color}>{`■ ${m ? label(m) : c.assignee}`}</Text>
                      {c.stage ? <Text dimColor>{c.stage}</Text> : null}
                    </Box>
                  )
                })}
              </Box>
            )
          })}
        </Box>
      )}
    </Box>
  )
}

function timelineView(o: Office, E: any) {
  const { Box, Text } = E
  const items = timeline(o).slice(0, 15)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1}>
      <Text bold>한 일 (최근 순)</Text>
      {items.length === 0 && <Text dimColor>아직 기록된 업무가 없습니다.</Text>}
      {items.map(it => (
        <Text>
          <Text dimColor>{`${it.time.slice(5)} `}</Text>
          <Text color={lookOf(o, it.m.name).shirt} bold>{`${it.m.rank} ${it.m.name} `}</Text>
          {it.text}
        </Text>
      ))}
    </Box>
  )
}

function minutesView(o: Office, E: any) {
  const { Box, Text, Markdown } = E
  const recent = o.minutes.slice(-12)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1}>
      <Text bold>{`회의록 · ${o.current.meeting} (원문, 발언 순)`}</Text>
      {recent.length === 0 && <Text dimColor>아직 기록된 발언이 없습니다.</Text>}
      {recent.map(mi => (
        <Markdown key={`mi-${mi.file}`} text={mi.text} />
      ))}
    </Box>
  )
}

function profileCard(o: Office, m: Member, E: any, open: () => unknown, clear: () => unknown) {
  const { Box, Text, Button } = E
  const st = o.status[m.name]
  const s = o.stats[m.name]
  const color = lookOf(o, m.name).shirt
  const done = timeline(o, m.name).slice(0, 5)
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
      <Text bold color={color}>{`${label(m)}${m.role ? ` (${m.role})` : ''}`}</Text>
      <Text>
        <Text color={STATE_COLOR[st?.state ?? '대기']} bold>{`[${st?.state ?? '대기'}] `}</Text>
        {st?.task ?? ''}
      </Text>
      {s && <Text dimColor>{`열정 ${s.열정} · 행복도 ${s.행복도} · 목표: ${s.목표.내용} (${s.목표.달성도}%)`}</Text>}
      <Text bold>한 일</Text>
      {done.length === 0 && <Text dimColor>기록 없음</Text>}
      {done.map(d => (
        <Text>{`· ${d.time.slice(5)} ${d.text}`}</Text>
      ))}
      <Box flexDirection="row">
        <Button key="open-staff" onPress={open}>
          인사 파일 전체
        </Button>
        <Button key="clear-sel" onPress={clear}>
          선택 해제
        </Button>
      </Box>
    </Box>
  )
}

// 그림을 못 그리는 화면(터미널)용 글자 배치도
function textOffice(o: Office, sel: string | null, Text: any) {
  return o.members.map(m => {
    const st = o.status[m.name]
    const s = o.stats[m.name]
    const rels = sel && sel !== m.name ? ` · 친밀도 ${o.pairs[`${sel}|${m.name}`] ?? o.pairs[`${m.name}|${sel}`] ?? '-'}` : ''
    return (
      <Text color={STATE_COLOR[st?.state ?? '대기']}>
        {`${label(m)}  [${st?.state ?? '대기'}] ${st?.task ?? ''}  열정 ${s?.열정 ?? '-'} 행복도 ${s?.행복도 ?? '-'}${rels}`}
      </Text>
    )
  })
}

async function staffView($: EngineInterface, o: Office, m: Member, E: any, back: unknown) {
  const { Box, Text, Markdown } = E
  const file = (await readText($, `${o.root}/company/staff/${m.name}.md`)) ?? '(인사 파일 없음)'
  const log = (await readText($, `${o.root}/company/staff/${m.name}-log.md`)) ?? ''
  const statLog = (await readText($, `${o.root}/company/stat-log.md`)) ?? ''
  const lines = statLog
    .split('\n')
    .filter(l => l.startsWith('|') && (l.includes(m.name) || l.includes('전원')))
    .slice(-10)
  const s = o.stats[m.name]
  const st = o.status[m.name]
  const done = timeline(o, m.name)
  const rel = o.members
    .filter(x => x.name !== m.name)
    .map(x => ({ x, v: o.pairs[`${m.name}|${x.name}`] ?? o.pairs[`${x.name}|${m.name}`] }))
  return (
    <Box flexDirection="column">
      {back}
      <Text bold size="heading">{label(m)}</Text>
      <Text color={STATE_COLOR[st?.state ?? '대기']}>{`현재: ${st?.state ?? '대기'} · ${st?.task ?? ''}${st?.updated ? ` (${st.updated})` : ''}`}</Text>
      {s && <Text>{`열정 ${s.열정} · 행복도 ${s.행복도} · 목표: ${s.목표.내용} (${s.목표.달성도}%)`}</Text>}
      <Box flexDirection="row" flexWrap="wrap">
        <Text dimColor>친밀도 </Text>
        {rel.map(({ x, v }) => (
          <Text color={v === undefined ? undefined : relColor(v)}>{`${x.name} ${v ?? '-'}  `}</Text>
        ))}
      </Box>
      <Text bold>한 일</Text>
      {done.length === 0 && <Text dimColor>기록 없음</Text>}
      {done.map(d => (
        <Text>{`· ${d.time} ${d.text}`}</Text>
      ))}
      <Markdown text={file} />
      {lines.length > 0 && (
        <Markdown text={`### 최근 수치 변동\n\n| 일시 | 대상 | 항목 | 변경 | 사건 | 근거 |\n|---|---|---|---|---|---|\n${lines.join('\n')}`} />
      )}
      <Markdown text={log} />
    </Box>
  )
}

async function mailboxView($: EngineInterface, root: string, E: any, back: unknown) {
  const { Box, Text, Button, Markdown } = E
  const dir = `${root}/company/mailbox`
  let files: string[] = []
  try {
    files = (await $.fs.list(dir))
      .filter(f => f.kind === 'file' && f.name.endsWith('.md'))
      .map(f => f.name)
      .sort()
      .reverse()
  } catch {
    files = []
  }
  const letters: { f: string; t: string }[] = []
  for (const f of files) letters.push({ f, t: (await readText($, `${dir}/${f}`)) ?? '' })

  const disclose = (f: string, t: string) => async () => {
    await $.prompt.submit({
      text: `[상황판 요청] 우체통 공개\n- 부장이 아래 우체통 글을 팀에 공개하기로 했습니다. 공개 범위는 부장에게 확인하십시오.\n- 파일: company/mailbox/${f}\n\n${t}`,
      consent: `부장이 우체통 글 ${f}을 공개하기로 했습니다.`,
    })
    $.ui.toast('공개 요청을 팀장에게 보냈습니다.')
  }

  return (
    <Box flexDirection="column">
      {back}
      <Text bold size="heading">우체통 (부장 전용)</Text>
      <Text dimColor>이 화면은 부장 화면에만 표시되며 팀장과 직원에게 전달되지 않습니다.</Text>
      {letters.length === 0 && <Text dimColor>받은 글이 없습니다.</Text>}
      {letters.map(({ f, t }) => (
        <Box key={`letter-${f}`} flexDirection="column">
          <Text bold>{f}</Text>
          <Markdown text={t} />
          <Button key={`open-${f}`} onPress={disclose(f, t)}>
            팀에 공개
          </Button>
        </Box>
      ))}
    </Box>
  )
}
