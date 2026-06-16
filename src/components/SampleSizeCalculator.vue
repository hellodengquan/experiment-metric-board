<template>
  <div class="ssc-panel">
    <div class="panel-header">
      <h3 class="panel-title">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="title-icon">
          <path d="M9 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-4"/>
          <path d="M9 11V7a3 3 0 0 1 6 0v4"/>
        </svg>
        样本量计算器 & 最小可检测效应
      </h3>
      <div class="mode-tabs">
        <button
          :class="['tab-btn', { active: mode === 'calc' }]"
          @click="mode = 'calc'"
        >计算样本量</button>
        <button
          :class="['tab-btn', { active: mode === 'mde' }]"
          @click="mode = 'mde'"
        >最小可检测效应</button>
      </div>
    </div>

    <div class="panel-body">
      <div class="mode-selector">
        <label class="radio-chip">
          <input type="radio" v-model="metricType" value="proportion" />
          <span>比例类指标 (转化率/点击率)</span>
        </label>
        <label class="radio-chip">
          <input type="radio" v-model="metricType" value="mean" />
          <span>均值类指标 (时长/金额)</span>
        </label>
      </div>

      <div class="params-grid">
        <div class="param-field">
          <label class="param-label">显著性水平 α</label>
          <select v-model="alpha" class="param-select">
            <option :value="0.01">0.01 (99% 置信)</option>
            <option :value="0.05">0.05 (95% 置信)</option>
            <option :value="0.10">0.10 (90% 置信)</option>
          </select>
        </div>
        <div class="param-field">
          <label class="param-label">统计功效 Power</label>
          <select v-model="power" class="param-select">
            <option :value="0.70">0.70 (70%)</option>
            <option :value="0.80">0.80 (80%)</option>
            <option :value="0.90">0.90 (90%)</option>
            <option :value="0.95">0.95 (95%)</option>
          </select>
        </div>

        <template v-if="metricType === 'proportion'">
          <div class="param-field">
            <label class="param-label">基线转化率 p₁</label>
            <div class="param-input-row">
              <input
                type="number"
                v-model.number="baseProportion"
                class="param-input"
                step="0.1"
                min="0.01" max="99.99"
              />
              <span class="param-unit">%</span>
            </div>
          </div>
          <div class="param-field" v-if="mode === 'calc'">
            <label class="param-label">目标提升 Δ</label>
            <div class="param-input-row">
              <input
                type="number"
                v-model.number="targetDeltaPct"
                class="param-input"
                step="0.1"
                min="0.01"
              />
              <span class="param-unit">%</span>
            </div>
          </div>
        </template>

        <template v-else>
          <div class="param-field">
            <label class="param-label">基线标准差 σ</label>
            <div class="param-input-row">
              <input
                type="number"
                v-model.number="sigma"
                class="param-input"
                step="0.01"
                min="0.01"
              />
            </div>
          </div>
          <div class="param-field" v-if="mode === 'calc'">
            <label class="param-label">目标差异 δ</label>
            <div class="param-input-row">
              <input
                type="number"
                v-model.number="targetDelta"
                class="param-input"
                step="0.01"
                min="0.01"
              />
            </div>
          </div>
        </template>

        <div class="param-field" v-if="mode === 'mde'">
          <label class="param-label">预计每组样本量 n</label>
          <div class="param-input-row">
            <input
              type="number"
              v-model.number="sampleSize"
              class="param-input"
              step="100"
              min="10"
            />
          </div>
        </div>

        <div class="param-field" v-if="mode === 'calc'">
          <label class="param-label">实验组数量</label>
          <select v-model.number="groupCount" class="param-select">
            <option :value="1">1 组 (对照组+1实验)</option>
            <option :value="2">2 组 (对照组+2实验)</option>
            <option :value="3">3 组 (对照组+3实验)</option>
            <option :value="4">4 组</option>
          </select>
        </div>

        <div class="param-field">
          <label class="param-label">多重检验校正</label>
          <select v-model="correctionMethod" class="param-select">
            <option value="none">不校正</option>
            <option value="bonferroni">Bonferroni 校正</option>
            <option value="fdr">FDR (Benjamini-Hochberg)</option>
          </select>
        </div>

        <div class="param-field" v-if="correctionMethod !== 'none'">
          <label class="param-label">比较次数 m</label>
          <div class="param-input-row">
            <input
              type="number"
              v-model.number="numComparisons"
              class="param-input"
              step="1"
              min="2"
              max="100"
            />
          </div>
        </div>
      </div>

      <div class="correction-hint" v-if="correctionMethod !== 'none'">
        <span class="hint-icon">ℹ</span>
        <span class="hint-text">
          校正后 α = {{ formattedAdjustedAlpha }}
          (原始 α = {{ alpha }})
        </span>
      </div>

      <div class="result-card" :class="{ valid: resultValid }">
        <div v-if="mode === 'calc'">
          <div class="result-label">每组所需样本量</div>
          <div class="result-value">
            {{ formattedResult }}
            <span class="result-sub">人/组</span>
          </div>
          <div class="result-total" v-if="groupCount > 0">
            总样本量: {{ totalSampleSize.toLocaleString() }} 人
            <span v-if="totalTrafficPercent">
              (按 {{ totalTrafficPercent }}% 流量，约需 {{ daysNeeded }} 天)
            </span>
          </div>
        </div>
        <div v-else>
          <div class="result-label">最小可检测效应 (MDE)</div>
          <div class="result-value">
            {{ formattedMDE }}
            <span class="result-sub">{{ metricType === 'proportion' ? '% 相对提升' : ' 绝对差值' }}</span>
          </div>
          <div class="result-total">
            对应 Cohen's d ≈ {{ formattedCohenD }}
          </div>
        </div>
      </div>

      <div class="preset-row">
        <span class="preset-label">快速应用:</span>
        <button class="preset-btn" @click="applyPreset('conversion')">转化率 5% → 6%</button>
        <button class="preset-btn" @click="applyPreset('ctr')">CTR 8% → 9%</button>
        <button class="preset-btn" @click="applyPreset('time')">停留时长 180s</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import {
  sampleSizeProportion,
  sampleSizeMean,
  minimalDetectableEffect,
  minimalDetectableEffectProportion,
  sampleSizeProportionAdjusted,
  sampleSizeMeanAdjusted,
  minimalDetectableEffectAdjusted,
  minimalDetectableEffectProportionAdjusted,
  adjustedAlpha,
  formatNumber
} from '../utils/statistics.js'

const mode = ref('calc')
const metricType = ref('proportion')
const alpha = ref(0.05)
const power = ref(0.8)
const baseProportion = ref(5.0)
const targetDeltaPct = ref(1.0)
const sigma = ref(50)
const targetDelta = ref(5)
const sampleSize = ref(10000)
const groupCount = ref(1)
const totalTrafficPercent = ref(30)
const dailyActiveUsers = ref(100000)
const correctionMethod = ref('none')
const numComparisons = ref(3)

const effectiveNumTests = computed(() => {
  if (correctionMethod.value === 'none') return 1
  return Math.max(2, numComparisons.value || 2)
})

const formattedAdjustedAlpha = computed(() => {
  const adj = adjustedAlpha(alpha.value, effectiveNumTests.value, correctionMethod.value)
  return Number.isNaN(adj) ? '-' : adj.toFixed(5)
})

const requiredSampleSize = computed(() => {
  const n = effectiveNumTests.value
  const method = correctionMethod.value

  if (metricType.value === 'proportion') {
    const p1 = baseProportion.value / 100
    const p2 = (baseProportion.value + targetDeltaPct.value) / 100
    if (method === 'none' || n <= 1) {
      return sampleSizeProportion(p1, p2, alpha.value, power.value)
    }
    return sampleSizeProportionAdjusted(p1, p2, alpha.value, power.value, n, method)
  } else {
    if (method === 'none' || n <= 1) {
      return sampleSizeMean(targetDelta.value, sigma.value, alpha.value, power.value)
    }
    return sampleSizeMeanAdjusted(targetDelta.value, sigma.value, alpha.value, power.value, n, method)
  }
})

const totalSampleSize = computed(() => {
  const n = requiredSampleSize.value
  if (Number.isNaN(n) || n <= 0) return 0
  return Math.ceil(n * (groupCount.value + 1))
})

const daysNeeded = computed(() => {
  if (!totalTrafficPercent.value || !dailyActiveUsers.value) return 0
  const perDay = dailyActiveUsers.value * (totalTrafficPercent.value / 100)
  if (perDay <= 0) return 0
  return Math.ceil(totalSampleSize.value / perDay)
})

const mdeValue = computed(() => {
  if (mode.value !== 'mde') return NaN
  const n = effectiveNumTests.value
  const method = correctionMethod.value

  if (metricType.value === 'proportion') {
    const p = baseProportion.value / 100
    if (method === 'none' || n <= 1) {
      return minimalDetectableEffectProportion(sampleSize.value, p, alpha.value, power.value)
    }
    return minimalDetectableEffectProportionAdjusted(sampleSize.value, p, alpha.value, power.value, n, method)
  } else {
    if (method === 'none' || n <= 1) {
      return minimalDetectableEffect(sampleSize.value, sigma.value, alpha.value, power.value)
    }
    return minimalDetectableEffectAdjusted(sampleSize.value, sigma.value, alpha.value, power.value, n, method)
  }
})

const cohenDApprox = computed(() => {
  if (Number.isNaN(mdeValue.value)) return NaN
  if (metricType.value === 'proportion') {
    const p = baseProportion.value / 100
    const sd = Math.sqrt(p * (1 - p))
    if (sd === 0) return NaN
    return mdeValue.value / sd
  } else {
    if (sigma.value === 0) return NaN
    return mdeValue.value / sigma.value
  }
})

const resultValid = computed(() => {
  if (mode.value === 'calc') {
    return !Number.isNaN(requiredSampleSize.value) && requiredSampleSize.value > 0
  }
  return !Number.isNaN(mdeValue.value) && mdeValue.value > 0
})

const formattedResult = computed(() => {
  const v = requiredSampleSize.value
  if (Number.isNaN(v) || v <= 0) return '-'
  return v.toLocaleString()
})

const formattedMDE = computed(() => {
  const v = mdeValue.value
  if (Number.isNaN(v) || v <= 0) return '-'
  if (metricType.value === 'proportion') {
    return (v * 100).toFixed(2)
  }
  return formatNumber(v, 3)
})

const formattedCohenD = computed(() => {
  return formatNumber(cohenDApprox.value, 2)
})

function applyPreset(type) {
  if (type === 'conversion') {
    metricType.value = 'proportion'
    baseProportion.value = 5
    targetDeltaPct.value = 1
  } else if (type === 'ctr') {
    metricType.value = 'proportion'
    baseProportion.value = 8
    targetDeltaPct.value = 1
  } else if (type === 'time') {
    metricType.value = 'mean'
    sigma.value = 60
    targetDelta.value = 10
  }
}
</script>

<style scoped>
.ssc-panel {
  background: white;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.panel-header {
  margin-bottom: 20px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
  color: #1f2937;
  margin: 0;
}

.title-icon { width: 18px; height: 18px; color: #8b5cf6; }

.mode-tabs {
  display: flex;
  background: #f3f4f6;
  padding: 3px;
  border-radius: 10px;
}

.tab-btn {
  padding: 7px 16px;
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
  background: transparent;
  border: none;
  border-radius: 7px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.tab-btn.active {
  background: white;
  color: #1f2937;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

.panel-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.mode-selector {
  display: flex;
  gap: 10px;
}

.radio-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  font-size: 13px;
  color: #374151;
  cursor: pointer;
  transition: all 0.15s;
}
.radio-chip input { accent-color: #3b82f6; }

.params-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 14px;
}

.param-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.param-label {
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
}

.param-select,
.param-input {
  padding: 8px 12px;
  font-size: 13px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: white;
  font-family: 'SF Mono', Monaco, monospace;
  transition: all 0.15s ease;
}

.param-select {
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='3'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 10px center;
  padding-right: 32px;
}

.param-select:focus,
.param-input:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}

.param-input-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.param-input-row .param-input {
  flex: 1;
}

.param-unit {
  font-size: 13px;
  color: #6b7280;
  font-weight: 600;
}

.correction-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: #fef3c7;
  border: 1px solid #fcd34d;
  border-radius: 10px;
  margin-bottom: 16px;
  font-size: 12px;
  color: #92400e;
}

.hint-icon {
  font-size: 14px;
  font-weight: 700;
}

.hint-text {
  font-weight: 600;
  font-family: 'SF Mono', Monaco, monospace;
}

.result-card {
  padding: 20px 24px;
  background: linear-gradient(135deg, #f9fafb, #f3f4f6);
  border-radius: 14px;
  border: 1px solid #e5e7eb;
  text-align: center;
}

.result-card.valid {
  background: linear-gradient(135deg, #eff6ff, #dbeafe);
  border-color: #93c5fd;
}

.result-label {
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
}

.result-value {
  font-size: 36px;
  font-weight: 800;
  color: #1f2937;
  font-family: 'SF Mono', Monaco, monospace;
  line-height: 1.2;
  margin-bottom: 6px;
}

.result-sub {
  font-size: 14px;
  font-weight: 500;
  color: #6b7280;
  font-family: -apple-system, BlinkMacSystemFont, sans-serif;
}

.result-total {
  font-size: 13px;
  color: #374151;
  margin-top: 6px;
  padding-top: 10px;
  border-top: 1px solid rgba(107, 114, 128, 0.15);
}

.preset-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 10px;
  border-top: 1px dashed #e5e7eb;
}

.preset-label {
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
}

.preset-btn {
  padding: 5px 12px;
  font-size: 11px;
  font-weight: 600;
  color: #3b82f6;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s;
}
.preset-btn:hover {
  background: #dbeafe;
  border-color: #93c5fd;
}
</style>
