export const NetworkQualityLevel = {
  EXCELLENT: 'excellent',
  GOOD: 'good',
  NORMAL: 'normal',
  POOR: 'poor',
  UNKNOWN: 'unknown'
}

export const NetworkEffectiveType = {
  SLOW_2G: 'slow-2g',
  _2G: '2g',
  _3G: '3g',
  _4G: '4g',
  _5G: '5g',
  WIFI: 'wifi',
  ETHERNET: 'ethernet',
  UNKNOWN: 'unknown'
}

export const DataSaverMode = {
  ON: 'on',
  OFF: 'off',
  UNKNOWN: 'unknown'
}

const EFFECTIVE_TYPE_QUALITY_MAP = {
  [NetworkEffectiveType._5G]: NetworkQualityLevel.EXCELLENT,
  [NetworkEffectiveType._4G]: NetworkQualityLevel.GOOD,
  [NetworkEffectiveType.WIFI]: NetworkQualityLevel.GOOD,
  [NetworkEffectiveType.ETHERNET]: NetworkQualityLevel.EXCELLENT,
  [NetworkEffectiveType._3G]: NetworkQualityLevel.NORMAL,
  [NetworkEffectiveType._2G]: NetworkQualityLevel.POOR,
  [NetworkEffectiveType.SLOW_2G]: NetworkQualityLevel.POOR,
  [NetworkEffectiveType.UNKNOWN]: NetworkQualityLevel.UNKNOWN
}

const QUALITY_WEIGHTS = {
  [NetworkQualityLevel.EXCELLENT]: { maxRetries: 3, baseDelay: 200, timeout: 5000, jitter: 0.1 },
  [NetworkQualityLevel.GOOD]: { maxRetries: 3, baseDelay: 300, timeout: 8000, jitter: 0.15 },
  [NetworkQualityLevel.NORMAL]: { maxRetries: 2, baseDelay: 500, timeout: 12000, jitter: 0.2 },
  [NetworkQualityLevel.POOR]: { maxRetries: 1, baseDelay: 1000, timeout: 20000, jitter: 0.3 },
  [NetworkQualityLevel.UNKNOWN]: { maxRetries: 2, baseDelay: 500, timeout: 10000, jitter: 0.2 }
}

const DATA_SAVER_OVERRIDES = {
  reduceSamplingRate: 0.5,
  disableStreaming: true,
  maxRetries: 1,
  batchRequests: true,
  disablePreloading: true,
  compressData: true
}

export class NetworkQualityMonitor {
  constructor(options = {}) {
    this._quality = NetworkQualityLevel.UNKNOWN
    this._effectiveType = NetworkEffectiveType.UNKNOWN
    this._downlink = null
    this._rttHistory = []
    this._failureRate = 0
    this._totalRequests = 0
    this._failedRequests = 0
    this._listeners = new Set()
    this._checkInterval = options.checkInterval || 30000
    this._maxHistory = options.maxHistory || 20
    this._autoCheck = options.autoCheck !== false
    this._checkTimer = null
    this._dataSaverMode = DataSaverMode.UNKNOWN
    this._dataSaverOverrides = null
    this._connectionListener = null

    this._detectNetworkInfo()

    if (this._autoCheck) {
      this._startAutoCheck()
    }
  }

  get quality() { return this._quality }
  get effectiveType() { return this._effectiveType }
  get downlink() { return this._downlink }
  get dataSaverMode() { return this._dataSaverMode }
  get rtt() {
    if (this._rttHistory.length === 0) return 0
    return this._rttHistory.reduce((s, r) => s + r, 0) / this._rttHistory.length
  }
  get failureRate() { return this._failureRate }

  get networkInfo() {
    return {
      quality: this._quality,
      effectiveType: this._effectiveType,
      downlink: this._downlink,
      rtt: this.rtt,
      failureRate: this._failureRate,
      dataSaverMode: this._dataSaverMode,
      dataSaverOverrides: this._dataSaverOverrides,
      timestamp: Date.now()
    }
  }

  getRetryConfig() {
    let config = { ...QUALITY_WEIGHTS[this._quality] }

    if (this._dataSaverMode === DataSaverMode.ON && this._dataSaverOverrides) {
      if (this._dataSaverOverrides.maxRetries !== undefined) {
        config.maxRetries = this._dataSaverOverrides.maxRetries
      }
    }

    return config
  }

  getRequestPolicy() {
    return {
      ...this.getRetryConfig(),
      streamingDisabled: this._dataSaverOverrides?.disableStreaming ?? false,
      batchRequests: this._dataSaverOverrides?.batchRequests ?? false,
      compressData: this._dataSaverOverrides?.compressData ?? false,
      preloadingDisabled: this._dataSaverOverrides?.disablePreloading ?? false,
      samplingRate: this._dataSaverOverrides?.reduceSamplingRate ?? 1.0
    }
  }

  recordRequest(success, rtt = null) {
    this._totalRequests++
    if (!success) this._failedRequests++
    this._failureRate = this._totalRequests > 0 ? this._failedRequests / this._totalRequests : 0

    if (rtt !== null && rtt > 0) {
      this._rttHistory.push(rtt)
      if (this._rttHistory.length > this._maxHistory) {
        this._rttHistory.shift()
      }
    }

    this._updateQuality()
  }

  _detectNetworkInfo() {
    if (typeof navigator === 'undefined') return

    try {
      const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection

      if (connection) {
        this._effectiveType = connection.effectiveType || NetworkEffectiveType.UNKNOWN
        this._downlink = connection.downlink || null

        if (connection.saveData) {
          this._dataSaverMode = DataSaverMode.ON
          this._dataSaverOverrides = { ...DATA_SAVER_OVERRIDES }
        } else {
          this._dataSaverMode = DataSaverMode.OFF
          this._dataSaverOverrides = null
        }

        this._connectionListener = () => {
          this._effectiveType = connection.effectiveType || NetworkEffectiveType.UNKNOWN
          this._downlink = connection.downlink || null
          this._dataSaverMode = connection.saveData ? DataSaverMode.ON : DataSaverMode.OFF
          this._dataSaverOverrides = connection.saveData ? { ...DATA_SAVER_OVERRIDES } : null
          this._updateQuality()
          this._notifyChange(this._quality, this._quality, {
            effectiveType: this._effectiveType,
            dataSaverMode: this._dataSaverMode
          })
        }

        connection.addEventListener?.('change', this._connectionListener)

        const typeBasedQuality = EFFECTIVE_TYPE_QUALITY_MAP[this._effectiveType]
        if (typeBasedQuality && typeBasedQuality !== NetworkQualityLevel.UNKNOWN) {
          this._quality = typeBasedQuality
        }
      }
    } catch (e) {
      console.warn('Network info detection failed:', e)
    }

    if (typeof navigator !== 'undefined' && navigator.connection?.saveData !== undefined) {
    } else {
      this._detectDataSaverFallback()
    }
  }

  _detectDataSaverFallback() {
    if (typeof navigator === 'undefined') return

    try {
      const prefersReducedData = matchMedia?.('(prefers-reduced-data: reduce)').matches
      if (prefersReducedData) {
        this._dataSaverMode = DataSaverMode.ON
        this._dataSaverOverrides = {
          ...DATA_SAVER_OVERRIDES,
          reduceSamplingRate: 0.3,
          disableStreaming: true
        }
      }
    } catch (e) {
    }
  }

  _updateQuality() {
    const avgRtt = this.rtt
    const failureRate = this._failureRate
    let newQuality = NetworkQualityLevel.UNKNOWN

    const typeBasedQuality = EFFECTIVE_TYPE_QUALITY_MAP[this._effectiveType]

    if (avgRtt > 0) {
      if (avgRtt < 100 && failureRate < 0.01) {
        newQuality = NetworkQualityLevel.EXCELLENT
      } else if (avgRtt < 300 && failureRate < 0.03) {
        newQuality = NetworkQualityLevel.GOOD
      } else if (avgRtt < 800 && failureRate < 0.08) {
        newQuality = NetworkQualityLevel.NORMAL
      } else {
        newQuality = NetworkQualityLevel.POOR
      }
    } else if (typeBasedQuality && typeBasedQuality !== NetworkQualityLevel.UNKNOWN) {
      newQuality = typeBasedQuality
    } else if (failureRate > 0.1) {
      newQuality = NetworkQualityLevel.POOR
    }

    if (this._dataSaverMode === DataSaverMode.ON && newQuality === NetworkQualityLevel.UNKNOWN) {
      newQuality = NetworkQualityLevel.NORMAL
    }

    if (newQuality !== this._quality) {
      const old = this._quality
      this._quality = newQuality
      this._notifyChange(old, newQuality)
    }
  }

  onChange(callback) {
    this._listeners.add(callback)
    return () => this._listeners.delete(callback)
  }

  _notifyChange(oldQuality, newQuality) {
    this._listeners.forEach(cb => {
      try { cb({ old: oldQuality, new: newQuality, rtt: this.rtt, failureRate: this._failureRate }) }
      catch (e) { console.error('Quality listener error:', e) }
    })
  }

  async _startAutoCheck() {
    if (this._checkTimer) clearInterval(this._checkTimer)
    this._checkTimer = setInterval(() => {
      this._ping().then(rtt => {
        if (rtt > 0) this.recordRequest(true, rtt)
      }).catch(() => {
        this.recordRequest(false)
      })
    }, this._checkInterval)
  }

  async _ping() {
    if (typeof navigator === 'undefined' || !navigator.onLine) return -1

    const start = performance.now()
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)
      await fetch('/ping', {
        method: 'HEAD',
        cache: 'no-cache',
        signal: controller.signal
      })
      clearTimeout(timeoutId)
      return performance.now() - start
    } catch (e) {
      return -1
    }
  }

  destroy() {
    if (this._checkTimer) {
      clearInterval(this._checkTimer)
      this._checkTimer = null
    }
    if (this._connectionListener && typeof navigator !== 'undefined') {
      const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection
      connection?.removeEventListener?.('change', this._connectionListener)
      this._connectionListener = null
    }
    this._listeners.clear()
  }

  setDataSaverMode(enabled, overrides = null) {
    this._dataSaverMode = enabled ? DataSaverMode.ON : DataSaverMode.OFF
    this._dataSaverOverrides = enabled ? (overrides || { ...DATA_SAVER_OVERRIDES }) : null
    this._updateQuality()
    this._notifyChange(this._quality, this._quality, {
      dataSaverMode: this._dataSaverMode,
      overrides: this._dataSaverOverrides
    })
  }
}

let _sharedMonitor = null

export function getNetworkQualityMonitor() {
  if (!_sharedMonitor) {
    _sharedMonitor = new NetworkQualityMonitor()
  }
  return _sharedMonitor
}

export function adaptiveBackoffDelay(baseDelay, attempt, quality = NetworkQualityLevel.UNKNOWN) {
  const config = QUALITY_WEIGHTS[quality] || QUALITY_WEIGHTS[NetworkQualityLevel.UNKNOWN]
  const jitter = config.jitter
  const exponential = baseDelay * Math.pow(2, attempt)
  const jitterAmount = exponential * jitter * (Math.random() * 2 - 1)
  return Math.max(baseDelay, Math.floor(exponential + jitterAmount))
}

export function adaptiveMaxRetries(quality = NetworkQualityLevel.UNKNOWN) {
  return QUALITY_WEIGHTS[quality]?.maxRetries ?? 2
}

export function adaptiveTimeout(quality = NetworkQualityLevel.UNKNOWN) {
  return QUALITY_WEIGHTS[quality]?.timeout ?? 10000
}
