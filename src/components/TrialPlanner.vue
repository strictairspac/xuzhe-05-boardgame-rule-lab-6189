<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportTrialEdition } from '../core/exports'
import { rowTime } from '../core/workspace'
import type { TrialConfig, TrialPlan, WeatherName } from '../core/types'
import { defaultTrialConfig, planTrial, trialFingerprint, WEATHERS } from '../domain/trial'
import { useWorkspace, workspace } from '../store'

const app = useWorkspace()

function cloneConfig(config: TrialConfig): TrialConfig {
  return {
    start: config.start,
    finish: config.finish,
    mandatoryIds: [...config.mandatoryIds],
    required: { 晴天: [...config.required['晴天']], 雨天: [...config.required['雨天']] },
  }
}

const config = ref<TrialConfig>(cloneConfig(app.state.trial?.config ?? defaultTrialConfig))
const candidate = ref<TrialPlan | null>(null)
const notice = ref('')
const confirmError = ref('')
const customState = ref<Record<WeatherName, string>>({ 晴天: '', 雨天: '' })

const items = computed(() => app.state.items)
const edition = computed(() => app.state.trial)

const knownStates = computed(() => {
  const states = new Set<string>()
  for (const item of items.value) {
    for (const key of ['from', 'to'] as const) {
      const value = String(item.values[key] ?? '').trim()
      if (value) states.add(value)
    }
  }
  return [...states].sort((a, b) => a.localeCompare(b, 'zh-CN'))
})

const currentFingerprint = computed(() => trialFingerprint(items.value, config.value))
const stale = computed(() => !candidate.value || candidate.value.fingerprint !== currentFingerprint.value)
const confirmedSame = computed(() =>
  Boolean(edition.value && candidate.value?.status === 'solution' && edition.value.plan.fingerprint === candidate.value.fingerprint),
)
const canConfirm = computed(() =>
  candidate.value?.status === 'solution' && !stale.value && app.state.role === 'operator' && !confirmedSame.value,
)

function touch() {
  confirmError.value = ''
  notice.value = ''
}

function toggleMandatory(id: string) {
  touch()
  const list = config.value.mandatoryIds
  config.value.mandatoryIds = list.includes(id) ? list.filter(value => value !== id) : [...list, id]
}

function toggleRequired(weather: WeatherName, state: string) {
  touch()
  const list = config.value.required[weather]
  config.value.required[weather] = list.includes(state) ? list.filter(value => value !== state) : [...list, state]
}

function addRequired(weather: WeatherName) {
  const state = customState.value[weather].trim()
  if (state && !config.value.required[weather].includes(state)) {
    config.value.required[weather] = [...config.value.required[weather], state]
  }
  customState.value[weather] = ''
  touch()
}

function removeRequired(weather: WeatherName, state: string) {
  touch()
  config.value.required[weather] = config.value.required[weather].filter(value => value !== state)
}

function setEndpoint(key: 'start' | 'finish', event: Event) {
  config.value[key] = (event.target as HTMLInputElement).value
  touch()
}

function recompute() {
  if (app.state.role === 'reader') return
  touch()
  try {
    candidate.value = planTrial(items.value, config.value)
  } catch (error) {
    candidate.value = null
    confirmError.value = '重算失败：' + (error instanceof Error ? error.message : '请检查规则条目内容。')
  }
}

function confirmEdition() {
  if (!candidate.value || !canConfirm.value) return
  const result = workspace.confirmTrial(candidate.value)
  if (!result.ok) {
    confirmError.value = result.error
    notice.value = ''
    return
  }
  confirmError.value = ''
  notice.value = result.reused
    ? `该候选已是当前确认的试玩版第 ${result.version} 版，未重复生成版本。`
    : `已保存为试玩版第 ${result.version} 版，共 ${candidate.value.count} 条规则。`
}

function ruleName(id: string) {
  return items.value.find(item => item.id === id)?.name ?? id
}

function ruleWhen(id: string) {
  return String(items.value.find(item => item.id === id)?.values.when ?? '—')
}

function pathText(steps: { action: string; from: string; to: string }[]) {
  return steps.map(step => `${step.action}（${step.from}→${step.to}）`).join(' → ')
}
</script>

<template>
  <section class="panel trial-panel" data-testid="trial-planner" aria-labelledby="trial-heading">
    <div class="trial-head">
      <div class="trial-head-copy">
        <h2 id="trial-heading">
          试玩版选条
          <StatusPill :tone="edition ? 'good' : 'neutral'" data-testid="trial-edition-pill">
            {{ edition ? `已确认第 ${edition.version} 版` : '尚无确认印版' }}
          </StatusPill>
        </h2>
        <p>印刷预算收紧：指定必留条目与晴雨各自的必到状态，两种天气共用一份清单。系统在全部满足条件的组合中选出规则数最少的一份；规则更新后旧候选失效，重新计算前不能确认。</p>
      </div>
      <div class="trial-head-actions">
        <AppButton primary data-testid="trial-recompute" :disabled="app.state.role === 'reader'" @click="recompute">重算最少规则</AppButton>
        <small v-if="app.state.role === 'reader'">访客仅可查看，不能计算或确认。</small>
      </div>
    </div>

    <div class="trial-grid">
      <div class="trial-config">
        <fieldset class="trial-fieldset" data-testid="trial-mandatory-field">
          <legend>必留条目 <span class="trial-count">{{ config.mandatoryIds.length }} 条</span></legend>
          <div class="checklist trial-mandatory" data-testid="trial-mandatory">
            <label v-for="item in items" :key="item.id" class="trial-rule-row">
              <input type="checkbox" :checked="config.mandatoryIds.includes(item.id)"
                :data-testid="`trial-mandatory-${item.id}`" @change="toggleMandatory(item.id)" />
              <span class="trial-rule-name">{{ item.name }}</span>
              <code class="trial-rule-id">{{ item.id }}</code>
              <span class="trial-when" :data-when="String(item.values.when)">{{ item.values.when }}</span>
            </label>
            <p v-if="!items.length" class="empty">原稿还没有转移条目，请先在上方表格新增。</p>
          </div>
        </fieldset>

        <div class="form-grid compact trial-endpoints">
          <label class="field"><span>各天气共用起点</span>
            <input :value="config.start" data-testid="trial-start" @input="setEndpoint('start', $event)" />
          </label>
          <label class="field"><span>验收终局</span>
            <input :value="config.finish" data-testid="trial-finish" @input="setEndpoint('finish', $event)" />
          </label>
        </div>

        <fieldset v-for="weather in WEATHERS" :key="weather" class="trial-fieldset" :data-testid="`trial-required-${weather}`">
          <legend>{{ weather }}必到状态 <span class="trial-count">{{ config.required[weather].length }} 个</span></legend>
          <div class="state-chips">
            <button v-for="state in config.required[weather]" :key="state" type="button" class="chip chip-on"
              :data-testid="`trial-required-chip-${weather}-${state}`" :aria-label="`移除${weather}必到状态 ${state}`"
              @click="removeRequired(weather, state)">
              {{ state }}<span aria-hidden="true">×</span>
            </button>
            <label v-for="state in knownStates" :key="state" class="chip chip-check"
              :class="{ on: config.required[weather].includes(state) }">
              <input type="checkbox" :checked="config.required[weather].includes(state)"
                :data-testid="`trial-state-${weather}-${state}`" @change="toggleRequired(weather, state)" />
              {{ state }}
            </label>
          </div>
          <div class="trial-add-state">
            <input v-model="customState[weather]" :placeholder="`添加${weather}必到状态（如新增地名）`"
              :data-testid="`trial-custom-${weather}`" @keydown.enter.prevent="addRequired(weather)" />
            <AppButton secondary @click="addRequired(weather)">添加</AppButton>
          </div>
        </fieldset>
      </div>

      <div class="trial-result">
        <section v-if="edition" class="trial-edition" data-testid="trial-edition">
          <div class="trial-section-head">
            <h3>当前试玩版 · 第 {{ edition.version }} 版</h3>
            <StatusPill tone="good">已确认保存</StatusPill>
          </div>
          <p class="trial-meta">{{ rowTime(edition.confirmedAt) }} · 印版 {{ edition.rules.length }} 条规则 · 候选指纹 {{ edition.plan.fingerprint.slice(0, 8) }}</p>
          <ul class="trial-pick-list">
            <li v-for="ruleId in edition.plan.selectedIds" :key="ruleId">
              <code>{{ ruleId }}</code><span class="trial-pick-name">{{ ruleName(ruleId) }}</span>
              <span class="trial-when">{{ ruleWhen(ruleId) }}</span>
              <span v-if="edition.config.mandatoryIds.includes(ruleId)" class="pill">必留</span>
            </li>
          </ul>
          <div class="actions action-row">
            <RouterLink class="app-link" to="/workbench?source=trial" data-testid="trial-goto-run">按已确认版本推演判例 →</RouterLink>
            <AppButton secondary data-testid="trial-export" @click="exportTrialEdition(edition)">导出印版清单</AppButton>
          </div>
        </section>

        <section v-if="candidate" class="trial-candidate"
          :data-testid="candidate.status === 'solution' ? 'trial-candidate-solution' : 'trial-candidate-infeasible'">
          <div class="trial-section-head">
            <h3>{{ candidate.status === 'solution' ? `最少清单：${candidate.count} 条规则` : '当前配置下无解' }}</h3>
            <StatusPill :tone="candidate.status === 'solution' ? 'good' : 'warn'">
              {{ candidate.status === 'solution' ? '可行候选' : '无可行组合' }}
            </StatusPill>
          </div>

          <p v-if="stale" class="stale-banner" role="status" data-testid="trial-stale">
            规则或必到要求已更新，旧候选已失效；请重新计算，重算完成前不能确认。
          </p>

          <ul v-if="candidate.reasons.length" class="trial-reasons" data-testid="trial-reasons">
            <li v-for="(reason, index) in candidate.reasons" :key="index">{{ reason }}</li>
          </ul>

          <div v-for="report in candidate.reports" :key="report.weather" class="trial-report"
            :data-testid="`trial-report-${report.weather}`">
            <div class="trial-report-head">
              <strong>{{ report.weather }}</strong>
              <StatusPill :tone="report.ok ? 'good' : 'warn'">{{ report.ok ? '约束全部满足' : '存在未满足项' }}</StatusPill>
              <small>本天气启用 {{ report.edgeCount }} 条 · 起点覆盖 {{ report.reachable.length }} 个状态</small>
            </div>
            <ul class="trial-checks">
              <li :class="report.requiredMissing.length ? 'is-bad' : 'is-ok'">
                必到状态覆盖：
                <template v-if="!report.required.length">未指定必到状态</template>
                <template v-else-if="!report.requiredMissing.length">
                  {{ report.required.join('、') }} 均能从「{{ candidate.config.start }}」到达
                </template>
                <template v-else>无法到达 {{ report.requiredMissing.join('、') }}</template>
              </li>
              <li :class="report.traps.length ? 'is-bad' : 'is-ok'">
                可达状态通交信：
                <template v-if="report.traps.length">死路 {{ report.traps.join('、') }}</template>
                <template v-else>所有可达状态都能抵达「{{ candidate.config.finish }}」</template>
              </li>
              <li :class="report.conflicts.length ? 'is-bad' : 'is-ok'">
                动作无多义：
                <template v-if="report.conflicts.length">
                  {{ report.conflicts.map(conflict => `${conflict.from} · ${conflict.action} → ${conflict.destinations.join(' / ')}`).join('；') }}
                </template>
                <template v-else>同一状态同一动作后继唯一</template>
              </li>
              <li v-if="report.finishReachable" class="is-ok">
                最短终局路径：{{ report.finishPath.length }} 步<template v-if="report.finishPath.length">（{{ pathText(report.finishPath) }}）</template>
              </li>
            </ul>
          </div>

          <div v-if="candidate.status === 'solution'" class="trial-pick">
            <h4>共用印版清单（{{ candidate.count }} 条）</h4>
            <ul class="trial-pick-list">
              <li v-for="ruleId in candidate.selectedIds" :key="ruleId">
                <code>{{ ruleId }}</code><span class="trial-pick-name">{{ ruleName(ruleId) }}</span>
                <span class="trial-when">{{ ruleWhen(ruleId) }}</span>
                <span v-if="config.mandatoryIds.includes(ruleId)" class="pill">必留</span>
              </li>
            </ul>
          </div>

          <div class="actions action-row trial-confirm-row">
            <AppButton primary data-testid="trial-confirm" :disabled="!canConfirm" @click="confirmEdition">
              {{ confirmedSame ? `已确认第 ${edition?.version ?? 0} 版` : '确认印版' }}
            </AppButton>
            <span v-if="stale && candidate.status === 'solution'" class="trial-lock-hint">候选已失效，确认按钮已锁定</span>
            <span v-else-if="app.state.role !== 'operator'" class="trial-lock-hint">请切换到录入员身份确认印版</span>
            <span v-else-if="confirmedSame" class="trial-lock-hint">该候选与当前确认版本一致，重试不会重复生成版本</span>
          </div>
          <p v-if="confirmError" class="feedback" role="alert" data-testid="trial-confirm-error">{{ confirmError }}</p>
          <p v-if="notice" class="trial-notice" role="status" data-testid="trial-notice">{{ notice }}</p>
          <p v-if="candidate.status === 'infeasible' && edition" class="trial-keep" data-testid="trial-keep-edition">
            本次无解，已保留原试玩版第 {{ edition.version }} 版；调整必留条目、必到状态或原稿规则后重新计算即可。
          </p>
        </section>

        <section v-else class="trial-empty" data-testid="trial-empty">
          <h3>等待计算候选</h3>
          <p>在左侧指定必留条目与晴雨必到状态后，点击「重算最少规则」。求解按规则数量递增枚举，第一个满足晴雨双约束的组合即最少清单；计算不会改动已确认的试玩版。</p>
          <ul class="trial-hints">
            <li>晴天按「任何 + 晴天」、雨天按「任何 + 雨天」激活同一份清单中的规则。</li>
            <li>约束：领信可达每个必到状态；所有可达状态能到交信；同一状态同一动作无多义后继。</li>
            <li>确认保存失败或重算无解时，原试玩版保持不变。</li>
          </ul>
        </section>
      </div>
    </div>
  </section>
</template>
