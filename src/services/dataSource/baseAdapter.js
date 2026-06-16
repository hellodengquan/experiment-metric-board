import { StreamEvent, DataSourceError } from './types.js'

export class BaseDataSourceAdapter {
  constructor(config = {}) {
    this.config = {
      timeout: 8000,
      maxRetries: 2,
      baseUrl: '/api/v1',
      ...config
    }
    this._listeners = new Map()
    this._connected = false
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

  async _retry(fn, { retries = this.config.maxRetries, baseDelay = 300, backoff = 'exponential' } = {}) {
    let lastError = null
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await fn()
      } catch (e) {
        lastError = e
        if (attempt < retries && (e.retryable !== false)) {
          const delay = backoff === 'exponential'
            ? baseDelay * Math.pow(2, attempt)
            : baseDelay * (attempt + 1)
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
