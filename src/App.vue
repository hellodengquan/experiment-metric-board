<template>
  <div class="dashboard">
    <Header :experiments="experiments" />

    <ErrorState
      v-if="error.experiments"
      :message="error.experiments"
      @retry="retry('experiments')"
    />

    <template v-else>
      <ExperimentSelector v-model="selectedExpId" :experiments="experiments" :loading="loading.experiments" />

      <main class="main-content" v-if="currentExperiment">
        <template v-if="loading.groups || loading.metrics || loading.dimensions || loading.traffic">
          <div class="loading-grid">
            <LoadingSkeleton height="80px" />
            <LoadingSkeleton height="200px" />
            <div class="skel-metrics">
              <LoadingSkeleton height="160px" />
              <LoadingSkeleton height="160px" />
            </div>
            <LoadingSkeleton height="300px" />
          </div>
        </template>

        <template v-else-if="error.groups || error.metrics">
          <ErrorState
            :message="error.groups || error.metrics"
            @retry="retry(error.groups ? 'groups' : 'metrics')"
          />
        </template>

        <template v-else>
          <ExperimentInfo :experiment="currentExperiment" :groups="groups" />

          <section class="section">
            <div class="section-header">
              <h2 class="section-title">多维筛选</h2>
              <span class="section-sub">按版本与渠道筛选数据</span>
            </div>
            <DimensionFilter
              v-model="filters"
              :dimensions="dimensions"
            />
          </section>

          <section class="section">
            <div class="section-header">
              <h2 class="section-title">核心指标对比</h2>
              <span class="section-sub">各实验组与对照组的表现（含置信区间与效应量）</span>
            </div>
            <div class="metrics-grid">
              <MetricCard
                v-for="metric in metrics"
                :key="metric.id"
                :metric="metric"
                :groups="buildGroupsData(metric)"
              />
            </div>
          </section>

          <section class="section">
            <SignificanceSummary :metrics="metrics" :groups="groups" />
          </section>

          <section class="section">
            <div class="section-header">
              <h2 class="section-title">指标趋势图</h2>
              <span class="section-sub">近14天的指标变化，支持多维对比</span>
            </div>
            <div class="charts-grid">
              <TrendChart
                v-for="metric in metrics"
                :key="metric.id"
                :metric="metric"
                :groups="buildGroupsData(metric)"
              />
            </div>
          </section>

          <section class="section two-col">
            <TrafficConfigPanel
              :experimentId="selectedExpId"
              :config="trafficConfig"
              @updated="onTrafficUpdated"
            />
            <SampleSizeCalculator />
          </section>

          <section class="section">
            <ReportAndAlerts
              :experiment="currentExperiment"
              :groups="groups"
              :metrics="metrics"
            />
          </section>

          <footer class="footer">
            <span>AB实验指标仪表盘 · 数据每小时自动刷新</span>
            <span class="footer-tip">提示：此为演示版本，数据为模拟生成</span>
          </footer>
        </template>
      </main>
    </template>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import Header from './components/Header.vue'
import ExperimentSelector from './components/ExperimentSelector.vue'
import ExperimentInfo from './components/ExperimentInfo.vue'
import DimensionFilter from './components/DimensionFilter.vue'
import MetricCard from './components/MetricCard.vue'
import TrendChart from './components/TrendChart.vue'
import SignificanceSummary from './components/SignificanceSummary.vue'
import TrafficConfigPanel from './components/TrafficConfigPanel.vue'
import SampleSizeCalculator from './components/SampleSizeCalculator.vue'
import ReportAndAlerts from './components/ReportAndAlerts.vue'
import LoadingSkeleton from './components/LoadingSkeleton.vue'
import ErrorState from './components/ErrorState.vue'
import { useDashboard } from './composables/useDashboard.js'

const {
  experiments,
  groups,
  metrics,
  dimensions,
  trafficConfig,
  loading,
  error,
  selectedExpId,
  filters,
  currentExperiment,
  loadExperiments,
  retry
} = useDashboard()

function buildGroupsData(metric) {
  return groups.value.map(g => ({
    id: g.id,
    name: g.name,
    color: g.color,
    data: metric.groups[g.id] || {}
  }))
}

function onTrafficUpdated() {
}

onMounted(() => {
  loadExperiments()
})
</script>

<style scoped>
.dashboard {
  min-height: 100vh;
  background: #f5f7fa;
}

.main-content {
  max-width: 1400px;
  margin: 0 auto;
  padding: 24px 32px 40px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.loading-grid {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.skel-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 18px;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section.two-col {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(480px, 1fr));
  gap: 20px;
}

.section-header {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.section-title {
  font-size: 17px;
  font-weight: 700;
  color: #1f2937;
  margin: 0;
  position: relative;
  padding-left: 14px;
}

.section-title::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 18px;
  background: linear-gradient(180deg, #3b82f6, #60a5fa);
  border-radius: 2px;
}

.section-sub {
  font-size: 12px;
  color: #9ca3af;
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 18px;
}

.charts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(480px, 1fr));
  gap: 18px;
}

.footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px;
  margin-top: 16px;
  background: white;
  border-radius: 12px;
  font-size: 12px;
  color: #9ca3af;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
}

.footer-tip {
  opacity: 0.8;
}

@media (max-width: 768px) {
  .main-content {
    padding: 16px;
  }

  .metrics-grid {
    grid-template-columns: 1fr;
  }

  .charts-grid {
    grid-template-columns: 1fr;
  }

  .section.two-col {
    grid-template-columns: 1fr;
  }

  .footer {
    flex-direction: column;
    gap: 8px;
    text-align: center;
  }
}
</style>
