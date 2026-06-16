export const AlertType = {
  NEGATIVE_SIGNIFICANT: 'negative_significant',
  POSITIVE_SIGNIFICANT: 'positive_significant',
  SAMPLE_INSUFFICIENT: 'sample_insufficient',
  DAILY_SUMMARY: 'daily_summary',
  TRAFFIC_ANOMALY: 'traffic_anomaly',
  SYSTEM_ERROR: 'system_error',
  DATA_QUALITY: 'data_quality'
}

export const AlertStatus = {
  NEW: 'new',
  DEDUPED: 'deduped',
  SUPPRESSED: 'suppressed',
  THROTTLED: 'throttled',
  DELIVERED: 'delivered',
  FAILED: 'failed',
  ESCALATED: 'escalated',
  COOLING_DOWN: 'cooling_down'
}

export const AlertSeverity = {
  CRITICAL: 'critical',
  HIGH: 'high',
  WARNING: 'warning',
  INFO: 'info',
  LOW: 'low'
}

export const EscalationReason = {
  COOLDOWN_BYPASS: 'cooldown_bypass',
  THROTTLE_BYPASS: 'throttle_bypass',
  SUPPRESS_BYPASS: 'suppress_bypass',
  MANUAL: 'manual',
  AUTOMATIC: 'automatic'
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
      enableEscalation: config.enableEscalation ?? true,
      escalationSeverityThreshold: config.escalationSeverityThreshold ?? AlertSeverity.CRITICAL,
      escalationWebhooks: config.escalationWebhooks ?? [],
      cooldownPeriod: config.cooldownPeriod ?? 0,
      minEscalationInterval: config.minEscalationInterval ?? 300000,
      autoEscalationRules: config.autoEscalationRules ?? [],
      ...config
    }
    this._history = []
    this._activeAlerts = new Map()
    this._throttleCounts = new Map()
    this._listeners = new Set()
    this._webhookUrls = new Set()
    this._escalationWebhooks = new Set(this.config.escalationWebhooks)
    this._lastEscalationAt = 0
    this._escalationCount = 0
    this._coolingDownAlerts = new Map()
    this._triggerLock = Promise.resolve()
  }

  addWebhook(url) {
    this._webhookUrls.add(url)
    return () => this._webhookUrls.delete(url)
  }

  addEscalationWebhook(url) {
    this._escalationWebhooks.add(url)
    return () => this._escalationWebhooks.delete(url)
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

  addAutoEscalationRule(rule) {
    this.config.autoEscalationRules.push(rule)
    return () => {
      const idx = this.config.autoEscalationRules.indexOf(rule)
      if (idx >= 0) this.config.autoEscalationRules.splice(idx, 1)
    }
  }

  onAlert(handler) {
    this._listeners.add(handler)
    return () => this._listeners.delete(handler)
  }

  isInCooldown(alert) {
    const existing = this._coolingDownAlerts.get(alert.dedupKey)
    if (!existing) return false
    return (Date.now() - existing.triggeredAt) < this.config.cooldownPeriod
  }

  getCooldownInfo(alert) {
    const existing = this._coolingDownAlerts.get(alert.dedupKey)
    if (!existing) return null
    const remaining = Math.max(0, this.config.cooldownPeriod - (Date.now() - existing.triggeredAt))
    return {
      remainingMs: remaining,
      remainingSeconds: Math.ceil(remaining / 1000),
      triggeredAt: existing.triggeredAt,
      escalationCount: existing.escalationCount || 0
    }
  }

  shouldAutoEscalate(alert, checkResult, context = {}) {
    if (!this.config.enableEscalation) return false

    const severityOrder = [AlertSeverity.LOW, AlertSeverity.INFO, AlertSeverity.WARNING, AlertSeverity.HIGH, AlertSeverity.CRITICAL]
    const alertSeverityIndex = severityOrder.indexOf(alert.severity)
    const thresholdIndex = severityOrder.indexOf(this.config.escalationSeverityThreshold)

    if (context.isCooldown && this.config.cooldownPeriod > 0 && alertSeverityIndex >= thresholdIndex) {
      return true
    }

    if (context.isDedup && this.config.dedupWindow > 0 && alertSeverityIndex >= thresholdIndex && checkResult?.info?.count >= 3) {
      return true
    }

    if (context.isSuppress && this.config.suppressRules?.length > 0 && alertSeverityIndex >= thresholdIndex) {
      return false
    }

    if (context.isThrottle && this.config.throttleLimit > 0 && alertSeverityIndex >= thresholdIndex) {
      return false
    }

    for (const rule of this.config.autoEscalationRules) {
      if (this._matchEscalationRule(rule, alert, checkResult)) {
        return true
      }
    }

    return false
  }

  _matchEscalationRule(rule, alert, checkResult) {
    if (rule.types && !rule.types.includes(alert.type)) return false
    if (rule.minSeverity) {
      const severityOrder = [AlertSeverity.LOW, AlertSeverity.INFO, AlertSeverity.WARNING, AlertSeverity.HIGH, AlertSeverity.CRITICAL]
      if (severityOrder.indexOf(alert.severity) < severityOrder.indexOf(rule.minSeverity)) return false
    }
    if (rule.experimentIds && !rule.experimentIds.includes(alert.experimentId)) return false
    if (rule.duplicateCountThreshold && checkResult?.info?.count < rule.duplicateCountThreshold) return false
    if (rule.customCondition && typeof rule.customCondition === 'function') {
      return rule.customCondition(alert, checkResult)
    }
    return true
  }

  async escalate(alert, reason = EscalationReason.MANUAL, bypassChecks = false) {
    if (!this.config.enableEscalation && !bypassChecks) {
      return { success: false, reason: 'escalation_disabled' }
    }

    const now = Date.now()
    if (!bypassChecks && (now - this._lastEscalationAt) < this.config.minEscalationInterval) {
      return {
        success: false,
        reason: 'rate_limited',
        retryAfterMs: this.config.minEscalationInterval - (now - this._lastEscalationAt)
      }
    }

    const escalation = {
      ...alert,
      id: `escalation_${now}_${Math.random().toString(36).slice(2, 9)}`,
      originalAlertId: alert.id,
      escalationReason: reason,
      escalatedAt: now,
      escalationNumber: ++this._escalationCount,
      status: AlertStatus.ESCALATED
    }

    try {
      await this._deliverEscalation(escalation)
      this._lastEscalationAt = now
      this._coolingDownAlerts.set(alert.dedupKey, {
        triggeredAt: now,
        escalationCount: (this._coolingDownAlerts.get(alert.dedupKey)?.escalationCount || 0) + 1
      })
      this._recordAlert(escalation)
      this._notifyListeners(escalation)
      return { success: true, escalation }
    } catch (e) {
      escalation.status = AlertStatus.FAILED
      escalation.error = e.message
      this._recordAlert(escalation)
      return { success: false, reason: 'delivery_failed', error: e.message }
    }
  }

  async _deliverEscalation(escalation) {
    const allWebhooks = new Set([...this._webhookUrls, ...this._escalationWebhooks])
    const results = []

    for (const url of allWebhooks) {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), this.config.webhookTimeout * 2)
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Alert-Escalation': 'true',
            'X-Escalation-Reason': escalation.escalationReason
          },
          body: JSON.stringify(escalation),
          signal: controller.signal
        })
        clearTimeout(timeoutId)
        results.push({ url, ok: res.ok, status: res.status })
      } catch (e) {
        results.push({ url, ok: false, error: e.message })
      }
    }

    escalation.deliveryResults = results

    const allFailed = results.length > 0 && results.every(r => !r.ok)
    if (allFailed) {
      throw new Error('All escalation webhooks failed')
    }
  }

  async trigger(type, payload, options = {}) {
    const alert = this._createAlert(type, payload, options)
    const bypassAll = options.bypassCooling ?? options.urgent ?? false

    const result = this._triggerLock.then(() => this._triggerInternal(alert, bypassAll, options))
    this._triggerLock = result.catch(() => {})
    return result
  }

  async _triggerInternal(alert, bypassAll, options) {

    if (!bypassAll && this.config.cooldownPeriod > 0) {
      const cooldownInfo = this.getCooldownInfo(alert)
      if (cooldownInfo && cooldownInfo.remainingMs > 0) {
        alert.status = AlertStatus.COOLING_DOWN
        alert.cooldownInfo = cooldownInfo

        if (this.shouldAutoEscalate(alert, null, { isCooldown: true }) && !options.preventEscalation) {
          const escalateResult = await this.escalate(alert, EscalationReason.COOLDOWN_BYPASS, true)
          if (escalateResult.success) {
            alert.escalationInfo = {
              escalated: true,
              reason: EscalationReason.COOLDOWN_BYPASS,
              escalationId: escalateResult.escalation.id
            }
            alert.status = AlertStatus.ESCALATED
          }
        }

        this._recordAlert(alert)
        return alert
      }

      if (cooldownInfo && cooldownInfo.remainingMs === 0) {
        this._coolingDownAlerts.delete(alert.dedupKey)
      }
    }

    const dedupResult = this._checkDedup(alert)
    if (dedupResult.isDuplicate) {
      alert.status = AlertStatus.DEDUPED
      alert.dedupInfo = dedupResult.info

      if (!bypassAll && this.shouldAutoEscalate(alert, dedupResult, { isDedup: true }) && !options.preventEscalation) {
        const escalateResult = await this.escalate(alert, EscalationReason.AUTOMATIC, false)
        if (escalateResult.success) {
          alert.escalationInfo = {
            escalated: true,
            reason: EscalationReason.AUTOMATIC,
            escalationId: escalateResult.escalation.id
          }
          alert.status = AlertStatus.ESCALATED
        }
      }

      this._recordAlert(alert)
      return alert
    }

    const suppressResult = this._checkSuppress(alert)
    if (suppressResult.suppressed && !bypassAll) {
      alert.status = AlertStatus.SUPPRESSED
      alert.suppressInfo = suppressResult.info

      if (this.shouldAutoEscalate(alert, suppressResult, { isSuppress: true }) && !options.preventEscalation) {
        const escalateResult = await this.escalate(alert, EscalationReason.SUPPRESS_BYPASS, true)
        if (escalateResult.success) {
          alert.escalationInfo = {
            escalated: true,
            reason: EscalationReason.SUPPRESS_BYPASS,
            escalationId: escalateResult.escalation.id
          }
          alert.status = AlertStatus.ESCALATED
        }
      }

      this._recordAlert(alert)
      return alert
    }

    const throttleResult = this._checkThrottle(alert)
    if (throttleResult.throttled && !bypassAll) {
      alert.status = AlertStatus.THROTTLED
      alert.throttleInfo = throttleResult.info

      if (this.shouldAutoEscalate(alert, throttleResult, { isThrottle: true }) && !options.preventEscalation) {
        const escalateResult = await this.escalate(alert, EscalationReason.THROTTLE_BYPASS, true)
        if (escalateResult.success) {
          alert.escalationInfo = {
            escalated: true,
            reason: EscalationReason.THROTTLE_BYPASS,
            escalationId: escalateResult.escalation.id
          }
          alert.status = AlertStatus.ESCALATED
        }
      }

      this._recordAlert(alert)
      return alert
    }

    try {
      await this._deliverAlert(alert)
      alert.status = AlertStatus.DELIVERED

      if (!bypassAll && this.config.cooldownPeriod > 0) {
        this._coolingDownAlerts.set(alert.dedupKey, {
          triggeredAt: Date.now(),
          escalationCount: 0
        })
      }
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
    this._coolingDownAlerts.clear()
    this._lastEscalationAt = 0
    this._escalationCount = 0
  }

  getEscalationStats() {
    return {
      totalEscalations: this._escalationCount,
      lastEscalationAt: this._lastEscalationAt,
      coolingDownCount: this._coolingDownAlerts.size,
      escalationWebhooks: this._escalationWebhooks.size,
      minEscalationInterval: this.config.minEscalationInterval
    }
  }

  destroy() {
    this.clearHistory()
    this._listeners.clear()
    this._webhookUrls.clear()
    this._escalationWebhooks.clear()
  }
}

let _sharedManager = null

export function getAlertManager() {
  if (!_sharedManager) {
    _sharedManager = new AlertManager()
  }
  return _sharedManager
}
