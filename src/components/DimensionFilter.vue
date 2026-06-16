<template>
  <div class="dim-filter">
    <div class="filter-item">
      <span class="filter-label">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="label-icon">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
        </svg>
        版本
      </span>
      <select class="filter-select" :value="modelValue.version" @change="onChange('version', $event.target.value)">
        <option value="all">全部版本</option>
        <option v-for="v in dimensions.versions" :key="v" :value="v">{{ v }}</option>
      </select>
    </div>

    <div class="filter-item">
      <span class="filter-label">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="label-icon">
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
        </svg>
        渠道
      </span>
      <select class="filter-select" :value="modelValue.channel" @change="onChange('channel', $event.target.value)">
        <option value="all">全部渠道</option>
        <option v-for="c in dimensions.channels" :key="c" :value="c">{{ c }}</option>
      </select>
    </div>

    <div class="filter-item">
      <span class="filter-label">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="label-icon">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
          <circle cx="9" cy="7" r="4"/>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
          <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
        </svg>
        用户群
      </span>
      <select class="filter-select" :value="modelValue.cohort" @change="onChange('cohort', $event.target.value)">
        <option value="all">全部用户</option>
        <option v-for="c in dimensions.cohorts" :key="c" :value="c">{{ c }}</option>
      </select>
    </div>

    <div class="filter-item">
      <span class="filter-label">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="label-icon">
          <line x1="12" y1="5" x2="12" y2="19"/>
          <path d="M19 12l-7 7-7-7"/>
          <polyline points="5 7 12 7 19 7"/>
        </svg>
        漏斗阶段
      </span>
      <select class="filter-select" :value="modelValue.funnel" @change="onChange('funnel', $event.target.value)">
        <option value="all">全部漏斗</option>
        <option v-for="f in dimensions.funnels" :key="f" :value="f">{{ f }}</option>
      </select>
    </div>

    <div class="filter-combo" v-if="activeCount > 1">
      <span class="combo-badge" :class="{ 'combo-warning': isHighRisk, 'combo-danger': isOverLimit }" :title="comboTooltip">
        <svg v-if="isHighRisk" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="combo-icon">
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13"/>
          <line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
        {{ activeCount }} 维组合
        <span v-if="isHighRisk" class="combo-count">≈ {{ formattedCombinations }} 条</span>
      </span>
    </div>

    <div class="explosion-warning" v-if="isOverLimit" @click="showExplosionModal = true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="warn-icon">
        <path d="M12 9v4"/>
        <path d="M12 17h.01"/>
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
      </svg>
      <span>组合数超限（{{ formattedCombinations }}）</span>
    </div>

    <button class="reset-btn" @click="reset">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="reset-icon">
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
        <path d="M3 3v5h5"/>
      </svg>
      重置
    </button>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  modelValue: {
    type: Object,
    required: true
  },
  dimensions: {
    type: Object,
    default: () => ({ versions: [], channels: [], cohorts: [], funnels: [] })
  },
  maxCombinations: {
    type: Number,
    default: 50
  },
  warnCombinations: {
    type: Number,
    default: 20
  }
})
const emit = defineEmits(['update:modelValue', 'explosion-warning'])

const showExplosionModal = ref(false)

const DIMENSION_CONFIG = {
  version: { label: '版本', key: 'versions', values: props.dimensions.versions || [] },
  channel: { label: '渠道', key: 'channels', values: props.dimensions.channels || [] },
  cohort: { label: '用户群', key: 'cohorts', values: props.dimensions.cohorts || [] },
  funnel: { label: '漏斗', key: 'funnels', values: props.dimensions.funnels || [] }
}

function onChange(key, value) {
  const newValue = { ...props.modelValue, [key]: value }
  const projectedCount = calculateCombinations(newValue)

  if (projectedCount > props.maxCombinations) {
    emit('explosion-warning', {
      type: 'rejected',
      dimension: key,
      value,
      projectedCount,
      maxCombinations: props.maxCombinations
    })
    return
  }

  emit('update:modelValue', newValue)

  if (projectedCount > props.warnCombinations) {
    emit('explosion-warning', {
      type: 'warn',
      projectedCount,
      warnCombinations: props.warnCombinations,
      suggestions: getOptimizationSuggestions(newValue)
    })
  }
}

function calculateCombinations(filter) {
  let count = 1
  Object.entries(filter).forEach(([key, value]) => {
    if (value && value !== 'all') {
      if (Array.isArray(value)) {
        count *= value.length
      } else {
        const values = DIMENSION_CONFIG[key]?.values || []
        count *= Math.max(1, values.length)
      }
    }
  })
  return count
}

function getOptimizationSuggestions(filter) {
  const suggestions = []
  const activeDims = Object.entries(filter).filter(([k, v]) => v && v !== 'all')

  if (activeDims.length > 2) {
    suggestions.push(`减少维度数量：当前 ${activeDims.length} 维，建议不超过 2 维`)
  }

  activeDims.forEach(([key]) => {
    const values = DIMENSION_CONFIG[key]?.values || []
    if (values.length > 5) {
      suggestions.push(`${DIMENSION_CONFIG[key].label} 维度值较多（${values.length} 个），建议合并或筛选重点值`)
    }
  })

  if (activeDims.length === 4) {
    suggestions.push('建议先固定版本/渠道，再看 cohort 和漏斗的交叉')
  }

  return suggestions
}

function reset() {
  emit('update:modelValue', {
    version: 'all',
    channel: 'all',
    cohort: 'all',
    funnel: 'all'
  })
  showExplosionModal.value = false
}

const estimatedCombinations = computed(() => calculateCombinations(props.modelValue))

const isHighRisk = computed(() => estimatedCombinations.value >= props.warnCombinations)

const isOverLimit = computed(() => estimatedCombinations.value > props.maxCombinations)

const formattedCombinations = computed(() => {
  const n = estimatedCombinations.value
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k'
  return n.toString()
})

const comboTooltip = computed(() => {
  const parts = [`${activeDims.value.join(' + ')} 组合`]
  parts.push(`预估组合数：${estimatedCombinations.value} 条`)
  if (isHighRisk.value) {
    parts.push('⚠️ 组合数较多，可能导致图表加载缓慢')
  }
  if (isOverLimit.value) {
    parts.push(`❌ 超出最大限制 ${props.maxCombinations} 条`)
  }
  return parts.join('\n')
})

const activeCount = computed(() => {
  const dims = ['version', 'channel', 'cohort', 'funnel']
  return dims.filter(d => props.modelValue[d] && props.modelValue[d] !== 'all').length
})

const activeDims = computed(() => {
  const labels = {
    version: '版本',
    channel: '渠道',
    cohort: '用户群',
    funnel: '漏斗'
  }
  return Object.entries(props.modelValue)
    .filter(([k, v]) => v && v !== 'all')
    .map(([k]) => labels[k] || k)
})
</script>

<style scoped>
.dim-filter {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 20px;
  background: white;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  flex-wrap: wrap;
}

.filter-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
  color: #374151;
}

.label-icon {
  width: 15px;
  height: 15px;
  color: #6b7280;
}

.filter-select {
  padding: 7px 32px 7px 12px;
  font-size: 13px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: white;
  color: #1f2937;
  cursor: pointer;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='3'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 10px center;
  transition: all 0.15s ease;
}

.filter-select:hover {
  border-color: #93c5fd;
}

.filter-select:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}

.filter-combo {
  margin-left: 4px;
}

.combo-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 600;
  color: #1d4ed8;
  background: linear-gradient(135deg, #dbeafe, #bfdbfe);
  border-radius: 20px;
  cursor: help;
}

.combo-badge.combo-warning {
  color: #b45309;
  background: linear-gradient(135deg, #fef3c7, #fde68a);
}

.combo-badge.combo-danger {
  color: #991b1b;
  background: linear-gradient(135deg, #fee2e2, #fecaca);
}

.combo-icon {
  width: 12px;
  height: 12px;
}

.combo-count {
  font-size: 10px;
  opacity: 0.85;
}

.explosion-warning {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 600;
  color: #991b1b;
  background: linear-gradient(135deg, #fee2e2, #fecaca);
  border-radius: 20px;
  cursor: pointer;
  animation: pulse 2s ease-in-out infinite;
}

.warn-icon {
  width: 14px;
  height: 14px;
}

@keyframes pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.4);
  }
  50% {
    box-shadow: 0 0 0 4px rgba(239, 68, 68, 0);
  }
}

.reset-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 7px 14px;
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
  margin-left: auto;
}

.reset-btn:hover {
  color: #374151;
  background: #f3f4f6;
  border-color: #d1d5db;
}

.reset-icon {
  width: 13px;
  height: 13px;
}

@media (max-width: 640px) {
  .dim-filter {
    padding: 12px;
    gap: 10px;
  }

  .filter-item {
    flex: 1 1 45%;
    min-width: 140px;
  }

  .reset-btn {
    margin-left: 0;
    width: 100%;
    justify-content: center;
  }
}
</style>
