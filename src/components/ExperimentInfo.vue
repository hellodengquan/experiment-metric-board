<template>
  <div class="info-panel">
    <div class="info-left">
      <h2 class="exp-name">{{ experiment.name }}</h2>
      <p class="exp-desc">{{ experiment.description }}</p>
      <div class="info-tags">
        <span class="info-tag">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="tag-icon">
            <circle cx="12" cy="12" r="10"/>
            <path d="M12 6v6l4 2"/>
          </svg>
          {{ experiment.startDate }} ~ {{ experiment.endDate || experiment.expectedEndDate }}
        </span>
        <span class="info-tag">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="tag-icon">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
          {{ groups.length }} 个实验组
        </span>
      </div>
    </div>
    <div class="groups-bar">
      <div class="groups-title">流量分配</div>
      <div class="traffic-bar">
        <div
          v-for="(g, idx) in groups"
          :key="g.id"
          class="traffic-segment"
          :style="{
            width: g.traffic + '%',
            backgroundColor: g.color,
            marginLeft: idx === 0 ? '0' : '2px'
          }"
          :title="`${g.name}: ${g.traffic}%`"
        ></div>
      </div>
      <div class="groups-legend">
        <div v-for="g in groups" :key="g.id" class="legend-item">
          <span class="legend-dot" :style="{ backgroundColor: g.color }"></span>
          <span class="legend-name">{{ g.name }}</span>
          <span class="legend-traffic">{{ g.traffic }}%</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  experiment: {
    type: Object,
    required: true
  },
  groups: {
    type: Array,
    required: true
  }
})
</script>

<style scoped>
.info-panel {
  display: flex;
  justify-content: space-between;
  gap: 32px;
  padding: 24px;
  background: white;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.info-left {
  flex: 1;
}

.exp-name {
  font-size: 20px;
  font-weight: 700;
  color: #1f2937;
  margin: 0 0 8px 0;
}

.exp-desc {
  font-size: 14px;
  color: #6b7280;
  margin: 0 0 16px 0;
}

.info-tags {
  display: flex;
  gap: 16px;
}

.info-tag {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #6b7280;
  background: #f9fafb;
  padding: 6px 12px;
  border-radius: 8px;
}

.tag-icon {
  width: 14px;
  height: 14px;
}

.groups-bar {
  width: 360px;
  flex-shrink: 0;
}

.groups-title {
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
  margin-bottom: 10px;
}

.traffic-bar {
  display: flex;
  height: 10px;
  border-radius: 10px;
  overflow: hidden;
  background: #f3f4f6;
  margin-bottom: 12px;
}

.traffic-segment {
  height: 100%;
  transition: all 0.3s ease;
}

.traffic-segment:hover {
  opacity: 0.85;
}

.groups-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.legend-name {
  color: #374151;
}

.legend-traffic {
  color: #9ca3af;
  font-family: 'SF Mono', Monaco, monospace;
}
</style>
