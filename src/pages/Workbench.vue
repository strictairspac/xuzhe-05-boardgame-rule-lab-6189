<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { meta } from '../core/workspace'
import type { Parameters } from '../core/types'
import { controls, scenarios } from '../domain/controls'
import { useWorkspace, workspace } from '../store'
import FieldInput from '../components/FieldInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const route = useRoute()
const scenarioIndex = ref(0)
const values = ref({ ...scenarios[0].values })
const excluded = ref<string[]>([])
const error = ref('')
const run = computed(() => app.state.runs[0])

const edition = computed(() => app.state.trial)
const source = ref<'draft' | 'edition'>(route.query.source === 'trial' && app.state.trial ? 'edition' : 'draft')
const editionValues = ref<Parameters>({
  weather: '晴天',
  start: app.state.trial?.config.start ?? '领信',
  finish: app.state.trial?.config.finish ?? '交信',
})

function choose(index: number) {
  scenarioIndex.value = index
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function toggle(id: string) {
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function switchSource(next: 'draft' | 'edition') {
  source.value = next
  error.value = ''
  if (next === 'edition' && edition.value) {
    editionValues.value = { weather: editionValues.value.weather, start: edition.value.config.start, finish: edition.value.config.finish }
  }
}
function submitDraft() {
  const selected = app.state.items.filter(item => !excluded.value.includes(item.id)).map(item => item.id)
  error.value = workspace.run(values.value, scenarios[scenarioIndex.value].name, selected)
}
function submitEdition() {
  if (!edition.value) {
    error.value = '已确认的试玩版不存在，请先在转移条目页确认印版。'
    return
  }
  error.value = workspace.runTrial(
    editionValues.value,
    `试玩版第${edition.value.version}版·${editionValues.value.weather}`,
    edition.value.id,
  )
}
function submit() {
  if (source.value === 'draft') submitDraft()
  else submitEdition()
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]" hint="选择方案与输入记录，生成可以复核的结果；也可按已确认的试玩版冻结规则推演判例。" />
    <div class="work-grid">
      <form class="panel" novalidate @submit.prevent="submit">
        <h2>演算方案</h2>
        <div class="source-switch" role="group" aria-label="推演来源" data-testid="run-source">
          <button type="button" class="source-tab" :class="{ active: source === 'draft' }" data-testid="run-source-draft"
            :aria-pressed="source === 'draft'" @click="switchSource('draft')">按原稿演算</button>
          <button type="button" class="source-tab" :class="{ active: source === 'edition' }"
            :disabled="!edition" :aria-pressed="source === 'edition'" data-testid="run-source-edition"
            @click="switchSource('edition')">
            <span>按已确认试玩版推演</span><span v-if="edition" class="source-tab-ver">（第 {{ edition.version }} 版）</span>
          </button>
        </div>

        <template v-if="source === 'draft'">
          <ScenarioPicker :active="scenarioIndex" @choose="choose" />
          <div class="form-grid compact">
            <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
              @change="values[field.key] = $event" />
          </div>
          <fieldset class="checklist"><legend>输入记录</legend>
            <label v-for="item in app.state.items" :key="item.id"><input type="checkbox" :checked="!excluded.includes(item.id)" @change="toggle(item.id)" />{{ item.name }}</label>
          </fieldset>
        </template>

        <template v-else>
          <div v-if="edition" class="edition-run-box" data-testid="edition-run-box">
            <div class="actions">
              <h3>试玩版第 {{ edition.version }} 版</h3>
              <StatusPill tone="good">规则快照已冻结 · {{ edition.rules.length }} 条</StatusPill>
            </div>
            <p>判例按确认时的清单与规则内容推演；此后原稿再编辑、再更新，都不会改变本版本的推演结果。</p>
            <div class="form-grid compact">
              <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="editionValues[field.key] ?? ''"
                @change="editionValues[field.key] = $event" />
            </div>
            <RouterLink class="app-link" to="/records">回到{{ meta.modules[1] }}调整或确认新版本</RouterLink>
          </div>
          <div v-else class="empty">暂无已确认的试玩版。<RouterLink class="app-link" to="/records">前往{{ meta.modules[1] }}选条确认</RouterLink></div>
        </template>

        <div class="actions">
          <AppButton primary type="submit" data-testid="run-submit" :disabled="app.state.role === 'reader' || (source === 'edition' && !edition)">{{ meta.action }}</AppButton>
          <RouterLink v-if="run" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
        </div>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
      </form>
      <div class="result-stack">
        <div v-if="run?.trialRef" class="run-edition-tag" data-testid="run-trial-ref">
          <StatusPill tone="good">来自试玩版第 {{ run.trialRef.version }} 版</StatusPill>
          <small>冻结候选指纹 {{ run.trialRef.fingerprint.slice(0, 8) }}，与当前原稿编辑无关</small>
        </div>
        <ResultPanel v-if="run" :result="run.result" />
        <section v-else class="panel"><h2>等待演算</h2><p>{{ meta.method }}</p></section>
      </div>
    </div>
  </main>
</template>
