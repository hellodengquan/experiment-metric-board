<template>
  <div class="summary-panel">
    <div class="summary-header">
      <h3 class="summary-title">统计显著性概览</h3>
      <div class="summary-legend">
        <div class="legend-chip positive">
          <span class="chip-dot"></span>显著正向
        </div>
        <div class="legend-chip negative">
          <span class="chip-dot"></span>显著负向
        </div>
        <div class="legend-chip neutral">
          <span class="chip-dot"></span>不显著
        </div>
      </div>
    </div>
    <div class="summary-grid">
      <div
        v-for="metric in metrics"
        :key="metric.id"
        class="metric-summary"
      >
        <div class="ms-header">
          <span class="ms-name">{{ metric.name }}</span>
          <span class="ms-hint" v-if="metric.isHigherBetter">↑越高越好</span>
          <span class="ms-hint worse" v-else>↓越低越好</span>
        </div>
        <div class="ms-groups">
          <div
            v-for="group in getGroups(metric)"
            :key="group.groupId"
            class="ms-group"
            :class="group.cssClass"
          >
            <span class="msg-dot" :style="{ backgroundColor: group.color }"></span>
            <span class="msg-name">{{ group.name }}</span>
            <span class="msg-result">
              <span v-if="group.isControl">基准</span>
              <template v-else>
                <span class="msg-uplift" :class="group.upliftClass">
                  {{ group.arrow }} {{ Math.abs(group.uplift).toFixed(1) }}%
                </span>
                <span class="msg-pill" :style="group.pillStyle">
                  {{ group.icon }}
                </span>
              </template>
            </span>
          </div>
        </div>
      </div>
    </div>
    <div class="summary-footer">
      <div class="stat-box">
        <div class="stat-num positive">{{ positiveCount }}</div>
        <div class="stat-lbl">正向显著</div>
      </div>
      <div class="stat-box">
        <div class="stat-num negative">{{ negativeCount }}</div>
        <div class="stat-lbl">负向显著</div>
      </div>
      <div class="stat-box">
        <div class="stat-num neutral">{{ neutralCount }}</div>
        <div class="stat-lbl">暂不显著</div>
      </div>
      <div class="verdict-box" :class="verdictClass">
        <div class="verdict-icon">{{ verdictIcon }}</div>
        <div>
          <div class="verdict-text">{{ verdictText }}</div>
          <div class="verdict-sub">{{ verdictSub }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>import { computed } from 'vue';
import { getSignificanceMeta } from '../data/mockData.js';
const props = defineProps({
 metrics: {
 type: Array,
 required: true
 },
 groups: {
 type: Array,
 required: true
 }
});
const groupMap = computed(() => {
 const m = {};
 props.groups.forEach(g => (m[g.id] = g));
 return m;
});
const treatmentResults = computed(() => {
 const results = [];
 props.metrics.forEach(metric => {
 Object.keys(metric.groups).forEach(gid => {
 const g = metric.groups[gid];
 if (g.pValue !== null) {
 results.push({
 isSignificant: g.isSignificant,
 isHigherBetter: metric.isHigherBetter,
 uplift: g.uplift
 });
 }
 });
 });
 return results;
});
const positiveCount = computed(() => {
 return treatmentResults.value.filter(r => {
 const isPositive = r.isHigherBetter ? r.uplift > 0 : r.uplift < 0;
 return r.isSignificant && isPositive;
 }).length;
});
const negativeCount = computed(() => {
 return treatmentResults.value.filter(r => {
 const isNegative = r.isHigherBetter ? r.uplift < 0 : r.uplift > 0;
 return r.isSignificant && isNegative;
 }).length;
});
const neutralCount = computed(() => {
 return treatmentResults.value.filter(r => !r.isSignificant).length;
});
const verdictClass = computed(() => {
 if (negativeCount.value > 0)
 return 'verdict-bad';
 if (positiveCount.value > 0)
 return 'verdict-good';
 if (neutralCount.value > 0)
 return 'verdict-wait';
 return '';
});
const verdictIcon = computed(() => {
 if (negativeCount.value > 0)
 return '⚠️';
 if (positiveCount.value > 0)
 return '✅';
 return '⏳';
});
const verdictText = computed(() => {
 if (negativeCount.value > 0)
 return '存在负向指标，建议谨慎评估';
 if (positiveCount.value > 0)
 return '有正向显著指标，可进一步推进';
 if (neutralCount.value > 0)
 return '数据不显著，建议延长观察';
 return '数据加载中...';
});
const verdictSub = computed(() => {
 const total = treatmentResults.value.length;
 return `共 ${total} 个组间指标对比`;
});
function getGroups(metric) {
 return props.groups.map(g => {
 const data = metric.groups[g.id];
 const isControl = data.pValue === null;
 const sigMeta = getSignificanceMeta(data.pValue, data.isSignificant, metric.isHigherBetter, data.uplift);
 const isPositive = metric.isHigherBetter ? data.uplift > 0 : data.uplift < 0;
 let cssClass = '';
 if (data.isSignificant) {
 cssClass = isPositive ? 'group-good' : 'group-bad';
 }
 return {
 groupId: g.id,
 name: g.name,
 color: g.color,
 isControl,
 uplift: data.uplift || 0,
 isSignificant: data.isSignificant,
 upliftClass: data.isSignificant
 ? isPositive ? 'good' : data.uplift === 0 ? '' : 'bad'
 : '',
 arrow: isPositive ? '↑' : data.uplift === 0 ? '→' : '↓',
 icon: sigMeta.icon,
 pillStyle: {
 color: sigMeta.color,
 backgroundColor: sigMeta.bgColor
 },
 cssClass
 };
 });
}
</script>

<style scoped>
.summary-panel {
  background: white;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.summary-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f3f4f6;
}

.summary-title {
  font-size: 16px;
  font-weight: 700;
  color: #1f2937;
  margin: 0;
}

.summary-legend {
  display: flex;
  gap: 10px;
}

.legend-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 500;
}

.legend-chip.positive {
  background: #ecfdf5;
  color: #059669;
}

.legend-chip.negative {
  background: #fef2f2;
  color: #dc2626;
}

.legend-chip.neutral {
  background: #f9fafb;
  color: #6b7280;
}

.chip-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}

.metric-summary {
  padding: 14px;
  background: #fafafa;
  border-radius: 12px;
  border: 1px solid #f3f4f6;
}

.ms-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px dashed #e5e7eb;
}

.ms-name {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  flex: 1;
}

.ms-hint {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 4px;
  background: #ecfdf5;
  color: #10b981;
  font-weight: 600;
}

.ms-hint.worse {
  background: #fef3c7;
  color: #d97706;
}

.ms-groups {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ms-group {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 8px;
  transition: all 0.15s ease;
}

.ms-group:hover {
  background: #f3f4f6;
}

.ms-group.group-good {
  background: #f0fdf4;
}

.ms-group.group-bad {
  background: #fef2f2;
}

.msg-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.msg-name {
  font-size: 12px;
  color: #6b7280;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.msg-result {
  display: flex;
  align-items: center;
  gap: 6px;
}

.msg-uplift {
  font-size: 12px;
  font-weight: 700;
  font-family: 'SF Mono', Monaco, monospace;
  color: #6b7280;
}

.msg-uplift.good {
  color: #10b981;
}

.msg-uplift.bad {
  color: #ef4444;
}

.msg-pill {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}

.summary-footer {
  display: flex;
  align-items: center;
  gap: 20px;
  padding-top: 20px;
  border-top: 1px solid #f3f4f6;
}

.stat-box {
  text-align: center;
  padding: 12px 24px;
  background: #fafafa;
  border-radius: 12px;
  min-width: 90px;
}

.stat-num {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
  font-family: 'SF Mono', Monaco, monospace;
}

.stat-num.positive {
  color: #10b981;
}

.stat-num.negative {
  color: #ef4444;
}

.stat-num.neutral {
  color: #6b7280;
}

.stat-lbl {
  font-size: 11px;
  color: #9ca3af;
  margin-top: 2px;
}

.verdict-box {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 18px;
  border-radius: 12px;
}

.verdict-box.verdict-good {
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
}

.verdict-box.verdict-bad {
  background: #fef2f2;
  border: 1px solid #fecaca;
}

.verdict-box.verdict-wait {
  background: #f9fafb;
  border: 1px solid #e5e7eb;
}

.verdict-icon {
  font-size: 28px;
  line-height: 1;
}

.verdict-text {
  font-size: 14px;
  font-weight: 700;
  color: #1f2937;
}

.verdict-sub {
  font-size: 11px;
  color: #6b7280;
  margin-top: 2px;
}
</style>
