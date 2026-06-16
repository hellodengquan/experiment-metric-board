import { BaseDataSourceAdapter } from './baseAdapter.js'
import { DataSourceError } from './types.js'
import * as mock from '../../data/mockData.js'

export class RestDataSourceAdapter extends BaseDataSourceAdapter {
  constructor(config = {}) {
    super(config)
    this.useMock = config.useMock !== false
  }

  async request(endpoint, options = {}) {
    if (this.useMock) {
      return this._mockRequest(endpoint, options)
    }
    return this._realRequest(endpoint, options)
  }

  async _realRequest(endpoint, options = {}) {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout)
    try {
      const res = await fetch(`${this.config.baseUrl}${endpoint}`, {
        ...options,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      })
      clearTimeout(timeoutId)
      if (!res.ok) {
        throw new DataSourceError(`HTTP ${res.status}: ${res.statusText}`, {
          code: `HTTP_${res.status}`,
          retryable: res.status >= 500 || res.status === 429
        })
      }
      return await res.json()
    } catch (err) {
      clearTimeout(timeoutId)
      if (err.name === 'AbortError') {
        throw new DataSourceError('Request timeout', { code: 'TIMEOUT', retryable: true })
      }
      if (err instanceof DataSourceError) throw err
      throw new DataSourceError(err.message, { code: 'NETWORK_ERROR', retryable: true, original: err })
    }
  }

  async _mockRequest(endpoint, options = {}) {
    await this._delay(200 + Math.random() * 400)
    if (options.shouldFail) {
      throw new DataSourceError('Simulated request failure', { code: 'SIMULATED', retryable: true })
    }
    return this._mockRouter(endpoint)
  }

  _mockRouter(endpoint) {
    const wrap = (data) => ({ code: 0, message: 'ok', timestamp: Date.now(), data })

    if (endpoint.startsWith('/experiments') && !endpoint.includes('/experiments/')) {
      return wrap(mock.experiments)
    }

    const expMatch = endpoint.match(/\/experiments\/([^/?]+)/)
    const expId = expMatch ? expMatch[1] : null
    if (!expId) return wrap(null)

    if (endpoint.includes('/groups')) {
      return wrap(mock.experimentGroups[expId] || [])
    }

    if (endpoint.includes('/metrics')) {
      const url = new URL('http://x' + endpoint)
      const version = url.searchParams.get('version') || 'all'
      const channel = url.searchParams.get('channel') || 'all'
      const cohort = url.searchParams.get('cohort') || 'all'
      const funnel = url.searchParams.get('funnel') || 'all'
      const data = (mock.coreMetrics[expId] || []).map(m => ({
        ...m,
        groups: Object.fromEntries(
          Object.entries(m.groups).map(([gid, gdata]) => {
            let trend = gdata.trend
            if (version !== 'all') trend = trend.map(v => Number((v * (0.9 + Math.random() * 0.2)).toFixed(2)))
            if (channel !== 'all') trend = trend.map(v => Number((v * (0.85 + Math.random() * 0.3)).toFixed(2)))
            if (cohort !== 'all') trend = trend.map(v => Number((v * (0.88 + Math.random() * 0.25)).toFixed(2)))
            if (funnel !== 'all') trend = trend.map(v => Number((v * (0.92 + Math.random() * 0.18)).toFixed(2)))
            const { cohensD, effectSizeLabel, effectSizeLevel, mean, standardError, confidenceInterval } = mock
            const ctrl = mock.coreMetrics[expId]?.[0]?.groups?.g_control?.trend || []
            const d = ctrl.length > 1 && trend.length > 1 ? (cohensD && ctrl ? cohensD(ctrl, trend) : null) : null
            const m = mean ? mean(trend) : gdata.current
            const se = standardError ? standardError(trend) : null
            const ci = se !== null && confidenceInterval ? confidenceInterval(m, se, 0.95) : gdata.confInterval
            return [gid, {
              ...gdata,
              trend,
              current: Number(m.toFixed(2)),
              confInterval: ci ? [Number(ci[0].toFixed(2)), Number(ci[1].toFixed(2))] : gdata.confInterval,
              effectSize: d !== null ? Number(d.toFixed(3)) : gdata.effectSize,
              effectSizeLabel: effectSizeLabel ? effectSizeLabel(d) : gdata.effectSizeLabel,
              effectSizeLevel: effectSizeLevel ? effectSizeLevel(d) : gdata.effectSizeLevel
            }]
          })
        )
      }))
      return wrap(data)
    }

    if (endpoint.includes('/dimensions')) {
      return wrap({
        versions: ['v1.0.0', 'v1.1.0', 'v1.2.0', 'v2.0.0-beta'],
        channels: ['AppStore', 'GooglePlay', '华为', '小米', 'OPPO', 'vivo'],
        cohorts: ['新用户', '次周留存', '月活用户', '沉睡召回'],
        funnels: ['浏览→加购', '加购→下单', '下单→支付', '浏览→支付']
      })
    }

    if (endpoint.includes('/traffic-config')) {
      const groups = mock.experimentGroups[expId] || []
      return wrap({
        totalTraffic: mock.experiments.find(e => e.id === expId)?.traffic || 0,
        groups: groups.map(g => ({ id: g.id, name: g.name, traffic: g.traffic, color: g.color })),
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
        userAttributeRules: [
          { attribute: 'age', operator: 'between', value: [18, 45] },
          { attribute: 'region', operator: 'in', value: ['cn-north', 'cn-east', 'cn-south'] },
          { attribute: 'device', operator: 'in', value: ['ios', 'android'] },
          { attribute: 'userLevel', operator: 'gte', value: 1 }
        ],
        filters: { minVersion: '1.0.0', regions: ['cn-north', 'cn-east', 'cn-south'], userSegments: ['new_user', 'active_user'] }
      })
    }

    return wrap(null)
  }

  async fetchExperiments() {
    return this._retry(() => this.request('/experiments'))
  }

  async fetchExperimentGroups(experimentId) {
    return this._retry(() => this.request(`/experiments/${experimentId}/groups`))
  }

  async fetchExperimentMetrics(experimentId, filters = {}) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'all') params.set(k, v)
    })
    const qs = params.toString()
    return this._retry(() => this.request(`/experiments/${experimentId}/metrics${qs ? '?' + qs : ''}`))
  }

  async fetchDimensions(experimentId) {
    return this._retry(() => this.request(`/experiments/${experimentId}/dimensions`))
  }

  async fetchTrafficConfig(experimentId) {
    return this._retry(() => this.request(`/experiments/${experimentId}/traffic-config`))
  }

  async updateTrafficConfig(experimentId, config) {
    if (this.useMock) {
      await this._delay(300)
      return { code: 0, message: 'ok', data: { success: true, updatedAt: Date.now() } }
    }
    return this.request(`/experiments/${experimentId}/traffic-config`, {
      method: 'PUT',
      body: JSON.stringify(config)
    })
  }

  async triggerAlert(experimentId, type, payload) {
    if (this.useMock) {
      await this._delay(150)
      console.warn('[Alert Hook]', { experimentId, type, payload, at: new Date().toISOString() })
      return { code: 0, data: { delivered: true, alertId: 'alert_' + Date.now() } }
    }
    return this.request(`/experiments/${experimentId}/alerts`, {
      method: 'POST',
      body: JSON.stringify({ type, payload })
    })
  }
}
