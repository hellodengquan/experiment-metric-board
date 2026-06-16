export const AlertType = {
  NEGATIVE_SIGNIFICANT: 'negative_significant',
  POSITIVE_SIGNIFICANT: 'positive_significant',
  SAMPLE_INSUFFICIENT: 'sample_insufficient',
  DAILY_SUMMARY: 'daily_summary',
  TRAFFIC_ANOMALY: 'traffic_anomaly'
}

export const AlertStatus = {
  NEW: 'new',
  DEDUPED: 'deduped',
  SUPPRESSED: 'suppressed',
  THROTTLED: 'throttled',
  DELIVERED: 'delivered',
  FAILED: 'failed'
}

export class AlertManager {
  constructor(config = {}) {
    this.config = {
      dedupWindow: config.dedupWindow ?? 300000,
      throttleLimit: config.throttleLimit ?? 10,
      throttleWindow: config.throttleWindow ?? 3600000,
      maxHistory: config.maxHistory ?? 100,
      suppressRules: config.suppressRules ?? [],
      webhookTimeout: config.webhookTimeout ?? 5000,
      ...config
    }
    this._history = []
    this._activeAlerts = new Map()
    this._throttleCounts = new Map()
    this._listeners = new Set()
    this._webhookUrls = new Set()
  }

  addWebhook(url) {
    this._webhookUrls.add(url)
    return () => this._webhookUrls.delete(url)
  }

  removeWebhook(url) {
    return this._webhookUrls.delete(url)
  }

  addSuppressRule(rule) {
    this.config.suppressRules.push(rule)
    return () => {
      const idx = this.config.suppressRules.indexOf(rule)
      if (idx >= 0) this.config.suppressRules.splice(idx, 1)
    }
  }

  onAlert(handler) {
    this._listeners.add(handler)
    return () => this._listeners.delete(handler)
  }

  async trigger(type, payload, options = {}) {
    const alert = this._createAlert(type, payload, options)

    const dedupResult = this._checkDedup(alert)
    if (dedupResult.isDuplicate) {
      alert.status = AlertStatus.DEDUPED
      alert.dedupInfo = dedupResult.info
      this._recordAlert(alert)
      return alert
    }

    const suppressResult = this._checkSuppress(alert)
    if (suppressResult.suppressed) {
      alert.status = AlertStatus.SUPPRESSED
      alert.suppressInfo = suppressResult.info
      this._recordAlert(alert)
      return alert
    }

    const throttleResult = this._checkThrottle(alert)
    if (throttleResult.throttled) {
      alert.status = AlertStatus.THROTTLED
      alert.throttleInfo = throttleResult.info
      this._recordAlert(alert)
      return alert
    }

    try {
      await this._deliverAlert(alert)
      alert.status = AlertStatus.DELIVERED
    } catch (e) {
      alert.status = AlertStatus.FAILED
      alert.error = e.message
    }

    this._recordAlert(alert)
    this._notifyListeners(alert)
    return alert
  }

  _createAlert(type, payload, options = {}) {
    const now = Date.now()
    const dedupKey = options.dedupKey ?? this._generateDedupKey(type, payload)
    return {
      id: `alert_${now}_${Math.random().toString(36).slice(2, 9)}`,
      type,
      payload,
      dedupKey,
      severity: options.severity ?? this._defaultSeverity(type),
      status: AlertStatus.NEW,
      createdAt: now,
      deliveredAt: null,
      experimentId: options.experimentId ?? payload?.experimentId ?? null,
      metadata: options.metadata ?? {}
    }
  }

  _generateDedupKey(type, payload) {
    const relevant = { type, ...this._extractKeyFields(type, payload) }
    return Object.entries(relevant)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('&')
  }

  _extractKeyFields(type, payload) {
    switch (type) {
      case AlertType.NEGATIVE_SIGNIFICANT:
      case AlertType.POSITIVE_SIGNIFICANT:
        return {
          experimentId: payload.experimentId,
          metricId: payload.metricId,
          groupId: payload.groupId
        }
      case AlertType.SAMPLE_INSUFFICIENT:
        return { experimentId: payload.experimentId, metricId: payload.metricId }
      case AlertType.DAILY_SUMMARY:
        return { experimentId: payload.experimentId, date: payload.date }
      default:
        return { type }
    }
  }

  _defaultSeverity(type) {
    switch (type) {
      case AlertType.NEGATIVE_SIGNIFICANT: return 'critical'
      case AlertType.TRAFFIC_ANOMALY: return 'warning'
      case AlertType.POSITIVE_SIGNIFICANT: return 'info'
      case AlertType.SAMPLE_INSUFFICIENT: return 'warning'
      case AlertType.DAILY_SUMMARY: return 'info'
      default: return 'info'
    }
  }

  _checkDedup(alert) {
    const now = Date.now()
    const existing = this._activeAlerts.get(alert.dedupKey)

    if (existing && (now - existing.lastTriggeredAt) < this.config.dedupWindow) {
      existing.count = (existing.count || 1) + 1
      existing.lastTriggeredAt = now
      return {
        isDuplicate: true,
        info: {
          count: existing.count,
          lastTriggeredAt: existing.lastTriggeredAt,
          windowMs: this.config.dedupWindow
        }
      }
    }

    this._activeAlerts.set(alert.dedupKey, {
      alertId: alert.id,
      lastTriggeredAt: now,
      count: 1
    })

    return { isDuplicate: false }
  }

  _checkSuppress(alert) {
    for (const rule of this.config.suppressRules) {
      if (this._matchSuppressRule(rule, alert)) {
        return { suppressed: true, info: { rule: rule.name || 'unnamed_rule', reason: rule.reason || '' } }
      }
    }
    return { suppressed: false }
  }

  _matchSuppressRule(rule, alert) {
    if (rule.types && !rule.types.includes(alert.type)) return false
    if (rule.severities && !rule.severities.includes(alert.severity)) return false
    if (rule.experimentIds && alert.experimentId && !rule.experimentIds.includes(alert.experimentId)) return false
    if (rule.timeWindow) {
      const now = new Date()
      const hour = now.getHours()
      const [start, end] = rule.timeWindow
      if (start < end) {
        if (hour < start || hour >= end) return false
      } else {
        if (hour < start && hour >= end) return false
      }
    }
    return true
  }

  _checkThrottle(alert) {
    const now = Date.now()
    const windowStart = now - this.config.throttleWindow
    const key = alert.severity

    if (!this._throttleCounts.has(key)) {
      this._throttleCounts.set(key, [])
    }

    const timestamps = this._throttleCounts.get(key)
    const recent = timestamps.filter(t => t >= windowStart)
    this._throttleCounts.set(key, recent)

    if (recent.length >= this.config.throttleLimit) {
      return {
        throttled: true,
        info: {
          limit: this.config.throttleLimit,
          windowMs: this.config.throttleWindow,
          currentCount: recent.length,
          nextAvailableAt: recent[0] + this.config.throttleWindow
        }
      }
    }

    recent.push(now)
    return { throttled: false }
  }

  async _deliverAlert(alert) {
    const results = []

    for (const url of this._webhookUrls) {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), this.config.webhookTimeout)
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(alert),
          signal: controller.signal
        })
        clearTimeout(timeoutId)
        results.push({ url, ok: res.ok, status: res.status })
      } catch (e) {
        results.push({ url, ok: false, error: e.message })
      }
    }

    alert.deliveryResults = results
    alert.deliveredAt = Date.now()

    const allFailed = results.length > 0 && results.every(r => !r.ok)
    if (allFailed) {
      throw new Error('All webhooks failed')
    }
  }

  _recordAlert(alert) {
    this._history.unshift(alert)
    if (this._history.length > this.config.maxHistory) {
      this._history.pop()
    }
  }

  _notifyListeners(alert) {
    this._listeners.forEach(handler => {
      try { handler(alert) } catch (e) { console.error('Alert listener error:', e) }
    })
  }

  getHistory(filter = {}) {
    let result = [...this._history]
    if (filter.type) result = result.filter(a => a.type === filter.type)
    if (filter.status) result = result.filter(a => a.status === filter.status)
    if (filter.severity) result = result.filter(a => a.severity === filter.severity)
    return result
  }

  getStats() {
    const stats = {
      total: this._history.length,
      byStatus: {},
      byType: {},
      bySeverity: {},
      activeDedupKeys: this._activeAlerts.size
    }

    for (const alert of this._history) {
      stats.byStatus[alert.status] = (stats.byStatus[alert.status] || 0) + 1
      stats.byType[alert.type] = (stats.byType[alert.type] || 0) + 1
      stats.bySeverity[alert.severity] = (stats.bySeverity[alert.severity] || 0) + 1
    }

    return stats
  }

  clearHistory() {
    this._history = []
    this._activeAlerts.clear()
    this._throttleCounts.clear()
  }

  destroy() {
    this.clearHistory()
    this._listeners.clear()
    this._webhookUrls.clear()
  }
}

let _sharedManager = null

export function getAlertManager() {
  if (!_sharedManager) {
    _sharedManager = new AlertManager()
  }
  return _sharedManager
}
