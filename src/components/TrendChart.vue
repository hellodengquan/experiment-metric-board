<template>
  <div class="chart-card">
    <div class="chart-header">
      <div class="chart-title-row">
        <h3 class="chart-title">{{ metric.name }} - 趋势</h3>
        <div class="chart-legend">
          <div
            v-for="g in groups"
            :key="g.id"
            class="legend-item"
            @click="toggleGroup(g.id)"
            :class="{ disabled: hiddenGroups.has(g.id) }"
          >
            <span class="legend-line" :style="{ backgroundColor: g.color }"></span>
            <span class="legend-text">{{ g.name }}</span>
          </div>
        </div>
      </div>
      <div class="chart-hint">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="hint-icon">
          <circle cx="12" cy="12" r="10"/>
          <path d="M12 16v-4M12 8h.01"/>
        </svg>
        近14天走势，支持滚轮缩放，点击图例可切换显示
      </div>
    </div>
    <div ref="chartRef" class="chart-container"></div>
  </div>
</template>

<script setup>import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import * as echarts from 'echarts';
import { dateLabels } from '../data/mockData.js';
const props = defineProps({
 metric: { type: Object, required: true },
 groups: { type: Array, required: true }
});
const chartRef = ref(null);
let chartInstance = null;
const hiddenGroups = ref(new Set());
function toggleGroup(groupId) {
 const set = new Set(hiddenGroups.value);
 if (set.has(groupId)) {
 set.delete(groupId);
 }
 else {
 set.add(groupId);
 }
 hiddenGroups.value = set;
}
const visibleGroups = computed(() => {
 return props.groups.filter(g => !hiddenGroups.value.has(g.id));
});
function buildOption() {
 const series = visibleGroups.value.map(g => ({
 name: g.name,
 type: 'line',
 smooth: true,
 symbol: 'circle',
 symbolSize: 6,
 showSymbol: false,
 emphasis: { focus: 'series' },
 lineStyle: { width: 3, color: g.color, cap: 'round' },
 itemStyle: { color: g.color, borderWidth: 2, borderColor: '#fff' },
 areaStyle: {
 color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
 { offset: 0, color: g.color + '30' },
 { offset: 1, color: g.color + '05' }
 ])
 },
 data: g.data.trend || [],
 animationDuration: 800
 }));
 return {
 grid: { left: 48, right: 20, top: 20, bottom: 36, containLabel: false },
 tooltip: {
 trigger: 'axis',
 backgroundColor: 'rgba(31, 41, 55, 0.95)',
 borderColor: 'transparent',
 textStyle: { color: '#fff', fontSize: 12 },
 padding: [12, 16],
 axisPointer: { type: 'line', lineStyle: { color: '#e5e7eb', type: 'dashed' } },
 formatter: function (params) {
 let html = `<div style="margin-bottom:6px;font-weight:600;">${params[0].axisValue}</div>`;
 params.forEach(p => {
 html += `<div style="display:flex;align-items:center;gap:8px;padding:3px 0;">
 <span style="display:inline-block;width:10px;height:3px;background:${p.color};border-radius:2px;"></span>
 <span style="flex:1;">${p.seriesName}</span>
 <span style="font-weight:600;font-family:monospace;">${p.value}${props.metric.unit}</span>
 </div>`;
 });
 return html;
 }
 },
 xAxis: {
 type: 'category',
 data: dateLabels,
 boundaryGap: false,
 axisLine: { show: false },
 axisTick: { show: false },
 axisLabel: {
 color: '#9ca3af',
 fontSize: 11,
 fontFamily: 'SF Mono, Monaco, monospace',
 interval: 'auto'
 },
 axisPointer: { lineStyle: { color: '#e5e7eb', type: 'dashed' } }
 },
 yAxis: {
 type: 'value',
 scale: true,
 axisLine: { show: false },
 axisTick: { show: false },
 splitLine: { lineStyle: { color: '#f3f4f6', type: 'dashed' } },
 axisLabel: {
 color: '#9ca3af',
 fontSize: 11,
 fontFamily: 'SF Mono, Monaco, monospace',
 formatter: (val) => val + props.metric.unit
 }
 },
 dataZoom: [
 { type: 'inside', start: 0, end: 100 }
 ],
 series,
 animationEasing: 'cubicOut'
 };
}
function initChart() {
 if (!chartRef.value)
 return;
 chartInstance = echarts.init(chartRef.value);
 chartInstance.setOption(buildOption());
}
function updateChart() {
 if (!chartInstance)
 return;
 chartInstance.setOption(buildOption(), true);
}
function handleResize() {
 chartInstance && chartInstance.resize();
}
watch(() => [visibleGroups.value.map(g => g.id), props.metric.id, JSON.stringify(props.groups.map(g => g.data.trend))], () => {
 nextTick(updateChart);
}, { deep: true });
onMounted(() => {
 nextTick(() => {
 initChart();
 window.addEventListener('resize', handleResize);
 });
});
onBeforeUnmount(() => {
 window.removeEventListener('resize', handleResize);
 chartInstance && chartInstance.dispose();
});
</script>

<style scoped>
.chart-card {
  background: white;
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.chart-header { margin-bottom: 16px; }

.chart-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  flex-wrap: wrap;
  gap: 12px;
}

.chart-title {
  font-size: 15px;
  font-weight: 600;
  color: #1f2937;
  margin: 0;
}

.chart-legend {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
  transition: all 0.15s ease;
  user-select: none;
}
.legend-item:hover { background: #f9fafb; }
.legend-item.disabled { opacity: 0.35; }

.legend-line { width: 16px; height: 3px; border-radius: 2px; }
.legend-text { font-size: 12px; color: #6b7280; font-weight: 500; }

.chart-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #9ca3af;
}
.hint-icon { width: 13px; height: 13px; }

.chart-container {
  width: 100%;
  height: 280px;
}
</style>
