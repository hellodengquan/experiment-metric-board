import * as mock from '../data/mockData.js'
import { cohensD, effectSizeLabel, effectSizeLevel } from '../utils/statistics.js'
import {
  getNetworkQualityMonitor,
  adaptiveBackoffDelay,
  adaptiveMaxRetries,
  adaptiveTimeout,
  NetworkQualityLevel
} from '../utils/networkQuality.js'

const USE_MOCK = true
const API_BASE = '/api/v1'
const DEFAULT_TIMEOUT = 8000
const MAX_RETRIES = 2
const DEFAULT_BASE_DELAY = 300

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function wrapWithMeta(data) {
  return {
    code: 0,
    message: 'ok',
    timestamp: Date.now(),
    data
  }
}

function _getNetworkPolicy() {
  try {
    const monitor = getNetworkQualityMonitor()
    return monitor.getRequestPolicy()
  } catch (e) {
    return { maxRetries: MAX_RETRIES, timeout: DEFAULT_TIMEOUT, streamingDisabled: false }
  }
}

async function request(endpoint, options = {}) {
  if (USE_MOCK) {
    return mockRequest(endpoint, options)
  }

  const policy = _getNetworkPolicy()
  const maxRetries = options.retries ?? policy.maxRetries ?? MAX_RETRIES
  const timeout = options.timeout ?? policy.timeout ?? DEFAULT_TIMEOUT
  const baseDelay = options.baseDelay ?? DEFAULT_BASE_DELAY
  let monitor = null

  try { monitor = getNetworkQualityMonitor() } catch (e) {}

  const _doRequest = async (remainingRetries) => {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeout)
    const startTime = Date.now()

    try {
      const fetchOptions = {
        ...options,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(options.compressData !== false && policy.compressData ? { 'Accept-Encoding': 'gzip, deflate' } : {}),
          ...(options.headers || {})
        }
      }

      const res = await fetch(`${API_BASE}${endpoint}`, fetchOptions)
      clearTimeout(timeoutId)
      const rtt = Date.now() - startTime

      if (!res.ok) {
        monitor?.recordRequest(false, rtt)
        throw new Error(`HTTP ${res.status}: ${res.statusText}`)
      }

      monitor?.recordRequest(true, rtt)
      return await res.json()
    } catch (err) {
      clearTimeout(timeoutId)
      const rtt = Date.now() - startTime
      monitor?.recordRequest(false, rtt)

      if (remainingRetries > 0) {
        const quality = monitor?.quality ?? NetworkQualityLevel.UNKNOWN
        const attempt = maxRetries - remainingRetries
        const wait = adaptiveBackoffDelay(baseDelay, attempt, quality)
        await delay(wait)
        return _doRequest(remainingRetries - 1)
      }
      throw err
    }
  }

  return _doRequest(maxRetries)
}

async function mockRequest(endpoint, options = {}) {
  await delay(200 + Math.random() * 400)
  if (options.shouldFail) {
    throw new Error('模拟请求失败：网络超时')
  }

  if (endpoint.startsWith('/experiments') && !endpoint.includes('/experiments/')) {
    return wrapWithMeta(mock.experiments)
  }

  const expMatch = endpoint.match(/\/experiments\/([^/?]+)/)
  const expId = expMatch ? expMatch[1] : null

  if (endpoint.includes('/groups') && expId) {
    return wrapWithMeta(mock.experimentGroups[expId] || [])
  }

  if (endpoint.includes('/metrics') && expId) {
    const url = new URL('http://x' + endpoint)
    const version = url.searchParams.get('version') || 'all'
    const channel = url.searchParams.get('channel') || 'all'
    const data = (mock.coreMetrics[expId] || []).map(m => ({
      ...m,
      groups: Object.fromEntries(
        Object.entries(m.groups).map(([gid, gdata]) => {
          let trend = gdata.trend
          if (version !== 'all') {
            trend = trend.map(v => Number((v * (0.9 + Math.random() * 0.2)).toFixed(2)))
          }
          if (channel !== 'all') {
            trend = trend.map(v => Number((v * (0.85 + Math.random() * 0.3)).toFixed(2)))
          }
          const d = cohensD(mock.coreMetrics[expId][0].groups.g_control.trend, trend)
          return [gid, {
            ...gdata,
            trend,
            current: trend[trend.length - 1],
            effectSize: d,
            effectSizeLabel: effectSizeLabel(d),
            effectSizeLevel: effectSizeLevel(d)
          }]
        })
      )
    }))
    return wrapWithMeta(data)
  }

  if (endpoint.includes('/dimensions') && expId) {
    return wrapWithMeta({
      versions: ['v1.0.0', 'v1.1.0', 'v1.2.0', 'v2.0.0-beta'],
      channels: ['AppStore', 'GooglePlay', '华为', '小米', 'OPPO', 'vivo']
    })
  }

  if (endpoint.includes('/traffic-config') && expId) {
    const groups = mock.experimentGroups[expId] || []
    return wrapWithMeta({
      totalTraffic: mock.experiments.find(e => e.id === expId)?.traffic || 0,
      groups: groups.map(g => ({
        id: g.id,
        name: g.name,
        traffic: g.traffic,
        color: g.color
      })),
      grayStrategy: {
        type: 'canary',
        stages: [
          { percent: 5, duration: 86400 },
          { percent: 15, duration: 172800 },
          { percent: 30, duration: 259200 },
          { percent: 100, duration: 0 }
        ],
        rollbackOnNegative: true,
        autoPauseThreshold: -0.05
      },
      filters: {
        minVersion: '1.0.0',
        regions: ['cn-north', 'cn-east', 'cn-south'],
        userSegments: ['new_user', 'active_user']
      }
    })
  }

  return wrapWithMeta(null)
}

export async function fetchExperiments() {
  return request('/experiments', { retries: MAX_RETRIES })
}

export async function fetchExperimentGroups(experimentId) {
  return request(`/experiments/${experimentId}/groups`, { retries: MAX_RETRIES })
}

export async function fetchExperimentMetrics(experimentId, filters = {}) {
  const params = new URLSearchParams()
  if (filters.version) params.set('version', filters.version)
  if (filters.channel) params.set('channel', filters.channel)
  const qs = params.toString()
  return request(
    `/experiments/${experimentId}/metrics${qs ? '?' + qs : ''}`,
    { retries: MAX_RETRIES }
  )
}

export async function fetchDimensions(experimentId) {
  return request(`/experiments/${experimentId}/dimensions`, { retries: MAX_RETRIES })
}

export async function fetchTrafficConfig(experimentId) {
  return request(`/experiments/${experimentId}/traffic-config`, { retries: MAX_RETRIES })
}

export async function updateTrafficConfig(experimentId, config) {
  if (USE_MOCK) {
    await delay(300)
    return wrapWithMeta({ success: true, updatedAt: Date.now() })
  }
  return request(`/experiments/${experimentId}/traffic-config`, {
    method: 'PUT',
    body: JSON.stringify(config),
    retries: 1
  })
}

export async function triggerAlert(experimentId, type, payload) {
  if (USE_MOCK) {
    await delay(150)
    console.warn('[Alert Hook]', { experimentId, type, payload, at: new Date().toISOString() })
    return wrapWithMeta({ delivered: true, alertId: 'alert_' + Date.now() })
  }
  return request(`/experiments/${experimentId}/alerts`, {
    method: 'POST',
    body: JSON.stringify({ type, payload })
  })
}

export function buildReportData(experiment, groups, metrics) {
  return {
    exportedAt: new Date().toISOString(),
    experiment: {
      id: experiment.id,
      name: experiment.name,
      owner: experiment.owner,
      status: experiment.status,
      startDate: experiment.startDate,
      endDate: experiment.endDate || experiment.expectedEndDate
    },
    groups: groups.map(g => ({ id: g.id, name: g.name, traffic: g.traffic })),
    metrics: metrics.map(m => ({
      id: m.id,
      name: m.name,
      unit: m.unit,
      isHigherBetter: m.isHigherBetter,
      results: Object.fromEntries(
        Object.entries(m.groups).map(([gid, data]) => [gid, {
          current: data.current,
          confInterval: data.confInterval,
          uplift: data.uplift,
          pValue: data.pValue,
          isSignificant: data.isSignificant,
          effectSize: data.effectSize,
          effectSizeLabel: data.effectSizeLabel
        }])
      )
    })),
    summary: {
      positiveCount: metrics.flatMap(m => Object.values(m.groups)).filter(g =>
        g.isSignificant === true && g.uplift !== null && g.uplift !== undefined
      ).length,
      generatedBy: 'AB实验指标仪表盘'
    }
  }
}

export function exportJSON(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ab-report-${data.experiment.id}-${Date.now()}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function exportCSV(metrics, groups) {
  const header = ['指标', '组别', '当前值', '提升%', 'P值', '显著', '效应量', '效应等级']
  const rows = [header.join(',')]
  metrics.forEach(m => {
    groups.forEach(g => {
      const d = m.groups[g.id] || {}
      rows.push([
        m.name,
        g.name,
        d.current ?? '',
        d.uplift ?? '',
        d.pValue ?? '',
        d.isSignificant === null ? '' : (d.isSignificant ? '是' : '否'),
        d.effectSize ?? '',
        d.effectSizeLabel ?? ''
      ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    })
  })
  const blob = new Blob(['\ufeff' + rows.join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ab-metrics-${Date.now()}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
