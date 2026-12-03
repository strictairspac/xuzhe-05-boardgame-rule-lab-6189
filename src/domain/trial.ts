import type {
  Item,
  TrialConfig,
  TrialConflict,
  TrialPathStep,
  TrialPlan,
  WeatherName,
  WeatherReport,
} from '../core/types'

export const WEATHERS: WeatherName[] = ['晴天', '雨天']
export const TRIAL_START = '领信'
export const TRIAL_FINISH = '交信'

export const defaultTrialConfig: TrialConfig = {
  start: TRIAL_START,
  finish: TRIAL_FINISH,
  mandatoryIds: [],
  required: { 晴天: ['翻山', '骑楼'], 雨天: ['避雨'] },
}

type Rule = {
  id: string
  name: string
  from: string
  to: string
  action: string
  when: string
}

type Edge = TrialPathStep

function compareId(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

/** 把原稿条目规范化为可计算的转移边，并按 id 给出稳定顺序。 */
export function normalizeRules(items: Item[]): Rule[] {
  return items
    .map(item => ({
      id: item.id,
      name: item.name,
      from: String(item.values.from ?? '').trim(),
      to: String(item.values.to ?? '').trim(),
      action: String(item.values.action ?? '').trim(),
      when: String(item.values.when ?? '任何').trim() || '任何',
    }))
    .filter(rule => rule.id && rule.from && rule.to && rule.action)
    .sort((a, b) => compareId(a.id, b.id))
}

export function appliesTo(when: string, weather: WeatherName) {
  return when === '任何' || when === weather
}

/** 稳定的规范化 JSON（对象键排序、数组保序），用于候选指纹。 */
export function canonicalString(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return '[' + value.map(canonicalString).join(',') + ']'
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  return '{' + keys.map(key => JSON.stringify(key) + ':' + canonicalString(record[key])).join(',') + '}'
}

/** cyrb53 变体，返回 16 位十六进制摘要。 */
export function hashString(input: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

export function ruleSignature(items: Item[]): string {
  return hashString(canonicalString(items.map(item => ({
    id: item.id,
    name: item.name,
    group: item.group,
    note: item.note,
    values: item.values,
  }))))
}

export function normalizeConfig(config: TrialConfig): TrialConfig {
  const cleanList = (list: string[] | undefined) => [...new Set((list ?? []).map(value => String(value).trim()).filter(Boolean))]
  return {
    start: String(config.start ?? '').trim(),
    finish: String(config.finish ?? '').trim(),
    mandatoryIds: cleanList(config.mandatoryIds),
    required: {
      晴天: cleanList(config.required?.['晴天']),
      雨天: cleanList(config.required?.['雨天']),
    },
  }
}

/** 候选内容指纹：原稿规则内容 + 求解配置；任一变化都会得到新指纹。 */
export function trialFingerprint(items: Item[], config: TrialConfig): string {
  return hashString('trial-edition-v1|' + ruleSignature(items) + '|' + canonicalString(normalizeConfig(config)))
}

type BfsParent = { step: Edge; from: string } | null

function buildAdjacency(edges: Edge[]): Map<string, Edge[]> {
  const outgoing = new Map<string, Edge[]>()
  for (const edge of edges) {
    const group = outgoing.get(edge.from)
    if (group) group.push(edge)
    else outgoing.set(edge.from, [edge])
  }
  return outgoing
}

function bfs(start: string, outgoing: Map<string, Edge[]>): Map<string, BfsParent> {
  const parents = new Map<string, BfsParent>([[start, null]])
  const queue = [start]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const state = queue[cursor]
    for (const step of outgoing.get(state) ?? []) {
      if (parents.has(step.to)) continue
      parents.set(step.to, { step, from: state })
      queue.push(step.to)
    }
  }
  return parents
}

function reconstruct(parents: Map<string, BfsParent>, target: string): TrialPathStep[] {
  const path: TrialPathStep[] = []
  let current = target
  const seen = new Set<string>()
  while (current !== undefined) {
    const parent = parents.get(current)
    if (!parent) break
    path.unshift(parent.step)
    if (seen.has(parent.from)) break
    seen.add(parent.from)
    current = parent.from
  }
  return path
}

/** 检查单一天气下，选定规则集是否满足全部约束。 */
export function analyzeWeather(
  rules: Rule[],
  selectedIds: ReadonlySet<string>,
  weather: WeatherName,
  start: string,
  finish: string,
  required: string[],
): WeatherReport {
  const active: Edge[] = rules
    .filter(rule => selectedIds.has(rule.id) && appliesTo(rule.when, weather))
    .map(rule => ({ id: rule.id, action: rule.action, from: rule.from, to: rule.to }))

  const outgoing = buildAdjacency(active)
  const forward = bfs(start, outgoing)
  const reverseOutgoing = buildAdjacency(active.map(edge => ({ ...edge, from: edge.to, to: edge.from })))
  const backward = bfs(finish, reverseOutgoing)

  const reachable = [...forward.keys()]
  const finishable = [...backward.keys()]
  const finishReachable = forward.has(finish)
  const finishPath = finishReachable ? reconstruct(forward, finish) : []

  const requiredUnique = [...new Set(required.map(value => value.trim()).filter(Boolean))]
  const requiredMissing = requiredUnique.filter(state => !forward.has(state))
  const requiredPaths: Record<string, TrialPathStep[]> = {}
  for (const state of requiredUnique) {
    if (forward.has(state)) requiredPaths[state] = reconstruct(forward, state)
  }

  const traps = reachable.filter(state => !backward.has(state))

  const ambiguity = new Map<string, { from: string; action: string; destinations: Set<string> }>()
  for (const edge of active) {
    const key = JSON.stringify([edge.from, edge.action])
    let entry = ambiguity.get(key)
    if (!entry) {
      entry = { from: edge.from, action: edge.action, destinations: new Set() }
      ambiguity.set(key, entry)
    }
    entry.destinations.add(edge.to)
  }
  const conflicts: TrialConflict[] = [...ambiguity.values()]
    .filter(entry => entry.destinations.size > 1)
    .map(entry => ({ from: entry.from, action: entry.action, destinations: [...entry.destinations].sort(compareId) }))
    .sort((a, b) => compareId(a.from + a.action, b.from + b.action))

  const reasons: string[] = []
  for (const state of requiredMissing) {
    reasons.push(`${weather}：必到状态「${state}」从起点「${start}」不可达。`)
  }
  if (traps.length) {
    reasons.push(`${weather}：${traps.length} 个从「${start}」可达的状态无法抵达终局「${finish}」：${traps.join('、')}。`)
  }
  for (const conflict of conflicts) {
    reasons.push(`${weather}：同一状态同一动作出现多义后继「${conflict.from} · ${conflict.action}」→ ${conflict.destinations.join(' / ')}。`)
  }

  return {
    weather,
    edgeCount: active.length,
    reachable: reachable.sort(compareId),
    finishable: finishable.sort(compareId),
    required: requiredUnique,
    requiredMissing,
    traps: traps.sort(compareId),
    conflicts,
    finishReachable,
    finishPath,
    requiredPaths,
    ok: reasons.length === 0,
    reasons,
  }
}

export type SelectionCheck = { reports: WeatherReport[]; ok: boolean; reasons: string[]; checks: number }

export function checkSelection(rules: Rule[], selectedIds: ReadonlySet<string>, config: TrialConfig, checks = 0): SelectionCheck {
  const reports = WEATHERS.map(weather => analyzeWeather(
    rules,
    selectedIds,
    weather,
    config.start,
    config.finish,
    config.required[weather],
  ))
  return {
    reports,
    ok: reports.every(report => report.ok),
    reasons: reports.flatMap(report => report.reasons),
    checks,
  }
}

function infeasiblePlan(
  config: TrialConfig,
  items: Item[],
  reasons: string[],
  reports: WeatherReport[],
  checks: number,
  at: string,
): TrialPlan {
  return {
    fingerprint: trialFingerprint(items, config),
    signature: ruleSignature(items),
    status: 'infeasible',
    selectedIds: [],
    count: 0,
    config,
    computedAt: at,
    reports,
    reasons,
    checks,
  }
}

/** 按字典序枚举 k 元组合；visit 返回 false 时提前终止。 */
function forEachCombination(total: number, k: number, visit: (indices: number[]) => boolean): boolean {
  const chosen: number[] = []
  const recurse = (start: number): boolean => {
    if (chosen.length === k) return visit([...chosen])
    const remaining = k - chosen.length
    for (let i = start; i <= total - remaining; i += 1) {
      chosen.push(i)
      if (!recurse(i + 1)) return false
      chosen.pop()
    }
    return true
  }
  return recurse(0)
}

/**
 * 求两种天气共用的最少规则清单。
 *
 * 目标：在必须包含全部必留条目前提下，最小化选中规则数；
 * 约束（晴、雨分别按「任何 + 本天气」激活）：
 *  1. 起点可达每个必到状态；
 *  2. 所有起点可达状态都能抵达终局；
 *  3. 同一状态 + 同一动作只有一个后继。
 * 按规则 id 规范序、按数量递增枚举，第一个可行组合即全局最优，
 * 同数量时取字典序最小的清单，保证结果可复现。
 */
export function planTrial(items: Item[], configInput: TrialConfig, at: string = new Date().toISOString()): TrialPlan {
  const config = normalizeConfig(configInput)
  const fingerprint = trialFingerprint(items, config)
  const signature = ruleSignature(items)
  const base = { fingerprint, signature, config, computedAt: at }

  if (!config.start || !config.finish) {
    return { ...base, status: 'infeasible', selectedIds: [], count: 0, reports: [], checks: 0,
      reasons: ['请先填写各天气共用的起点（领信）和验收终局（交信）。'] }
  }

  const rules = normalizeRules(items)
  const ruleById = new Map(rules.map(rule => [rule.id, rule]))
  const itemById = new Map(items.map(item => [item.id, item]))

  // 必留条目校验：不存在或内容不完整都不可能形成有效印版。
  const mandatoryProblems: string[] = []
  const mandatoryIds: string[] = []
  for (const id of config.mandatoryIds) {
    const rule = ruleById.get(id)
    if (rule) {
      mandatoryIds.push(id)
      continue
    }
    const item = itemById.get(id)
    if (item) {
      mandatoryProblems.push(`必留条目「${item.name || id}」缺少起始状态、目标状态或玩家动作，无法编入试玩版。`)
    } else {
      mandatoryProblems.push(`必留条目「${id}」已从原稿删除，请重新指定必留条目。`)
    }
  }
  if (mandatoryProblems.length) {
    return { ...base, status: 'infeasible', selectedIds: [], count: 0, reports: [], checks: 0, reasons: mandatoryProblems }
  }

  const mandatorySet = new Set(mandatoryIds)

  // 必留集合自身的多义冲突无法通过增选规则消除，直接无解。
  const mandatoryCheck = checkSelection(rules, mandatorySet, config)
  const mandatoryConflicts = mandatoryCheck.reports.flatMap(report => report.conflicts.map(conflict =>
    `${report.weather}：必留规则已造成多义后继「${conflict.from} · ${conflict.action}」→ ${conflict.destinations.join(' / ')}。`))
  if (mandatoryConflicts.length) {
    return infeasiblePlan(config, items, mandatoryConflicts, mandatoryCheck.reports, 1, at)
  }

  const allIds = rules.map(rule => rule.id)
  const universeCheck = checkSelection(rules, new Set(allIds), config)

  // 全量规则都满足不了的可达性硬约束，任何子集都不可能满足。
  const blockers: string[] = []
  for (const report of universeCheck.reports) {
    for (const state of report.requiredMissing) {
      blockers.push(`${report.weather}：即使启用全部规则，必到状态「${state}」仍无法从「${config.start}」到达。`)
    }
    if (!report.finishReachable && config.start !== config.finish) {
      blockers.push(`${report.weather}：即使启用全部规则，也没有从「${config.start}」到「${config.finish}」的转移路径。`)
    }
  }
  if (blockers.length) {
    return infeasiblePlan(config, items, blockers, universeCheck.reports, universeCheck.checks, at)
  }

  const optional = rules.filter(rule => !mandatorySet.has(rule.id))
  const orderIndex = new Map(rules.map((rule, index) => [rule.id, index]))
  let checks = 0
  let solution: { ids: string[]; reports: WeatherReport[] } | undefined

  // 数量从必留条数开始递增：首个可行解即最少规则解。
  for (let add = 0; add <= optional.length && !solution; add += 1) {
    forEachCombination(optional.length, add, (indices) => {
      checks += 1
      const selected = new Set<string>(mandatoryIds)
      for (const index of indices) selected.add(optional[index].id)
      const checked = checkSelection(rules, selected, config, checks)
      checks = checked.checks
      if (checked.ok) {
        const ids = [...selected].sort((a, b) => (orderIndex.get(a)! - orderIndex.get(b)!))
        solution = { ids, reports: checked.reports }
        return false
      }
      return true
    })
  }

  if (solution) {
    return {
      ...base,
      status: 'solution',
      selectedIds: solution.ids,
      count: solution.ids.length,
      reports: solution.reports,
      reasons: [],
      checks,
    }
  }

  return infeasiblePlan(
    config,
    items,
    [
      `已枚举全部 ${rules.length} 条规则的共用组合，没有同时满足晴雨两类约束的清单。`,
      ...universeCheck.reasons,
    ],
    universeCheck.reports,
    checks,
    at,
  )
}

/** 供界面按 id 查规则展示信息。 */
export function describeRule(items: Item[], id: string): { name: string; when: string } {
  const item = items.find(candidate => candidate.id === id)
  return {
    name: item?.name ?? id,
    when: String(item?.values.when ?? '—'),
  }
}
