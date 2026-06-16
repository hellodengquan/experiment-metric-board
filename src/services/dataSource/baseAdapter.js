import { StreamEvent, DataSourceError } from './types.js'
import {
  NetworkQualityMonitor,
  getNetworkQualityMonitor,
  adaptiveBackoffDelay,
  adaptiveMaxRetries,
  NetworkQualityLevel
} from '../../utils/networkQuality.js'

export class BaseDataSourceAdapter {
  constructor(config = {}) {
    this.config = {
      timeout: 8000,
      maxRetries: 2,
      baseUrl: '/api/v1',
      adaptiveRetry: config.adaptiveRetry !== false,
      ...config
    }
    this._listeners = new Map()
    this._connected = false
    this._qualityMonitor = this.config.adaptiveRetry
      ? getNetworkQualityMonitor()
      : null
  }

  get connected() {
    return this._connected
  }

  on(eventType, handler) {
    if (!this._listeners.has(eventType)) {
      this._listeners.set(eventType, new Set())
    }
    this._listeners.get(eventType).add(handler)
    return () => this.off(eventType, handler)
  }

  off(eventType, handler) {
    if (this._listeners.has(eventType)) {
      this._listeners.get(eventType).delete(handler)
    }
  }

  _emit(eventType, payload) {
    const evt = new StreamEvent(eventType, payload)
    if (this._listeners.has(eventType)) {
      this._listeners.get(eventType).forEach(handler => {
        try { handler(evt) } catch (e) { console.error('Event handler error:', e) }
      })
    }
    if (this._listeners.has('*')) {
      this._listeners.get('*').forEach(handler => {
        try { handler(evt) } catch (e) { console.error('Event handler error:', e) }
      })
    }
  }

  async connect() {
    this._connected = true
    this._emit('connected', { adapter: this.constructor.name })
    return true
  }

  async disconnect() {
    this._connected = false
    this._emit('disconnected', { adapter: this.constructor.name })
    return true
  }

  async request(endpoint, options = {}) {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async fetchExperiments() {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async fetchExperimentGroups(experimentId) {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async fetchExperimentMetrics(experimentId, filters = {}) {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async fetchDimensions(experimentId) {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async fetchTrafficConfig(experimentId) {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async updateTrafficConfig(experimentId, config) {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async triggerAlert(experimentId, type, payload) {
    throw new DataSourceError('Method not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  get networkQuality() {
    return this._qualityMonitor?.quality || NetworkQualityLevel.UNKNOWN
  }

  _recordRequestResult(success, rtt = null) {
    if (this._qualityMonitor) {
      this._qualityMonitor.recordRequest(success, rtt)
    }
  }

  async _retry(fn, { retries, baseDelay = 300, backoff = 'adaptive' } = {}) {
    let actualRetries = retries
    if (actualRetries === undefined && this.config.adaptiveRetry && this._qualityMonitor) {
      actualRetries = adaptiveMaxRetries(this._qualityMonitor.quality)
    } else if (actualRetries === undefined) {
      actualRetries = this.config.maxRetries
    }

    let lastError = null
    let totalStartTime = performance.now()

    for (let attempt = 0; attempt <= actualRetries; attempt++) {
      const startTime = performance.now()
      try {
        const result = await fn()
        const rtt = performance.now() - startTime
        this._recordRequestResult(true, rtt)
        return result
      } catch (e) {
        lastError = e
        const rtt = performance.now() - startTime
        this._recordRequestResult(false, rtt)

        if (attempt < actualRetries && e.retryable !== false) {
          let delay
          if (backoff === 'adaptive' && this._qualityMonitor) {
            delay = adaptiveBackoffDelay(baseDelay, attempt, this._qualityMonitor.quality)
          } else if (backoff === 'exponential') {
            delay = baseDelay * Math.pow(2, attempt)
          } else {
            delay = baseDelay * (attempt + 1)
          }
          await this._delay(delay)
        } else {
          break
        }
      }
    }
    throw lastError
  }

  destroy() {
    this.disconnect()
    this._listeners.clear()
  }
}
