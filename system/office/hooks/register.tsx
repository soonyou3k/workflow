// 스토리기획팀 상황판과 접근 차단 장치. 작성: 시스템 구축 담당(과장 한도윤)
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { View } from '../types'
import { findRoot, kst, label, loadOffice, readJson, readText, STAGES, type Member, type Office } from './data'
import { judge, type Who } from './gate'
import { meetingSvg, officeSvg, relColor, STATE_COLOR } from './svg'

const PANE = 'office'
const TITLE = '스토리기획팀 상황판'

const view = atom({ plugin: 'office', key: 'view' } as const, 'office' as View)
const selected = atom({ plugin: 'office', key: 'selected' } as const, null as string | null)
const showAll = atom({ plugin: 'office', key: 'showAll' } as const, false)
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
  return m ? { kind: 'staff', name: m.name, rank: m.rank } : { kind: 'staff', name: '\u0000', rank: '\u0000' }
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
    void $.ui.open({ id: PANE, title: TITLE })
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
    const cwd = await $.session.cwd()
    const verdict = await judge(who, e.tool, input, {
      root: r,
      cwd,
      stage: cur.stage ?? '대기',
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
    const T = $.ui.resolve(e) as unknown as Record<string, (props: Record<string, unknown>, ...children: unknown[]) => unknown>
    const { Box, Text, Button, Markdown } = T as any
    const Svg = (T as any).Svg as any

    await read($, tick)
    const v = await read($, view)
    const sel = await read($, selected)
    const all = await read($, showAll)
    const r = await getRoot($)
    const o = await loadOffice($, r)
    const selMember = o.members.find(m => m.name === sel) ?? null

    const flow = (
      <Box flexDirection="row" flexWrap="wrap">
        <Text dimColor>{o.current.project ? `과제: ${o.current.project}  ` : '과제 없음  '}</Text>
        {STAGES.map((s, i) => (
          <Text bold={s === o.current.stage} color={s === o.current.stage ? '#d07a1f' : undefined} dimColor={s !== o.current.stage}>
            {i > 0 ? ' → ' : ''}
            {s === o.current.stage ? `[${s}]` : s}
          </Text>
        ))}
      </Box>
    )

    const pick = (m: Member) => async () => {
      await update($, selected, () => m.name)
      await update($, view, () => 'staff' as View)
    }

    const seatButtons = (
      <Box flexDirection="row" flexWrap="wrap">
        {o.members.map(m => (
          <Button key={`seat-${m.id}`} onPress={pick(m)} variant={sel === m.name ? 'primary' : 'secondary'}>
            {label(m)}
          </Button>
        ))}
      </Box>
    )

    const targetPress = (kind: string) => async () => {
      if (!selMember) {
        $.ui.toast('먼저 배치도에서 직원을 고르십시오.')
        return
      }
      await request($, kind, selMember)
    }

    const buttons = (
      <Box flexDirection="column">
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
        <Text dimColor>
          {selMember ? `선택: ${label(selMember)} (인사 버튼은 이 직원에게 적용됩니다)` : '직원 대상 인사 버튼은 직원을 먼저 고른 뒤 누릅니다.'}
        </Text>
      </Box>
    )

    const back = (
      <Button key="back" onPress={() => update($, view, () => 'office' as View)}>
        ← 배치도로
      </Button>
    )

    let body: unknown

    if (v === 'mailbox') {
      body = await mailboxView($, r, { Box, Text, Button, Markdown }, back)
    } else if (v === 'staff' && selMember) {
      body = await staffView($, o, selMember, { Box, Text, Markdown }, back)
    } else if (o.current.meeting) {
      const recent = o.minutes.slice(-30)
      body = (
        <Box flexDirection="column">
          {Svg ? <Svg source={meetingSvg(o)} alt={`회의실: ${o.current.meeting}, 발언 ${o.minutes.length}건`} /> : <Text bold>회의실 · {o.current.meeting}</Text>}
          <Text bold>회의록 (원문, 발언 순)</Text>
          {recent.length === 0 && <Text dimColor>아직 기록된 발언이 없습니다.</Text>}
          {recent.map(mi => (
            <Markdown key={`mi-${mi.file}`} text={mi.text} />
          ))}
        </Box>
      )
    } else if (Svg) {
      body = (
        <Box flexDirection="column">
          <Svg source={officeSvg(o, sel, all)} alt="스토리기획팀 사무실 배치도: 직원별 자리, 상태, 열정, 행복도, 친밀도 선" />
          <Box flexDirection="row">
            <Button key="toggle-all" onPress={() => update($, showAll, x => !x)}>
              {all ? '친밀도 숫자 감추기' : '친밀도 숫자 전체 보기'}
            </Button>
            {sel && (
              <Button key="clear-sel" onPress={() => update($, selected, () => null)}>
                선택 해제
              </Button>
            )}
          </Box>
        </Box>
      )
    } else {
      body = <Box flexDirection="column">{textOffice(o, sel, Text)}</Box>
    }

    return (
      <Box flexDirection="column">
        {flow}
        {body}
        <Text bold>자리 (누르면 인사 파일)</Text>
        {seatButtons}
        {buttons}
      </Box>
    )
  })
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
  const rel = o.members
    .filter(x => x.name !== m.name)
    .map(x => {
      const v = o.pairs[`${m.name}|${x.name}`] ?? o.pairs[`${x.name}|${m.name}`]
      return { x, v }
    })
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
      <Markdown text={file} />
      {lines.length > 0 && <Markdown text={`### 최근 수치 변동\n\n| 일시 | 대상 | 항목 | 변경 | 사건 | 근거 |\n|---|---|---|---|---|---|\n${lines.join('\n')}`} />}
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
