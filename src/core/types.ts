export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type WeatherName = '晴天' | '雨天'
export type TrialConfig = {
  start: string
  finish: string
  mandatoryIds: string[]
  required: Record<WeatherName, string[]>
}
export type TrialPathStep = { id: string; action: string; from: string; to: string }
export type TrialConflict = { from: string; action: string; destinations: string[] }
export type WeatherReport = {
  weather: WeatherName
  edgeCount: number
  reachable: string[]
  finishable: string[]
  required: string[]
  requiredMissing: string[]
  traps: string[]
  conflicts: TrialConflict[]
  finishReachable: boolean
  finishPath: TrialPathStep[]
  requiredPaths: Record<string, TrialPathStep[]>
  ok: boolean
  reasons: string[]
}
export type TrialPlanStatus = 'solution' | 'infeasible'
export type TrialPlan = {
  fingerprint: string
  signature: string
  status: TrialPlanStatus
  selectedIds: string[]
  count: number
  config: TrialConfig
  computedAt: string
  reports: WeatherReport[]
  reasons: string[]
  checks: number
}
export type TrialEdition = {
  id: string
  version: number
  confirmedAt: string
  config: TrialConfig
  plan: TrialPlan
  rules: Item[]
  signature: string
}
export type TrialRef = { editionId: string; version: number; fingerprint: string }
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result; trialRef?: TrialRef }
export type Handoff = { runId: string; at: string; note: string }
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role; trial?: TrialEdition }
