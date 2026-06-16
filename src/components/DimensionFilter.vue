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
      <span class="combo-badge" :title="activeDims.join(' + ')">
        {{ activeCount }} 维组合
      </span>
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
import { computed } from 'vue'

const props = defineProps({
  modelValue: {
    type: Object,
    required: true
  },
  dimensions: {
    type: Object,
    default: () => ({ versions: [], channels: [], cohorts: [], funnels: [] })
  }
})
const emit = defineEmits(['update:modelValue'])

function onChange(key, value) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

function reset() {
  emit('update:modelValue', {
    version: 'all',
    channel: 'all',
    cohort: 'all',
    funnel: 'all'
  })
}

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
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 600;
  color: #1d4ed8;
  background: linear-gradient(135deg, #dbeafe, #bfdbfe);
  border-radius: 20px;
  cursor: help;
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
