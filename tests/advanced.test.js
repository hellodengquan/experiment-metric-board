import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  wilsonScoreInterval,
  smartConfidenceInterval,
  shouldUseWilson,
  bonferroniCorrection,
  fdrCorrection,
  adjustedAlpha,
  sampleSizeProportionAdjusted,
  sampleSizeMeanAdjusted,
  CorrectionMethod,
  mean,
  confidenceInterval
} from '../src/utils/statistics.js'

import { AlertManager, AlertType, AlertStatus } from '../src/services/alertManager.js'
import {
  NetworkQualityMonitor,
  NetworkQualityLevel,
  adaptiveBackoffDelay,
  adaptiveMaxRetries,
  adaptiveTimeout
} from '../src/utils/networkQuality.js'

describe('Wilson Score 置信区间', () => {
  describe('wilsonScoreInterval', () => {
    it('小样本下应该返回有效的置信区间', () => {
      const [lower, upper] = wilsonScoreInterval(1, 10, 0.95)
      expect(lower).toBeGreaterThan(0)
      expect(upper).toBeLessThan(1)
      expect(lower).toBeLessThan(upper)
    })

    it('大样本下接近正态近似', () => {
      const p = 0.5
      const n = 10000
      const successes = p * n
      const [wl, wu] = wilsonScoreInterval(successes, n, 0.95)
      const se = Math.sqrt(p * (1 - p) / n)
      const [nl, nu] = confidenceInterval(p, se, 0.95)
      expect(Math.abs(wl - nl)).toBeLessThan(0.01)
      expect(Math.abs(wu - nu)).toBeLessThan(0.01)
    })

    it('边界情况：n=0 返回 [0, 1] 完整区间', () => {
      const [lower, upper] = wilsonScoreInterval(0, 0)
      expect(lower).toBe(0)
      expect(upper).toBe(1)
    })

    it('边界情况：successes=0 仍然返回有效区间', () => {
      const [lower, upper] = wilsonScoreInterval(0, 10, 0.95)
      expect(lower).toBe(0)
      expect(upper).toBeGreaterThan(0)
      expect(upper).toBeLessThan(1)
    })

    it('边界情况：successes=n 仍然返回有效区间', () => {
      const [lower, upper] = wilsonScoreInterval(10, 10, 0.95)
      expect(lower).toBeGreaterThan(0)
      expect(lower).toBeLessThan(1)
      expect(upper).toBe(1)
    })

    it('successes > n 返回 NaN', () => {
      const [lower, upper] = wilsonScoreInterval(20, 10)
      expect(Number.isNaN(lower)).toBe(true)
      expect(Number.isNaN(upper)).toBe(true)
    })

    it('successes < 0 返回 NaN', () => {
      const [lower, upper] = wilsonScoreInterval(-1, 10)
      expect(Number.isNaN(lower)).toBe(true)
      expect(Number.isNaN(upper)).toBe(true)
    })

    it('n=1 极端小样本', () => {
      const [lower, upper] = wilsonScoreInterval(0, 1, 0.95)
      expect(lower).toBe(0)
      expect(upper).toBeLessThan(1)
      expect(upper).toBeGreaterThan(0)
    })

    it('不同置信水平应该影响区间宽度', () => {
      const [l95, u95] = wilsonScoreInterval(50, 100, 0.95)
      const [l99, u99] = wilsonScoreInterval(50, 100, 0.99)
      const w95 = u95 - l95
      const w99 = u99 - l99
      expect(w99).toBeGreaterThan(w95)
    })

    it('样本量越大区间越窄', () => {
      const [l10, u10] = wilsonScoreInterval(5, 10, 0.95)
      const [l1000, u1000] = wilsonScoreInterval(500, 1000, 0.95)
      expect(u10 - l10).toBeGreaterThan(u1000 - l1000)
    })
  })

  describe('shouldUseWilson', () => {
    it('小样本应该使用 Wilson', () => {
      expect(shouldUseWilson(5, 10)).toBe(true)
    })

    it('大样本但极端比例应该使用 Wilson', () => {
      expect(shouldUseWilson(2, 1000, 30)).toBe(true)
    })

    it('大样本且比例适中不使用 Wilson', () => {
      expect(shouldUseWilson(500, 1000, 30)).toBe(false)
    })
  })

  describe('smartConfidenceInterval', () => {
    it('比例类指标使用 Wilson', () => {
      const result = smartConfidenceInterval({
        successes: 5,
        n: 20,
        isProportion: true
      })
      expect(result.method).toBe('wilson')
      expect(Array.isArray(result.interval)).toBe(true)
    })

    it('均值类指标使用正态近似', () => {
      const result = smartConfidenceInterval({
        meanVal: 50,
        se: 5
      })
      expect(result.method).toBe('normal')
    })

    it('数据不足返回 unknown', () => {
      const result = smartConfidenceInterval({})
      expect(result.method).toBe('unknown')
    })
  })
})

describe('多重检验校正', () => {
  describe('bonferroniCorrection', () => {
    it('正确计算校正后的 α', () => {
      expect(bonferroniCorrection(0.05, 5)).toBe(0.01)
      expect(bonferroniCorrection(0.05, 10)).toBe(0.005)
    })

    it('无效输入返回 NaN', () => {
      expect(Number.isNaN(bonferroniCorrection(0.05, 0))).toBe(true)
      expect(Number.isNaN(bonferroniCorrection(0, 5))).toBe(true)
      expect(Number.isNaN(bonferroniCorrection(1.5, 5))).toBe(true)
    })

    it('校正后 α 随检验次数增加而减小', () => {
      const alpha = 0.05
      const small = bonferroniCorrection(alpha, 2)
      const large = bonferroniCorrection(alpha, 10)
      expect(large).toBeLessThan(small)
    })
  })

  describe('fdrCorrection', () => {
    it('返回数组结果', () => {
      const pValues = [0.01, 0.04, 0.03, 0.002, 0.5]
      const result = fdrCorrection(pValues, 0.05)
      expect(Array.isArray(result)).toBe(true)
      expect(result.length).toBe(pValues.length)
    })

    it('每个结果包含 adjustedP 和 significant', () => {
      const pValues = [0.01, 0.1, 0.5]
      const result = fdrCorrection(pValues, 0.05)
      expect(result[0]).toHaveProperty('adjustedP')
      expect(result[0]).toHaveProperty('significant')
      expect(result[0]).toHaveProperty('pValue')
    })

    it('空数组返回空数组', () => {
      const result = fdrCorrection([], 0.05)
      expect(result).toEqual([])
    })

    it('NaN 值被跳过', () => {
      const pValues = [0.01, NaN, 0.05]
      const result = fdrCorrection(pValues, 0.05)
      expect(result.length).toBe(3)
      expect(result[1]).toBeNull()
    })

    it('校正后 p 值 >= 原始 p 值', () => {
      const pValues = [0.01, 0.02, 0.03, 0.04, 0.05]
      const result = fdrCorrection(pValues, 0.05)
      result.forEach((r, i) => {
        if (r) expect(r.adjustedP).toBeGreaterThanOrEqual(pValues[i])
      })
    })
  })

  describe('adjustedAlpha', () => {
    it('Bonferroni 方法返回校正后 α', () => {
      expect(adjustedAlpha(0.05, 5, CorrectionMethod.BONFERRONI)).toBe(0.01)
    })

    it('FDR 方法返回原始 α', () => {
      expect(adjustedAlpha(0.05, 5, CorrectionMethod.FDR)).toBe(0.05)
    })

    it('不校正返回原始 α', () => {
      expect(adjustedAlpha(0.05, 5, CorrectionMethod.NONE)).toBe(0.05)
    })

    it('单次检验不校正', () => {
      expect(adjustedAlpha(0.05, 1, CorrectionMethod.BONFERRONI)).toBe(0.05)
    })
  })

  describe('校正后的样本量计算', () => {
    it('多重检验需要更多样本', () => {
      const p1 = 0.05, p2 = 0.06, alpha = 0.05, power = 0.8
      const n1 = sampleSizeProportionAdjusted(p1, p2, alpha, power, 1, 'bonferroni')
      const n5 = sampleSizeProportionAdjusted(p1, p2, alpha, power, 5, 'bonferroni')
      expect(n5).toBeGreaterThan(n1)
    })

    it('均值类指标同样适用', () => {
      const delta = 2, sigma = 10, alpha = 0.05, power = 0.8
      const n1 = sampleSizeMeanAdjusted(delta, sigma, alpha, power, 1, 'bonferroni')
      const n20 = sampleSizeMeanAdjusted(delta, sigma, alpha, power, 20, 'bonferroni')
      expect(n20).toBeGreaterThan(n1)
      expect(n20).toBeGreaterThan(n1 * 1.5)
    })
  })
})

describe('告警管理器', () => {
  let manager

  beforeEach(() => {
    manager = new AlertManager({
      dedupWindow: 5000,
      throttleLimit: 3,
      throttleWindow: 60000,
      maxHistory: 50
    })
  })

  describe('基本功能', () => {
    it('创建告警并设置正确的默认值', async () => {
      const alert = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_001',
        metricId: 'ctr',
        groupId: 'g_algo_a'
      })
      expect(alert.id).toBeTruthy()
      expect(alert.type).toBe(AlertType.NEGATIVE_SIGNIFICANT)
      expect(alert.severity).toBe('critical')
      expect(alert.status).toBe(AlertStatus.DELIVERED)
    })

    it('没有 webhook 时也标记为 delivered', async () => {
      const alert = await manager.trigger(AlertType.DAILY_SUMMARY, {})
      expect(alert.status).toBe(AlertStatus.DELIVERED)
    })
  })

  describe('去重机制', () => {
    it('相同 dedup key 在窗口内会被去重', async () => {
      const payload = { experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a' }
      const alert1 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, payload)
      const alert2 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, payload)

      expect(alert1.status).toBe(AlertStatus.DELIVERED)
      expect(alert2.status).toBe(AlertStatus.DEDUPED)
      expect(alert2.dedupInfo.count).toBe(2)
    })

    it('不同实验不被去重', async () => {
      const alert1 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a'
      })
      const alert2 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_002', metricId: 'ctr', groupId: 'g_a'
      })

      expect(alert1.status).toBe(AlertStatus.DELIVERED)
      expect(alert2.status).toBe(AlertStatus.DELIVERED)
    })

    it('活跃去重键数量正确', async () => {
      for (let i = 0; i < 5; i++) {
        await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
          experimentId: `exp_00${i}`, metricId: 'ctr', groupId: 'g_a'
        })
      }
      const stats = manager.getStats()
      expect(stats.activeDedupKeys).toBe(5)
    })
  })

  describe('抑制机制', () => {
    it('按实验 ID 抑制告警', async () => {
      manager.addSuppressRule({
        name: 'test-rule',
        experimentIds: ['exp_suppressed'],
        reason: '维护中'
      })

      const alert1 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_suppressed', metricId: 'ctr', groupId: 'g_a'
      })
      const alert2 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_normal', metricId: 'ctr', groupId: 'g_a'
      })

      expect(alert1.status).toBe(AlertStatus.SUPPRESSED)
      expect(alert2.status).toBe(AlertStatus.DELIVERED)
    })

    it('按告警类型抑制', async () => {
      manager.addSuppressRule({
        name: 'mute-info',
        types: [AlertType.DAILY_SUMMARY]
      })

      const alert = await manager.trigger(AlertType.DAILY_SUMMARY, {})
      expect(alert.status).toBe(AlertStatus.SUPPRESSED)
    })

    it('按严重程度抑制', async () => {
      manager.addSuppressRule({
        name: 'mute-info-severity',
        severities: ['info']
      })

      const alert = await manager.trigger(AlertType.POSITIVE_SIGNIFICANT, {
        experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a'
      })
      expect(alert.status).toBe(AlertStatus.SUPPRESSED)
    })
  })

  describe('节流机制', () => {
    it('超过限制会被节流', async () => {
      const mgr = new AlertManager({
        dedupWindow: 0,
        throttleLimit: 2,
        throttleWindow: 60000
      })

      const results = []
      for (let i = 0; i < 5; i++) {
        const alert = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
          experimentId: `exp_00${i}`,
          metricId: 'ctr',
          groupId: 'g_a'
        })
        results.push(alert)
      }

      const delivered = results.filter(r => r.status === AlertStatus.DELIVERED)
      const throttled = results.filter(r => r.status === AlertStatus.THROTTLED)
      expect(delivered.length).toBe(2)
      expect(throttled.length).toBe(3)
    })

    it('不同严重程度独立计数', async () => {
      const mgr = new AlertManager({
        dedupWindow: 0,
        throttleLimit: 1,
        throttleWindow: 60000
      })

      const a1 = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a'
      })
      const a2 = await mgr.trigger(AlertType.DAILY_SUMMARY, {})

      expect(a1.status).toBe(AlertStatus.DELIVERED)
      expect(a2.status).toBe(AlertStatus.DELIVERED)
    })
  })

  describe('历史记录与统计', () => {
    it('记录所有告警状态', async () => {
      await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a'
      })
      await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a'
      })

      const history = manager.getHistory()
      expect(history.length).toBe(2)
    })

    it('按状态过滤历史', async () => {
      await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a'
      })
      await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
        experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a'
      })

      const deduped = manager.getHistory({ status: AlertStatus.DEDUPED })
      const delivered = manager.getHistory({ status: AlertStatus.DELIVERED })
      expect(deduped.length).toBe(1)
      expect(delivered.length).toBe(1)
    })

    it('getStats 返回正确统计', async () => {
      for (let i = 0; i < 3; i++) {
        await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
          experimentId: `exp_00${i}`, metricId: 'ctr', groupId: 'g_a'
        })
      }
      const stats = manager.getStats()
      expect(stats.total).toBe(3)
      expect(stats.byStatus[AlertStatus.DELIVERED]).toBe(3)
      expect(stats.bySeverity.critical).toBe(3)
    })

    it('maxHistory 限制历史记录数', async () => {
      const mgr = new AlertManager({ maxHistory: 3 })
      for (let i = 0; i < 10; i++) {
        await mgr.trigger(AlertType.DAILY_SUMMARY, { date: `2024-01-${i + 1}` })
      }
      const history = mgr.getHistory()
      expect(history.length).toBe(3)
    })
  })

  describe('Webhook 管理', () => {
    it('添加和移除 webhook', () => {
      const remove = manager.addWebhook('https://example.com/webhook')
      expect(manager._webhookUrls.size).toBe(1)
      remove()
      expect(manager._webhookUrls.size).toBe(0)
    })

    it('removeWebhook 返回 boolean', () => {
      manager.addWebhook('https://example.com/hook1')
      expect(manager.removeWebhook('https://example.com/hook1')).toBe(true)
      expect(manager.removeWebhook('https://not-exist.com')).toBe(false)
    })
  })

  describe('监听器', () => {
    it('告警触发时调用监听器', async () => {
      let receivedAlert = null
      const unsub = manager.onAlert(alert => { receivedAlert = alert })

      await manager.trigger(AlertType.DAILY_SUMMARY, {})
      expect(receivedAlert).toBeTruthy()
      expect(receivedAlert.type).toBe(AlertType.DAILY_SUMMARY)

      unsub()
      await manager.trigger(AlertType.DAILY_SUMMARY, { date: '2' })
    })
  })

  describe('clearHistory', () => {
    it('清空所有历史和状态', async () => {
      await manager.trigger(AlertType.DAILY_SUMMARY, {})
      manager.clearHistory()
      expect(manager.getHistory().length).toBe(0)
      expect(manager._activeAlerts.size).toBe(0)
      expect(manager._throttleCounts.size).toBe(0)
    })
  })
})

describe('网络质量检测', () => {
  describe('NetworkQualityMonitor', () => {
    it('初始状态为 unknown', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      expect(monitor.quality).toBe(NetworkQualityLevel.UNKNOWN)
    })

    it('记录成功请求后更新质量', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      monitor.recordRequest(true, 50)
      expect(monitor.rtt).toBe(50)
      expect(monitor.failureRate).toBe(0)
    })

    it('多次请求计算平均 RTT', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      monitor.recordRequest(true, 100)
      monitor.recordRequest(true, 200)
      monitor.recordRequest(true, 300)
      expect(monitor.rtt).toBe(200)
    })

    it('失败率计算正确', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      for (let i = 0; i < 9; i++) monitor.recordRequest(true)
      for (let i = 0; i < 1; i++) monitor.recordRequest(false)
      expect(monitor.failureRate).toBeCloseTo(0.1, 5)
    })

    it('快速网络评为 excellent', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      for (let i = 0; i < 5; i++) {
        monitor.recordRequest(true, 50 + Math.random() * 30)
      }
      expect(monitor.quality).toBe(NetworkQualityLevel.EXCELLENT)
    })

    it('慢速网络评为 poor', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false, maxHistory: 10 })
      for (let i = 0; i < 10; i++) {
        monitor.recordRequest(true, 1000 + Math.random() * 500)
      }
      expect(monitor.quality).toBe(NetworkQualityLevel.POOR)
    })

    it('高失败率评为 poor', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      for (let i = 0; i < 5; i++) {
        monitor.recordRequest(false)
      }
      expect(monitor.quality).toBe(NetworkQualityLevel.POOR)
    })

    it('质量变化触发监听器', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      let lastChange = null
      monitor.onChange(change => { lastChange = change })

      for (let i = 0; i < 5; i++) {
        monitor.recordRequest(true, 1000)
      }
      expect(lastChange).not.toBeNull()
      expect(lastChange.new).toBe(NetworkQualityLevel.POOR)
    })

    it('maxHistory 限制历史记录', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false, maxHistory: 3 })
      for (let i = 0; i < 10; i++) {
        monitor.recordRequest(true, i * 100)
      }
      expect(monitor._rttHistory.length).toBe(3)
    })

    it('getRetryConfig 返回配置对象', () => {
      const monitor = new NetworkQualityMonitor({ autoCheck: false })
      const config = monitor.getRetryConfig()
      expect(config).toHaveProperty('maxRetries')
      expect(config).toHaveProperty('baseDelay')
      expect(config).toHaveProperty('timeout')
    })
  })

  describe('自适应工具函数', () => {
    it('adaptiveMaxRetries 根据质量返回不同值', () => {
      const excellent = adaptiveMaxRetries(NetworkQualityLevel.EXCELLENT)
      const poor = adaptiveMaxRetries(NetworkQualityLevel.POOR)
      expect(excellent).toBeGreaterThanOrEqual(poor)
    })

    it('adaptiveTimeout 根据质量返回不同值', () => {
      const excellent = adaptiveTimeout(NetworkQualityLevel.EXCELLENT)
      const poor = adaptiveTimeout(NetworkQualityLevel.POOR)
      expect(poor).toBeGreaterThanOrEqual(excellent)
    })

    it('adaptiveBackoffDelay 返回正整数延迟', () => {
      const delay = adaptiveBackoffDelay(100, 2, NetworkQualityLevel.GOOD)
      expect(delay).toBeGreaterThan(0)
      expect(Number.isInteger(delay)).toBe(true)
    })

    it('adaptiveBackoffDelay 随重试次数增加', () => {
      const d0 = adaptiveBackoffDelay(100, 0, NetworkQualityLevel.NORMAL)
      const d1 = adaptiveBackoffDelay(100, 1, NetworkQualityLevel.NORMAL)
      const d2 = adaptiveBackoffDelay(100, 2, NetworkQualityLevel.NORMAL)
      expect(d2).toBeGreaterThan(d1)
      expect(d1).toBeGreaterThan(d0)
    })

    it('未知质量使用默认配置', () => {
      const retries = adaptiveMaxRetries('unknown_quality')
      expect(retries).toBeGreaterThan(0)
    })
  })
})

describe('时区漂移处理', () => {
  it('不同时区日期计算一致性', () => {
    const originalDate = Date

    const mockDate = (isoString) => {
      const d = new originalDate(isoString)
      return d
    }

    const date1 = mockDate('2024-06-15T12:00:00Z')
    const date2 = mockDate('2024-06-15T23:59:59Z')

    const utcDay1 = date1.getUTCDate()
    const utcDay2 = date2.getUTCDate()
    expect(utcDay1).toBe(utcDay2)
  })

  it('时间戳计算与时区无关', () => {
    const ts1 = new Date('2024-06-15T00:00:00Z').getTime()
    const ts2 = new Date('2024-06-15T23:59:59Z').getTime()
    const diff = ts2 - ts1
    expect(diff).toBeLessThan(24 * 60 * 60 * 1000)
    expect(diff).toBeGreaterThan(23 * 60 * 60 * 1000)
  })

  it('统计计算不依赖本地时区', () => {
    const data = [10, 20, 30, 40, 50]
    const avg = mean(data)

    const originalGetTimezoneOffset = Date.prototype.getTimezoneOffset
    Date.prototype.getTimezoneOffset = () => 480

    const avg2 = mean(data)
    expect(avg).toBe(avg2)

    Date.prototype.getTimezoneOffset = originalGetTimezoneOffset
  })
})

describe('并发竞争测试', () => {
  it('多个告警同时触发不会导致数据不一致', async () => {
    const manager = new AlertManager({
      dedupWindow: 0,
      throttleLimit: 100,
      maxHistory: 200
    })

    const promises = []
    for (let i = 0; i < 50; i++) {
      promises.push(manager.trigger(AlertType.DAILY_SUMMARY, { index: i }))
    }

    const results = await Promise.all(promises)
    const delivered = results.filter(r => r.status === AlertStatus.DELIVERED)
    expect(delivered.length).toBe(50)
    expect(manager.getHistory().length).toBe(50)
  })

  it('并发去重仍然正确计数', async () => {
    const manager = new AlertManager({
      dedupWindow: 60000,
      throttleLimit: 100,
      enableEscalation: false
    })

    const payload = { experimentId: 'exp_001', metricId: 'ctr', groupId: 'g_a' }
    const promises = []
    for (let i = 0; i < 10; i++) {
      promises.push(manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, payload))
    }

    const results = await Promise.all(promises)
    const delivered = results.filter(r => r.status === AlertStatus.DELIVERED)
    const deduped = results.filter(r => r.status === AlertStatus.DEDUPED)
    expect(delivered.length).toBe(1)
    expect(deduped.length).toBe(9)
  })

  it('网络质量并发记录不会丢失数据', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false, maxHistory: 100 })
    const timestamps = Array.from({ length: 50 }, (_, i) => 50 + i * 10)

    timestamps.forEach(rtt => {
      monitor.recordRequest(true, rtt)
    })

    expect(monitor._rttHistory.length).toBe(50)
    expect(monitor._totalRequests).toBe(50)
  })
})
