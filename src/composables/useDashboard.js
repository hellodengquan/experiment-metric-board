import { ref, computed, watch } from 'vue'
import {
  fetchExperiments,
  fetchExperimentGroups,
  fetchExperimentMetrics,
  fetchDimensions,
  fetchTrafficConfig,
  triggerAlert
} from '../services/api.js'

export function useDashboard() {
  const experiments = ref([])
  const groups = ref([])
  const metrics = ref([])
  const dimensions = ref({ versions: [], channels: [] })
  const trafficConfig = ref(null)

  const loading = ref({
    experiments: false,
    groups: false,
    metrics: false,
    dimensions: false,
    traffic: false
  })
  const error = ref({
    experiments: null,
    groups: null,
    metrics: null,
    dimensions: null,
    traffic: null
  })

  const selectedExpId = ref('')
  const filters = ref({ version: 'all', channel: 'all' })

  const currentExperiment = computed(() => {
    return experiments.value.find(e => e.id === selectedExpId.value) || null
  })

  async function loadExperiments() {
    loading.value.experiments = true
    error.value.experiments = null
    try {
      const res = await fetchExperiments()
      experiments.value = res.data || []
      if (!selectedExpId.value && experiments.value.length) {
        selectedExpId.value = experiments.value[0].id
      }
    } catch (e) {
      error.value.experiments = e.message || '加载实验列表失败'
    } finally {
      loading.value.experiments = false
    }
  }

  async function loadGroups(expId) {
    if (!expId) return
    loading.value.groups = true
    error.value.groups = null
    try {
      const res = await fetchExperimentGroups(expId)
      groups.value = res.data || []
    } catch (e) {
      error.value.groups = e.message || '加载实验组失败'
    } finally {
      loading.value.groups = false
    }
  }

  async function loadMetrics(expId, f = {}) {
    if (!expId) return
    loading.value.metrics = true
    error.value.metrics = null
    try {
      const res = await fetchExperimentMetrics(expId, f)
      metrics.value = res.data || []
    } catch (e) {
      error.value.metrics = e.message || '加载指标失败'
    } finally {
      loading.value.metrics = false
    }
  }

  async function loadDimensions(expId) {
    if (!expId) return
    loading.value.dimensions = true
    error.value.dimensions = null
    try {
      const res = await fetchDimensions(expId)
      dimensions.value = res.data || { versions: [], channels: [] }
    } catch (e) {
      error.value.dimensions = e.message || '加载维度失败'
    } finally {
      loading.value.dimensions = false
    }
  }

  async function loadTrafficConfig(expId) {
    if (!expId) return
    loading.value.traffic = true
    error.value.traffic = null
    try {
      const res = await fetchTrafficConfig(expId)
      trafficConfig.value = res.data
    } catch (e) {
      error.value.traffic = e.message || '加载流量配置失败'
    } finally {
      loading.value.traffic = false
    }
  }

  async function loadAll(expId) {
    const id = expId || selectedExpId.value
    if (!id) return
    await Promise.all([
      loadGroups(id),
      loadMetrics(id, filters.value),
      loadDimensions(id),
      loadTrafficConfig(id)
    ])
  }

  async function retry(key) {
    switch (key) {
      case 'experiments': return loadExperiments()
      case 'groups': return loadGroups(selectedExpId.value)
      case 'metrics': return loadMetrics(selectedExpId.value, filters.value)
      case 'dimensions': return loadDimensions(selectedExpId.value)
      case 'traffic': return loadTrafficConfig(selectedExpId.value)
    }
  }

  async function sendAlert(type, payload) {
    if (!selectedExpId.value) return null
    try {
      const res = await triggerAlert(selectedExpId.value, type, payload)
      return res.data
    } catch (e) {
      return null
    }
  }

  function setFilter(key, value) {
    filters.value = { ...filters.value, [key]: value }
  }

  watch(selectedExpId, (id) => {
    if (id) {
      filters.value = { version: 'all', channel: 'all' }
      loadAll(id)
    }
  })

  watch(filters, () => {
    if (selectedExpId.value) {
      loadMetrics(selectedExpId.value, filters.value)
    }
  }, { deep: true })

  return {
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
    loadGroups,
    loadMetrics,
    loadDimensions,
    loadTrafficConfig,
    loadAll,
    retry,
    sendAlert,
    setFilter
  }
}
