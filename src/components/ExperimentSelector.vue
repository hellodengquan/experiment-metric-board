<template>
  <div class="selector">
    <div class="selector-label">
      选择实验
      <span v-if="loading" class="loading-hint">加载中...</span>
    </div>
    <div class="experiment-list" :class="{ 'is-loading': loading }">
      <template v-if="loading">
        <div v-for="i in 4" :key="'skel-' + i" class="experiment-card skel">
          <div class="skel-line sm"></div>
          <div class="skel-line md"></div>
          <div class="skel-line lg"></div>
        </div>
      </template>
      <div
        v-for="exp in experiments"
        :key="exp.id"
        class="experiment-card"
        :class="{ active: modelValue === exp.id }"
        @click="selectExperiment(exp.id)"
      >
        <div class="card-header">
          <span class="status-tag" :style="getStatusStyle(exp.status)">
            {{ getStatusMeta(exp.status).label }}
          </span>
          <span class="traffic-badge">流量 {{ exp.traffic }}%</span>
        </div>
        <div class="card-title">{{ exp.name }}</div>
        <div class="card-desc">{{ exp.description }}</div>
        <div class="card-meta">
          <span class="owner">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-sm">
              <path d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>
            </svg>
            {{ exp.owner }}
          </span>
          <span class="date">{{ exp.startDate }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { getStatusMeta } from '../data/mockData.js'

defineProps({
  modelValue: {
    type: String,
    required: true
  },
  experiments: {
    type: Array,
    required: true
  },
  loading: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['update:modelValue'])

function selectExperiment(id) {
  emit('update:modelValue', id)
}

function getStatusStyle(status) {
  const meta = getStatusMeta(status)
  return {
    color: meta.color,
    backgroundColor: meta.bgColor
  }
}
</script>

<style scoped>
.selector {
  padding: 24px 32px;
  background: white;
  border-bottom: 1px solid #e5e7eb;
}

.selector-label {
  font-size: 14px;
  font-weight: 600;
  color: #374151;
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.loading-hint {
  font-size: 12px;
  color: #9ca3af;
  font-weight: 400;
}

.experiment-card.skel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  cursor: default;
  pointer-events: none;
}

.experiment-card.skel:hover {
  transform: none;
  border-color: #e5e7eb;
  background: #fafafa;
  box-shadow: none;
}

.skel-line {
  height: 12px;
  border-radius: 6px;
  background: linear-gradient(
    90deg,
    #f3f4f6 0%,
    #e5e7eb 50%,
    #f3f4f6 100%
  );
  background-size: 200% 100%;
  animation: skel-shimmer 1.4s ease-in-out infinite;
}

.skel-line.sm { width: 40%; height: 18px; }
.skel-line.md { width: 80%; height: 16px; }
.skel-line.lg { width: 100%; height: 28px; }

@keyframes skel-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.experiment-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.experiment-card {
  padding: 16px;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
  background: #fafafa;
}

.experiment-card:hover {
  border-color: #93c5fd;
  background: #eff6ff;
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(59, 130, 246, 0.12);
}

.experiment-card.active {
  border-color: #3b82f6;
  background: #eff6ff;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.status-tag {
  padding: 3px 10px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 600;
}

.traffic-badge {
  font-size: 11px;
  color: #6b7280;
  background: #f3f4f6;
  padding: 3px 8px;
  border-radius: 6px;
}

.card-title {
  font-size: 15px;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 6px;
}

.card-desc {
  font-size: 12px;
  color: #6b7280;
  line-height: 1.5;
  margin-bottom: 12px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid #f3f4f6;
  font-size: 12px;
  color: #6b7280;
}

.owner {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-sm {
  width: 14px;
  height: 14px;
}

.date {
  font-family: 'SF Mono', Monaco, monospace;
}
</style>
