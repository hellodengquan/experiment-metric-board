<template>
  <header class="header">
    <div class="header-left">
      <div class="logo">
        <svg class="logo-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 19v-6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2zm0 0V9a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v10m-6 0a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2m0 0V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z"/>
        </svg>
      </div>
      <div class="header-text">
        <h1>AB实验指标仪表盘</h1>
        <p>统一查看实验数据，快速决策</p>
      </div>
    </div>
    <div class="header-right">
      <div class="stat-item">
        <div class="stat-value">{{ totalExperiments }}</div>
        <div class="stat-label">实验总数</div>
      </div>
      <div class="stat-divider"></div>
      <div class="stat-item">
        <div class="stat-value running">{{ runningCount }}</div>
        <div class="stat-label">进行中</div>
      </div>
      <div class="stat-divider"></div>
      <div class="stat-item">
        <div class="stat-value completed">{{ completedCount }}</div>
        <div class="stat-label">已完成</div>
      </div>
    </div>
  </header>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  experiments: {
    type: Array,
    required: true
  }
})

const totalExperiments = computed(() => props.experiments.length)
const runningCount = computed(() => props.experiments.filter(e => e.status === 'running').length)
const completedCount = computed(() => props.experiments.filter(e => e.status === 'completed').length)
</script>

<style scoped>
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 32px;
  background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%);
  color: white;
  box-shadow: 0 4px 20px rgba(59, 130, 246, 0.3);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.logo {
  width: 52px;
  height: 52px;
  background: rgba(255, 255, 255, 0.15);
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(10px);
}

.logo-icon {
  width: 28px;
  height: 28px;
}

.header-text h1 {
  font-size: 22px;
  font-weight: 700;
  margin: 0;
  letter-spacing: -0.5px;
}

.header-text p {
  font-size: 13px;
  opacity: 0.85;
  margin: 2px 0 0 0;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 24px;
  background: rgba(255, 255, 255, 0.1);
  padding: 12px 24px;
  border-radius: 12px;
  backdrop-filter: blur(10px);
}

.stat-item {
  text-align: center;
  min-width: 56px;
}

.stat-value {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
}

.stat-value.running {
  color: #4ade80;
}

.stat-value.completed {
  color: #fbbf24;
}

.stat-label {
  font-size: 11px;
  opacity: 0.85;
  margin-top: 2px;
}

.stat-divider {
  width: 1px;
  height: 36px;
  background: rgba(255, 255, 255, 0.2);
}
</style>
