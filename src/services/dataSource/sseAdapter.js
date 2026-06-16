import { RestDataSourceAdapter } from './restAdapter.js'
import { StreamEventType, DataSourceError } from './types.js'
import { BackpressureController, BackpressureStrategy } from '../../utils/backpressure.js'

export class SseDataSourceAdapter extends RestDataSourceAdapter {
  constructor(config = {}) {
    super(config)
    this._eventSource = null
    this._subscriptions = new Set()
    this._reconnectAttempts = 0
    this._maxReconnectAttempts = config.maxReconnectAttempts || 5
    this._reconnectDelay = config.reconnectDelay || 1000
    this._mockStreamTimer = null
    this._backpressure = new BackpressureController({
      highWaterMark: config.highWaterMark ?? 200,
      lowWaterMark: config.lowWaterMark ?? 50,
      strategy: config.backpressureStrategy ?? BackpressureStrategy.DROP_OLDEST,
      batchSize: config.batchSize ?? 20,
      onOverflow: (stats) => {
        this._emit(StreamEventType.ERROR, {
          type: 'backpressure_overflow',
          ...stats,
          message: `SSE stream backpressure: ${stats.totalDropped} events dropped`
        })
      }
    })

    this._backpressure.setProcessor(async (items) => {
      items.forEach(item => {
        const { type, payload } = item
        this._subscriptions.forEach(sub => {
          if (!sub.experimentId || sub.experimentId === payload?.experimentId) {
            try { sub.handler(payload) } catch (e) { console.error('SSE handler error:', e) }
          }
        })
      })
    })
  }

  async connect() {
    if (this.connected) return true

    if (this.useMock) {
      return this._connectMock()
    }
    return this._connectReal()
  }

  async _connectReal() {
    return new Promise((resolve, reject) => {
      try {
        const url = `${this.config.baseUrl}/stream`
        this._eventSource = new EventSource(url)

        this._eventSource.onopen = () => {
          this._connected = true
          this._reconnectAttempts = 0
          this._emit(StreamEventType.CONNECTED, { type: 'sse' })
          resolve(true)
        }

        this._eventSource.onerror = (e) => {
          if (!this._connected) {
            reject(new DataSourceError('SSE connection failed', { code: 'SSE_CONNECT_FAILED', retryable: true }))
            return
          }
          this._emit(StreamEventType.ERROR, { error: e })
          this._tryReconnect()
        }

        this._eventSource.addEventListener('metric_update', (e) => {
          try {
            const data = JSON.parse(e.data)
            this._emitWithBackpressure(StreamEventType.METRIC_UPDATE, data, 1)
          } catch (err) {
            console.error('SSE metric parse error:', err)
          }
        })

        this._eventSource.addEventListener('experiment_status', (e) => {
          try {
            const data = JSON.parse(e.data)
            this._emitWithBackpressure(StreamEventType.EXPERIMENT_STATUS, data, 2)
          } catch (err) {
            console.error('SSE status parse error:', err)
          }
        })
      } catch (e) {
        reject(new DataSourceError(e.message, { code: 'SSE_INIT_FAILED', retryable: false, original: e }))
      }
    })
  }

  async _connectMock() {
    this._connected = true
    this._emit(StreamEventType.CONNECTED, { type: 'sse-mock' })
    this._startMockStream()
    return true
  }

  _startMockStream() {
    if (this._mockStreamTimer) clearInterval(this._mockStreamTimer)

    this._mockStreamTimer = setInterval(() => {
      if (!this._connected) return
      const metrics = ['ctr', 'conversion_rate', 'stay_time']
      const groups = ['g_control', 'g_algo_a', 'g_algo_b']
      const metricId = metrics[Math.floor(Math.random() * metrics.length)]
      const groupId = groups[Math.floor(Math.random() * groups.length)]
      const delta = (Math.random() - 0.5) * 0.02

      this._emitWithBackpressure(StreamEventType.METRIC_UPDATE, {
        experimentId: 'exp_001',
        metricId,
        groupId,
        delta,
        timestamp: Date.now()
      }, 1)
    }, 3000 + Math.random() * 2000)
  }

  _emitWithBackpressure(type, payload, priority = 0) {
    this._backpressure.push({ type, payload }, {
      priority,
      id: `${type}_${payload?.experimentId || 'global'}_${Date.now()}`
    })
    this._emit(type, payload)
  }

  get backpressureStats() {
    return this._backpressure?.stats ?? null
  }

  _tryReconnect() {
    if (this._reconnectAttempts >= this._maxReconnectAttempts) {
      this._connected = false
      this._emit(StreamEventType.DISCONNECTED, { reason: 'max_reconnect_reached' })
      return
    }

    this._reconnectAttempts++
    const delay = this._reconnectDelay * Math.pow(2, this._reconnectAttempts - 1)

    setTimeout(() => {
      if (this.useMock) {
        this._connected = true
        this._emit(StreamEventType.CONNECTED, { type: 'sse-mock-reconnect', attempt: this._reconnectAttempts })
        this._startMockStream()
      } else {
        this.connect().catch(() => {
          this._tryReconnect()
        })
      }
    }, delay)
  }

  subscribe(experimentId, handler) {
    const subscription = { experimentId, handler }
    this._subscriptions.add(subscription)
    return () => this._subscriptions.delete(subscription)
  }

  async disconnect() {
    if (this._mockStreamTimer) {
      clearInterval(this._mockStreamTimer)
      this._mockStreamTimer = null
    }
    if (this._eventSource) {
      this._eventSource.close()
      this._eventSource = null
    }
    this._subscriptions.clear()
    if (this._backpressure) {
      this._backpressure.clear()
    }
    return super.disconnect()
  }

  destroy() {
    this.disconnect()
    if (this._backpressure) {
      this._backpressure.destroy()
      this._backpressure = null
    }
    super.destroy()
  }
}
