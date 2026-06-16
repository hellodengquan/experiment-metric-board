<template>
  <div class="metric-card" :class="cardClass">
    <div class="card-top">
      <div class="metric-header">
        <h3 class="metric-name">{{ metric.name }}</h3>
        <span class="metric-better" v-if="metric.isHigherBetter" title="越高越好">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="better-icon">
            <path d="M7 17l10-10M7 7h10v10"/>
          </svg>
        </span>
        <span class="metric-better worse" v-else title="越低越好">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="better-icon">
            <path d="M17 7L7 17M17 17H7V7"/>
          </svg>
        </span>
      </div>
    </div>

    <div class="groups-compare">
      <div
        v-for="group in groups"
        :key="group.id"
        class="group-row"
      >
        <div class="group-left">
          <span class="group-dot" :style="{ backgroundColor: group.color }"></span>
          <span class="group-name">{{ group.name }}</span>
        </div>
        <div class="group-middle">
          <div class="current-value">
            <span class="value-num">{{ formatNum(group.data.current) }}</span>
            <span class="value-unit">{{ metric.unit }}</span>
          </div>
          <div class="ci-bar" v-if="group.data.confInterval">
            <div class="ci-track">
              <div
                class="ci-range"
                :style="ciRangeStyle(group)"
              ></div>
              <div
                class="ci-dot"
                :style="{ left: ciDotPercent(group) + '%', backgroundColor: group.color }"
              ></div>
            </div>
            <div class="ci-label">
              95%CI [{{ formatNum(group.data.confInterval[0]) }}, {{ formatNum(group.data.confInterval[1]) }}]
            </div>
          </div>
        </div>
        <div class="group-right">
          <template v-if="group.data.pValue !== null">
            <div class="uplift" :class="upliftClass(group)">
              <span class="uplift-arrow">{{ upliftArrow(group) }}</span>
              <span class="uplift-value">{{ formatNum(Math.abs(group.data.uplift)) }}%</span>
            </div>
            <span
              class="sig-badge"
              :style="sigBadgeStyle(group)"
            >
              {{ sigMeta(group).icon }} {{ sigMeta(group).label }}
            </span>
            <div class="extra-stats">
              <span class="p-value" title="P值">p={{ formatNum(group.data.pValue, 3) }}</span>
              <span
                class="effect-size"
                v-if="group.data.effectSizeLabel"
                :title="'效应量 d=' + formatNum(group.data.effectSize, 2)"
                :class="'es-lvl-' + (group.data.effectSizeLevel || 0)"
              >
                d={{ formatNum(group.data.effectSize, 2) }} · {{ group.data.effectSizeLabel }}
              </span>
            </div>
          </template>
          <template v-else>
            <span class="sig-badge baseline">基准</span>
            <span class="baseline-hint">对照组</span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>import { computed } from 'vue';
import { getSignificanceMeta } from '../data/mockData.js';
import { formatNumber } from '../utils/statistics.js';
const props = defineProps({
 metric: { type: Object, required: true },
 groups: { type: Array, required: true }
});
const cardClass = computed(() => {
 const treatmentGroups = props.groups.filter(g => g.data.pValue !== null);
 const hasPositive = treatmentGroups.some(g => g.data.isSignificant &&
 (props.metric.isHigherBetter ? g.data.uplift > 0 : g.data.uplift < 0));
 const hasNegative = treatmentGroups.some(g => g.data.isSignificant &&
 (props.metric.isHigherBetter ? g.data.uplift < 0 : g.data.uplift > 0));
 if (hasNegative)
 return 'has-negative';
 if (hasPositive)
 return 'has-positive';
 return '';
});
const allMin = computed(() => {
 let min = Infinity;
 props.groups.forEach(g => {
 if (g.data.confInterval) {
 min = Math.min(min, g.data.confInterval[0], g.data.current);
 }
 else if (g.data.current !== undefined) {
 min = Math.min(min, g.data.current);
 }
 });
 return min === Infinity ? 0 : min;
});
const allMax = computed(() => {
 let max = -Infinity;
 props.groups.forEach(g => {
 if (g.data.confInterval) {
 max = Math.max(max, g.data.confInterval[1], g.data.current);
 }
 else if (g.data.current !== undefined) {
 max = Math.max(max, g.data.current);
 }
 });
 return max === -Infinity ? 1 : max;
});
const rangePadding = computed(() => {
 const span = allMax.value - allMin.value;
 return span * 0.15 || 1;
});
function formatNum(v, decimals = 2) {
 return formatNumber(v, decimals);
}
function ciRangeStyle(group) {
 if (!group.data.confInterval)
 return {};
 const [lo, hi] = group.data.confInterval;
 const min = allMin.value - rangePadding.value;
 const max = allMax.value + rangePadding.value;
 const span = max - min;
 const left = ((lo - min) / span) * 100;
 const width = ((hi - lo) / span) * 100;
 return {
 left: Math.max(0, left) + '%',
 width: Math.min(100 - left, width) + '%',
 backgroundColor: group.color + '40'
 };
}
function ciDotPercent(group) {
 if (group.data.current === undefined)
 return 50;
 const min = allMin.value - rangePadding.value;
 const max = allMax.value + rangePadding.value;
 const span = max - min;
 return Math.max(0, Math.min(100, ((group.data.current - min) / span) * 100));
}
function sigMeta(group) {
 return getSignificanceMeta(group.data.pValue, group.data.isSignificant, props.metric.isHigherBetter, group.data.uplift);
}
function sigBadgeStyle(group) {
 const meta = sigMeta(group);
 return { color: meta.color, backgroundColor: meta.bgColor };
}
function upliftClass(group) {
 const isPositive = props.metric.isHigherBetter ? group.data.uplift > 0 : group.data.uplift < 0;
 if (group.data.isSignificant && isPositive)
 return 'positive';
 if (group.data.isSignificant && !isPositive)
 return 'negative';
 return 'neutral';
}
function upliftArrow(group) {
 const isPositive = props.metric.isHigherBetter ? group.data.uplift > 0 : group.data.uplift < 0;
 if (isPositive)
 return '↑';
 if (group.data.uplift === 0)
 return '→';
 return '↓';
}
</script>

<style scoped>
.metric-card {
  background: white;
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
  border: 1px solid #f3f4f6;
  transition: all 0.2s ease;
  position: relative;
  overflow: hidden;
}

.metric-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
  background: #e5e7eb;
  transition: background 0.2s ease;
}

.metric-card.has-positive::before {
  background: linear-gradient(180deg, #10b981, #34d399);
}
.metric-card.has-negative::before {
  background: linear-gradient(180deg, #ef4444, #f87171);
}
.metric-card.has-positive { border-color: #d1fae5; }
.metric-card.has-negative { border-color: #fee2e2; }

.card-top {
  margin-bottom: 18px;
  padding-bottom: 14px;
  border-bottom: 1px solid #f3f4f6;
}

.metric-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.metric-name {
  font-size: 15px;
  font-weight: 600;
  color: #1f2937;
  margin: 0;
}

.metric-better {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: #ecfdf5;
  color: #10b981;
}
.metric-better.worse {
  background: #fef3c7;
  color: #d97706;
}
.better-icon { width: 12px; height: 12px; }

.groups-compare {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.group-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  background: #fafafa;
  border-radius: 10px;
  transition: background 0.15s ease;
}
.group-row:hover { background: #f3f4f6; }

.group-left {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 86px;
  flex-shrink: 0;
}

.group-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.group-name {
  font-size: 12px;
  font-weight: 600;
  color: #374151;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-middle {
  flex: 1;
  min-width: 0;
}

.current-value {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-bottom: 8px;
}

.value-num {
  font-size: 18px;
  font-weight: 700;
  color: #1f2937;
  font-family: 'SF Mono', Monaco, monospace;
}

.value-unit {
  font-size: 12px;
  color: #6b7280;
}

.ci-bar {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ci-track {
  position: relative;
  height: 6px;
  background: #e5e7eb;
  border-radius: 3px;
  overflow: visible;
}

.ci-range {
  position: absolute;
  top: 0;
  height: 100%;
  border-radius: 3px;
  transition: all 0.3s ease;
}

.ci-dot {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  border: 2px solid white;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  z-index: 1;
}

.ci-label {
  font-size: 10px;
  color: #9ca3af;
  font-family: 'SF Mono', Monaco, monospace;
}

.group-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex-shrink: 0;
  min-width: 120px;
}

.uplift {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 14px;
  font-weight: 700;
  font-family: 'SF Mono', Monaco, monospace;
}
.uplift.positive { color: #10b981; }
.uplift.negative { color: #ef4444; }
.uplift.neutral { color: #6b7280; }
.uplift-arrow { font-size: 16px; }

.sig-badge {
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.6;
}
.sig-badge.baseline {
  color: #6b7280;
  background: #f3f4f6;
}

.baseline-hint {
  font-size: 10px;
  color: #9ca3af;
}

.extra-stats {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  margin-top: 2px;
}

.p-value {
  font-size: 10px;
  color: #9ca3af;
  font-family: 'SF Mono', Monaco, monospace;
}

.effect-size {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
  font-family: 'SF Mono', Monaco, monospace;
  background: #f3f4f6;
  color: #6b7280;
}

.effect-size.es-lvl-1 { background: #f3f4f6; color: #6b7280; }
.effect-size.es-lvl-2 { background: #dbeafe; color: #1d4ed8; }
.effect-size.es-lvl-3 { background: #ede9fe; color: #6d28d9; }
.effect-size.es-lvl-4 { background: #fce7f3; color: #be185d; }
</style>
