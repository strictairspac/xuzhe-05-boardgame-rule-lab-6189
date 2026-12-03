import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { planTrial } from '../domain/trial'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, Role, State, TrialEdition, TrialPlan } from './types'

export type ConfirmTrialResult = { ok: boolean; error: string; version: number; reused: boolean }

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    /** 确认候选为当前试玩版：内容指纹未变且已确认过同一候选时不重复生成版本。 */
    confirmTrial(planInput: TrialPlan): ConfirmTrialResult {
      const previousVersion = current.trial?.version ?? 0
      if (current.role !== 'operator') return { ok: false, error: '当前身份仅可由录入员确认试玩版。', version: previousVersion, reused: false }
      // 界面传入的是 Vue 响应式代理，结构化克隆会拒绝；先归一化为纯数据。
      const plan: TrialPlan = JSON.parse(JSON.stringify(planInput)) as TrialPlan
      if (plan.status !== 'solution' || (plan.selectedIds.length === 0 && plan.config.start !== plan.config.finish)) {
        return { ok: false, error: '候选不是可行的最少清单，无法确认印版。', version: previousVersion, reused: false }
      }
      // 数据层再校验一次：候选必须仍对应当前原稿规则，防止旧候选被直接提交。
      const fresh = planTrial(current.items, plan.config)
      if (fresh.fingerprint !== plan.fingerprint || fresh.status !== 'solution') {
        return { ok: false, error: '规则或必到要求已更新，旧候选已失效，请重新计算后再确认。', version: previousVersion, reused: false }
      }
      if (current.trial && current.trial.plan.fingerprint === plan.fingerprint) {
        return { ok: true, error: '', version: current.trial.version, reused: true }
      }
      const version = previousVersion + 1
      const edition: TrialEdition = {
        id: crypto.randomUUID(),
        version,
        confirmedAt: new Date().toISOString(),
        config: plan.config,
        plan,
        rules: current.items
          .filter(item => plan.selectedIds.includes(item.id))
          .map(item => ({ ...item, values: { ...item.values } })),
        signature: plan.signature,
      }
      const error = commit({ ...current, trial: edition })
      if (error) return { ok: false, error, version: previousVersion, reused: false }
      return { ok: true, error: '', version, reused: false }
    },
    /** 按已确认试玩版的冻结规则快照推演判例；原稿之后再编辑也不影响。 */
    runTrial(parameters: Parameters, scenario: string, editionId: string) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const edition = current.trial
      if (!edition || edition.id !== editionId) return '已确认的试玩版不存在，请先在转移条目页确认印版。'
      if (!edition.rules.length && edition.config.start !== edition.config.finish) return '该试玩版没有可推演的规则。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(edition.rules, parameters, scenario, {
          editionId: edition.id,
          version: edition.version,
          fingerprint: edition.plan.fingerprint,
        })
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '判例推演未完成，请检查试玩版规则和推演参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
