import { meta } from './workspace'
import type { State, TrialEdition } from './types'

const key = meta.slug + ':workspace:v1'

function normalizeTrial(value: unknown): TrialEdition | undefined {
  if (!value || typeof value !== 'object') return undefined
  const trial = value as Partial<TrialEdition>
  if (typeof trial.id !== 'string' || typeof trial.version !== 'number' || !trial.plan || !trial.config) return undefined
  if (!Array.isArray(trial.plan.selectedIds) || !Array.isArray(trial.rules)) return undefined
  if (trial.plan.status !== 'solution' || !trial.plan.fingerprint) return undefined
  return trial as TrialEdition
}

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as State | null
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    if (data.trial !== undefined) data.trial = normalizeTrial(data.trial)
    return data
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
