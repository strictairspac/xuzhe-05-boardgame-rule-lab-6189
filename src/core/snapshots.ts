import { evaluate } from '../domain/analysis'
import type { Item, Parameters, Snapshot, TrialRef } from './types'

export function createSnapshot(items: Item[], values: Parameters, scenario: string, trialRef?: TrialRef): Snapshot {
  const inputs = items.map(item => item.name + ' · ' + item.id)
  const parameters = { ...values }
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    scenario, parameters, inputs,
    result: evaluate(items, parameters),
    ...(trialRef ? { trialRef } : {}),
  }
}
