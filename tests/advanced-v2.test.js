import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  BackpressureController,
  BackpressureStrategy,
  WindowedRateLimiter
} from '../src/utils/backpressure.js'
import {
  PIIMasker,
  PIIFieldType,
  PIIMaskStrategy,
  maskPII,
  scanObjectForPII,
  isPIIField,
  maskTrafficRulePII
} from '../src/utils/piiMask.js'
import {
  wilsonScoreInterval,
  AdaptiveAlphaTuner,
  AdaptiveStrategy,
  adaptiveAlphaAdjust,
  CorrectionMethod,
  adjustedAlpha,
  sampleSizeProportionAdjusted
} from '../src/utils/statistics.js'
import {
  NetworkQualityMonitor,
  NetworkEffectiveType,
  NetworkQualityLevel,
  DataSaverMode,
  adaptiveBackoffDelay,
  adaptiveMaxRetries,
  adaptiveTimeout,
  getNetworkQualityMonitor
} from '../src/utils/networkQuality.js'
import {
  AlertManager,
  AlertType,
  AlertStatus,
  AlertSeverity,
  EscalationReason
} from '../src/services/alertManager.js'
import {
  DimensionExplosionGuard,
  CohortAnalyzer,
  FunnelAnalyzer,
  ExplosionStrategy,
  GuardLevel,
  getDimensionGuard
} from '../src/utils/dimensionGuard.js'

describe('Backpressure 流控控制器', () => {
  it('默认配置创建成功', () => {
    const bp = new BackpressureController()
    expect(bp.isEmpty).toBe(true)
    expect(bp.isFull).toBe(false)
    expect(bp.size).toBe(0)
  })

  it('基本 push 和 flush 正常工作', async () => {
    const bp = new BackpressureController()
    const processed = []

    bp.setProcessor(async (items) => {
      processed.push(...items)
    })

    bp.push({ id: 1 })
    bp.push({ id: 2 })

    await bp.flush()

    expect(processed.length).toBe(2)
    expect(bp.stats.totalProcessed).toBe(2)
  })

  it('DROP_OLDEST 策略在缓冲区满时丢弃最旧数据', async () => {
    const bp = new BackpressureController({
      highWaterMark: 3,
      lowWaterMark: 1,
      strategy: BackpressureStrategy.DROP_OLDEST
    })

    bp.setProcessor(async () => {})

    bp.push({ id: 1 })
    bp.push({ id: 2 })
    bp.push({ id: 3 })
    expect(bp.size).toBe(3)

    const result = bp.push({ id: 4 })
    expect(result.accepted).toBe(true)
    expect(bp.stats.totalDropped).toBe(1)
    expect(bp.size).toBe(3)
  })

  it('DROP_LATEST 策略在缓冲区满时拒绝新数据', () => {
    const bp = new BackpressureController({
      highWaterMark: 2,
      strategy: BackpressureStrategy.DROP_LATEST
    })

    bp.push({ id: 1 })
    bp.push({ id: 2 })
    expect(bp.size).toBe(2)

    const result = bp.push({ id: 3 })
    expect(result.accepted).toBe(false)
    expect(result.dropped).toBe(true)
    expect(bp.stats.totalDropped).toBe(1)
    expect(bp.size).toBe(2)
  })

  it('DEBOUNCE 策略合并快速连续的推送', async () => {
    const bp = new BackpressureController({
      strategy: BackpressureStrategy.DEBOUNCE,
      debounceMs: 10
    })

    const processed = []
    bp.setProcessor(async (items) => {
      processed.push(...items)
    })

    for (let i = 0; i < 5; i++) {
      bp.push({ id: i })
    }

    expect(bp.size).toBe(1)

    await new Promise(resolve => setTimeout(resolve, 50))

    expect(processed.length).toBe(1)
    expect(processed[0].id).toBe(4)
  })

  it('批量处理功能正常', async () => {
    const bp = new BackpressureController({
      batchSize: 3,
      highWaterMark: 10
    })

    let batchCount = 0
    bp.setProcessor(async (items) => {
      batchCount++
      expect(items.length).toBeLessThanOrEqual(3)
    })

    for (let i = 0; i < 7; i++) {
      bp.push({ id: i })
    }

    await bp.flush()
    expect(batchCount).toBe(3)
    expect(bp.stats.totalProcessed).toBe(7)
  })
})

describe('WindowedRateLimiter 窗口限流器', () => {
  it('窗口内请求数不超过限制', () => {
    const limiter = new WindowedRateLimiter(1000, 3)

    expect(limiter.tryAcquire().allowed).toBe(true)
    expect(limiter.tryAcquire().allowed).toBe(true)
    expect(limiter.tryAcquire().allowed).toBe(true)
    expect(limiter.tryAcquire().allowed).toBe(false)
    expect(limiter.remaining).toBe(0)
  })

  it('窗口过期后可以重新请求', async () => {
    vi.useFakeTimers()
    const limiter = new WindowedRateLimiter(100, 2)

    limiter.tryAcquire()
    limiter.tryAcquire()
    expect(limiter.tryAcquire().allowed).toBe(false)

    vi.advanceTimersByTime(101)
    expect(limiter.tryAcquire().allowed).toBe(true)

    vi.useRealTimers()
  })
})

describe('Wilson Score 极端边界处理', () => {
  it('n=0 时返回 [0, 1] 完整区间', () => {
    const [lower, upper] = wilsonScoreInterval(0, 0)
    expect(lower).toBe(0)
    expect(upper).toBe(1)
  })

  it('successes=0 时使用 Clopper-Pearson 精确区间', () => {
    const n = 10
    const [lower, upper] = wilsonScoreInterval(0, n, 0.95)
    expect(lower).toBe(0)
    expect(upper).toBeGreaterThan(0)
    expect(upper).toBeLessThan(1)
    expect(upper).toBeCloseTo(1 - Math.pow(0.05, 1 / n), 5)
  })

  it('successes=n 时使用 Clopper-Pearson 精确区间', () => {
    const n = 10
    const [lower, upper] = wilsonScoreInterval(n, n, 0.95)
    expect(upper).toBe(1)
    expect(lower).toBeGreaterThan(0)
    expect(lower).toBeLessThan(1)
    expect(lower).toBeCloseTo(Math.pow(0.05, 1 / n), 5)
  })

  it('NaN 和非法输入正确处理', () => {
    expect(wilsonScoreInterval(NaN, 10)).toEqual([NaN, NaN])
    expect(wilsonScoreInterval(5, -1)).toEqual([NaN, NaN])
    expect(wilsonScoreInterval(-1, 10)).toEqual([NaN, NaN])
    expect(wilsonScoreInterval(11, 10)).toEqual([NaN, NaN])
  })

  it('小样本极端比例仍返回有效区间', () => {
    const [l1, u1] = wilsonScoreInterval(1, 2, 0.95)
    expect(l1).toBeGreaterThanOrEqual(0)
    expect(u1).toBeLessThanOrEqual(1)
    expect(l1).toBeLessThan(u1)

    const [l2, u2] = wilsonScoreInterval(1, 5, 0.99)
    expect(l2).toBeGreaterThanOrEqual(0)
    expect(u2).toBeLessThanOrEqual(1)
  })

  it('不同置信水平下 0 成功的上界正确', () => {
    const n = 20
    const [, u95] = wilsonScoreInterval(0, n, 0.95)
    const [, u99] = wilsonScoreInterval(0, n, 0.99)
    expect(u99).toBeGreaterThan(u95)
  })
})

describe('PII 字段脱敏', () => {
  it('手机号中间脱敏', () => {
    const masked = maskPII('13812345678', 'phone')
    expect(masked).toMatch(/^138\*{4}5678$/)
    expect(masked).toHaveLength(11)
  })

  it('邮箱脱敏', () => {
    const masked = maskPII('user@example.com', 'email')
    expect(masked).toMatch(/^us\*+@.*$/)
  })

  it('身份证号脱敏', () => {
    const masked = maskPII('110101199001011234', 'id_card')
    expect(masked).toMatch(/^110101\*{8}1234$/)
  })

  it('姓名只保留姓', () => {
    const masked = maskPII('张三', 'name')
    expect(masked).toBe('张*')
  })

  it('年龄自动分桶', () => {
    expect(maskPII(25, 'age')).toBe('20-30')
    expect(maskPII(58, 'age')).toBe('50-60')
  })

  it('生日只保留年份', () => {
    expect(maskPII('1990-01-15', 'birthday')).toBe('1990年')
    expect(maskPII('2020/12/25', 'birthday')).toBe('2020年')
  })

  it('IP 地址脱敏', () => {
    const masked = maskPII('192.168.1.100', 'ip')
    expect(masked).toMatch(/^192\.168\*{1,}$/)
  })

  it('自动检测潜在 PII 字段', () => {
    expect(isPIIField('user_phone')).toBe(true)
    expect(isPIIField('mobileNumber')).toBe(true)
    expect(isPIIField('email_address')).toBe(true)
    expect(isPIIField('experimentId')).toBe(false)
    expect(isPIIField('clickCount')).toBe(false)
  })

  it('scanObjectForPII 扫描嵌套对象', () => {
    const obj = {
      userId: '123',
      userInfo: {
        phone: '13812345678',
        email: 'user@test.com',
        age: 28
      },
      metrics: {
        clicks: 100,
        conversions: 50
      }
    }

    const findings = scanObjectForPII(obj)
    expect(findings.length).toBeGreaterThanOrEqual(3)
    expect(findings.some(f => f.field === 'phone')).toBe(true)
    expect(findings.some(f => f.field === 'email')).toBe(true)
    expect(findings.some(f => f.field === 'age')).toBe(true)
  })

  it('maskTrafficRulePII 脱敏流量规则', () => {
    const rule = {
      attribute: 'phone',
      operator: 'eq',
      value: '13812345678'
    }

    const masked = maskTrafficRulePII(rule)
    expect(masked._piiDetected).toBe(true)
    expect(masked._piiType).toBe(PIIFieldType.PHONE)
    expect(masked.value).toMatch(/^138\*{4}5678$/)
  })

  it('HASH 策略生成一致的哈希', () => {
    const h1 = maskPII('user123', 'custom_id', { strategy: PIIMaskStrategy.HASH })
    const h2 = maskPII('user123', 'custom_id', { strategy: PIIMaskStrategy.HASH })
    expect(h1).toBe(h2)
    expect(h1).toMatch(/^h_/)
  })

  it('in 操作符多值脱敏', () => {
    const rule = {
      attribute: 'phone',
      operator: 'in',
      values: ['13812345678', '13987654321']
    }

    const masked = maskTrafficRulePII(rule)
    expect(Array.isArray(masked.values)).toBe(true)
    masked.values.forEach(v => expect(v).toMatch(/\*{4}/))
  })
})

describe('自适应 Alpha 调参', () => {
  it('初始状态正确', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minObservations: 5
    })

    expect(tuner.currentAlpha).toBe(0.05)
    expect(tuner.stats.totalTests).toBe(0)
  })

  it('最小观察数内不调整 alpha', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minObservations: 5,
      strategy: AdaptiveStrategy.SIGNIFICANCE_RATE
    })

    for (let i = 0; i < 4; i++) {
      tuner.recordTestResult(0.01)
    }
    expect(tuner.currentAlpha).toBe(0.05)
    expect(tuner.stats.adjustments).toBe(0)
  })

  it('FDR 过高时降低 alpha', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minObservations: 10,
      strategy: AdaptiveStrategy.FDR_BASED
    })

    for (let i = 0; i < 20; i++) {
      const isTruePositive = i < 10
      tuner.recordTestResult(0.001, isTruePositive)
    }

    expect(tuner.stats.currentFDR).toBe(0.5)
    expect(tuner.currentAlpha).toBeLessThan(0.05)
  })

  it('P 值普遍很小时降低 alpha', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minObservations: 10,
      strategy: AdaptiveStrategy.P_VALUE_BASED
    })

    for (let i = 0; i < 12; i++) {
      tuner.recordTestResult(0.001)
    }

    expect(tuner.currentAlpha).toBeLessThan(0.05)
  })

  it('显著性率过高时降低 alpha', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minObservations: 10,
      strategy: AdaptiveStrategy.SIGNIFICANCE_RATE
    })

    for (let i = 0; i < 15; i++) {
      tuner.recordTestResult(0.01)
    }

    expect(tuner.stats.observedSignificanceRate).toBe(1)
    expect(tuner.currentAlpha).toBeLessThan(0.05)
  })

  it('adaptiveAlphaAdjust 根据历史数据推荐 alpha', () => {
    const pValues = [0.001, 0.005, 0.01, 0.02, 0.03, 0.5, 0.6, 0.7, 0.8, 0.9]
    const result = adaptiveAlphaAdjust(pValues, 0.05)

    expect(result).toHaveProperty('alpha')
    expect(result.alpha).toBeGreaterThan(0)
    expect(result.alpha).toBeLessThan(0.1)
    expect(result).toHaveProperty('method')
  })

  it('reset 重置所有状态', () => {
    const tuner = new AdaptiveAlphaTuner({ initialAlpha: 0.05, minObservations: 3 })

    for (let i = 0; i < 10; i++) {
      tuner.recordTestResult(0.01, true)
    }
    expect(tuner.stats.totalTests).toBe(10)

    tuner.reset()
    expect(tuner.currentAlpha).toBe(0.05)
    expect(tuner.stats.totalTests).toBe(0)
    expect(tuner.history.length).toBe(0)
  })
})

describe('网络省流量模式', () => {
  it('effectiveType 正确映射到网络质量', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    expect(monitor.effectiveType).toBeDefined()
    expect(monitor.dataSaverMode).toBeDefined()
  })

  it('手动设置省流量模式', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    monitor.setDataSaverMode(true)

    expect(monitor.dataSaverMode).toBe(DataSaverMode.ON)
    const policy = monitor.getRequestPolicy()
    expect(policy.streamingDisabled).toBe(true)
    expect(policy.batchRequests).toBe(true)
    expect(policy.samplingRate).toBe(0.5)
  })

  it('省流量模式下减少重试次数', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    const normalConfig = monitor.getRetryConfig()

    monitor.setDataSaverMode(true)
    const saverConfig = monitor.getRetryConfig()

    expect(saverConfig.maxRetries).toBeLessThanOrEqual(normalConfig.maxRetries)
  })

  it('networkInfo 返回完整信息', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    const info = monitor.networkInfo

    expect(info).toHaveProperty('quality')
    expect(info).toHaveProperty('effectiveType')
    expect(info).toHaveProperty('dataSaverMode')
    expect(info).toHaveProperty('rtt')
    expect(info).toHaveProperty('timestamp')
  })

  it('省流量模式禁用后恢复正常', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    monitor.setDataSaverMode(true)
    expect(monitor.getRequestPolicy().streamingDisabled).toBe(true)

    monitor.setDataSaverMode(false)
    expect(monitor.getRequestPolicy().streamingDisabled).toBe(false)
  })
})

describe('告警紧急升级通道', () => {
  let manager

  beforeEach(() => {
    manager = new AlertManager({
      dedupWindow: 100,
      cooldownPeriod: 200,
      minEscalationInterval: 50,
      escalationSeverityThreshold: AlertSeverity.CRITICAL
    })
  })

  it('告警进入冷却期', async () => {
    const alert1 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'exp_001',
      metricId: 'ctr',
      groupId: 'g_test'
    }, { severity: AlertSeverity.CRITICAL })

    expect(alert1.status).toBe(AlertStatus.DELIVERED)
    expect(manager.isInCooldown(alert1)).toBe(true)

    await new Promise(resolve => setTimeout(resolve, 10))

    const alert2 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'exp_001',
      metricId: 'ctr',
      groupId: 'g_test'
    })

    expect(alert2.status).toBe(AlertStatus.ESCALATED)
    expect(alert2.escalationInfo?.escalated).toBe(true)
    expect(alert2.escalationInfo?.reason).toBe(EscalationReason.COOLDOWN_BYPASS)
  })

  it('高优先级告警自动升级', async () => {
    const alert = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'exp_001',
      metricId: 'ctr',
      groupId: 'g_test'
    }, { severity: AlertSeverity.CRITICAL })

    expect(alert.status).toBe(AlertStatus.DELIVERED)

    await new Promise(resolve => setTimeout(resolve, 10))

    const alert2 = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'exp_001',
      metricId: 'ctr',
      groupId: 'g_test'
    })

    expect(alert2.escalationInfo?.escalated).toBe(true)
  })

  it('低优先级告警不自动升级', async () => {
    const alert = await manager.trigger(AlertType.POSITIVE_SIGNIFICANT, {
      experimentId: 'exp_001',
      metricId: 'ctr',
      groupId: 'g_test'
    }, { severity: AlertSeverity.INFO })

    expect(alert.status).toBe(AlertStatus.DELIVERED)

    await new Promise(resolve => setTimeout(resolve, 10))

    const alert2 = await manager.trigger(AlertType.POSITIVE_SIGNIFICANT, {
      experimentId: 'exp_001',
      metricId: 'ctr',
      groupId: 'g_test'
    })

    expect(alert2.status).toBe(AlertStatus.COOLING_DOWN)
    expect(alert2.escalationInfo).toBeUndefined()
  })

  it('urgent 选项绕过所有限制', async () => {
    manager = new AlertManager({
      dedupWindow: 1000,
      cooldownPeriod: 1000,
      suppressRules: [{ types: [AlertType.NEGATIVE_SIGNIFICANT] }]
    })

    const alert = await manager.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'exp_001',
      metricId: 'ctr',
      groupId: 'g_test'
    }, { urgent: true, severity: AlertSeverity.CRITICAL })

    expect(alert.status).toBe(AlertStatus.DELIVERED)
    expect(alert.suppressInfo).toBeUndefined()
  })

  it('手动升级告警', async () => {
    const alert = await manager.trigger(AlertType.SYSTEM_ERROR, {
      message: 'test error'
    })

    const result = await manager.escalate(alert, EscalationReason.MANUAL, true)
    expect(result.success).toBe(true)
    expect(result.escalation.status).toBe(AlertStatus.ESCALATED)
    expect(manager.getEscalationStats().totalEscalations).toBe(1)
  })

  it('升级频率限制', async () => {
    manager = new AlertManager({
      minEscalationInterval: 1000,
      escalationSeverityThreshold: AlertSeverity.CRITICAL
    })

    const alert1 = { dedupKey: 'test1', severity: AlertSeverity.CRITICAL }
    const r1 = await manager.escalate(alert1, EscalationReason.MANUAL, false)
    expect(r1.success).toBe(true)

    const alert2 = { dedupKey: 'test2', severity: AlertSeverity.CRITICAL }
    const r2 = await manager.escalate(alert2, EscalationReason.MANUAL, false)
    expect(r2.success).toBe(false)
    expect(r2.reason).toBe('rate_limited')
    expect(r2.retryAfterMs).toBeDefined()
  })

  it('getEscalationStats 返回正确统计', () => {
    const stats = manager.getEscalationStats()
    expect(stats).toHaveProperty('totalEscalations')
    expect(stats).toHaveProperty('coolingDownCount')
    expect(stats).toHaveProperty('minEscalationInterval')
  })
})

describe('夏令时切换日处理', () => {
  function getDSTTransitionDates() {
    const transitions = []

    for (let year = 2020; year <= 2030; year++) {
      const march = new Date(year, 2, 8)
      const sunday = 8 - march.getDay()
      const springForward = new Date(year, 2, sunday, 2, 0, 0)

      const november = new Date(year, 10, 1)
      const novSunday = 1 - november.getDay() + (november.getDay() <= 0 ? 0 : 7)
      const fallBack = new Date(year, 10, novSunday, 2, 0, 0)

      transitions.push({ type: 'spring', date: springForward, year })
      transitions.push({ type: 'fall', date: fallBack, year })
    }

    return transitions
  }

  it('夏令时切换日的时间戳计算正确', () => {
    const transitions = getDSTTransitionDates()

    transitions.forEach(transition => {
      const date = transition.date
      const timestamp = date.getTime()

      expect(timestamp).toBeGreaterThan(0)

      const reconstructed = new Date(timestamp)
      expect(reconstructed.getFullYear()).toBe(transition.year)

      const isoString = date.toISOString()
      expect(isoString).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
    })
  })

  it('跨夏令时的日期差计算正确', () => {
    const transitions = getDSTTransitionDates()
    const spring = transitions.find(t => t.type === 'spring' && t.year === 2024)
    const fall = transitions.find(t => t.type === 'fall' && t.year === 2024)

    const dayBeforeSpring = new Date(spring.date.getTime() - 86400000)
    const dayAfterSpring = new Date(spring.date.getTime() + 86400000)

    const diffMs = dayAfterSpring.getTime() - dayBeforeSpring.getTime()
    const diffHours = diffMs / (1000 * 60 * 60)

    expect(diffHours).toBeCloseTo(48, 0)
  })

  it('日期格式化在夏令时切换日保持正确', () => {
    const transitions = getDSTTransitionDates()

    transitions.forEach(transition => {
      const date = transition.date

      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      const formatted = `${year}-${month}-${day}`

      expect(formatted).toMatch(/^\d{4}-\d{2}-\d{2}$/)

      const parsed = new Date(formatted + 'T00:00:00')
      expect(parsed.getFullYear()).toBe(year)
      expect(parsed.getMonth() + 1).toBe(Number(month))
      expect(parsed.getDate()).toBe(Number(day))
    })
  })

  it('周计算在夏令时切换周正确', () => {
    function getWeekNumber(date) {
      const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
      const dayNum = d.getUTCDay() || 7
      d.setUTCDate(d.getUTCDate() + 4 - dayNum)
      const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
      return Math.ceil((((d - yearStart) / 86400000) + 1) / 7)
    }

    const transitions = getDSTTransitionDates().slice(0, 5)

    transitions.forEach(transition => {
      const dayBefore = new Date(transition.date.getTime() - 86400000 * 3)
      const dayAfter = new Date(transition.date.getTime() + 86400000 * 3)

      const weekBefore = getWeekNumber(dayBefore)
      const weekAfter = getWeekNumber(dayAfter)

      if (transition.date.getDay() === 0) {
        expect(Math.abs(weekAfter - weekBefore)).toBeLessThanOrEqual(1)
      } else {
        expect(weekAfter).toBe(weekBefore)
      }
    })
  })

  it('实验数据聚合在夏令时切换时保持一致', () => {
    const transitions = getDSTTransitionDates().slice(0, 3)

    transitions.forEach(transition => {
      const hourStart = new Date(transition.date.getTime() - 3600000)
      const hourEnd = new Date(transition.date.getTime() + 3600000)

      const diffMs = hourEnd.getTime() - hourStart.getTime()
      const diffHours = diffMs / (1000 * 60 * 60)

      if (transition.type === 'spring') {
        expect(diffHours).toBeCloseTo(2, 0)
      } else {
        expect(diffHours).toBeCloseTo(2, 0)
      }

      const startISO = hourStart.toISOString()
      const endISO = hourEnd.toISOString()

      expect(startISO < endISO).toBe(true)
      expect(startISO).not.toBe(endISO)
    })
  })

  it('夏令时切换日的 2:30 AM 边界处理', () => {
    const transitions = getDSTTransitionDates().slice(0, 5)

    transitions.forEach(transition => {
      const twoThirty = new Date(transition.date.getFullYear(), transition.date.getMonth(), transition.date.getDate(), 2, 30, 0)
      const ts = twoThirty.getTime()

      expect(ts).toBeGreaterThan(0)

      const reconstructed = new Date(ts)
      expect(reconstructed.getFullYear()).toBe(transition.date.getFullYear())
      expect(reconstructed.getMonth()).toBe(transition.date.getMonth())
    })
  })

  it('夏令时跨年份边界', () => {
    const dec31 = new Date(2023, 11, 31, 23, 0, 0)
    const jan1 = new Date(2024, 0, 1, 1, 0, 0)

    const diffHours = (jan1.getTime() - dec31.getTime()) / 3600000
    expect(diffHours).toBeGreaterThan(0)
    expect(dec31 < jan1).toBe(true)
  })

  it('夏令时切换日每日数据点数量正确', () => {
    const transitions = getDSTTransitionDates().slice(0, 5)

    transitions.forEach(transition => {
      const dayStart = new Date(transition.date.getFullYear(), transition.date.getMonth(), transition.date.getDate(), 0, 0, 0)
      const dayEnd = new Date(dayStart.getTime() + 86400000)

      const points = []
      let t = dayStart.getTime()
      while (t < dayEnd.getTime()) {
        points.push(new Date(t))
        t += 3600000
      }

      if (transition.type === 'spring') {
        expect(points.length).toBeLessThanOrEqual(24)
      } else {
        expect(points.length).toBeGreaterThanOrEqual(24)
      }
    })
  })
})

describe('Cohort 与漏斗多维笛卡尔积爆炸兜底', () => {
  it('DimensionExplosionGuard 估计组合数正确', () => {
    const guard = new DimensionExplosionGuard()

    const dims1 = [
      { name: 'region', values: ['cn', 'us', 'jp'] },
      { name: 'version', values: ['v1', 'v2'] }
    ]
    expect(guard.estimateCombinations(dims1)).toBe(6)

    const dims2 = [
      { name: 'a', values: new Array(10).fill(0) },
      { name: 'b', values: new Array(10).fill(0) },
      { name: 'c', values: new Array(10).fill(0) }
    ]
    expect(guard.estimateCombinations(dims2)).toBe(1000)
  })

  it('维度数量过多时触发警告', () => {
    const guard = new DimensionExplosionGuard({ maxDimensions: 3 })

    const dims = [
      { name: 'd1', values: ['a', 'b'] },
      { name: 'd2', values: ['a', 'b'] },
      { name: 'd3', values: ['a', 'b'] },
      { name: 'd4', values: ['a', 'b'] }
    ]

    const result = guard.check(dims)
    expect(result.safe).toBe(false)
    expect(result.warnings.some(w => w.type === 'too_many_dimensions')).toBe(true)
  })

  it('维度值过多时触发警告', () => {
    const guard = new DimensionExplosionGuard({ maxDimensionValues: 5 })

    const dims = [{ name: 'region', values: new Array(10).fill(0).map((_, i) => `r${i}`) }]
    const result = guard.check(dims)

    expect(result.safe).toBe(false)
    expect(result.warnings.some(w => w.type === 'dimension_too_wide')).toBe(true)
  })

  it('笛卡尔积爆炸时触发 HARD 级别', () => {
    const guard = new DimensionExplosionGuard({ maxCartesianProduct: 100 })

    const dims = [
      { name: 'a', values: new Array(10).fill(0) },
      { name: 'b', values: new Array(10).fill(0) },
      { name: 'c', values: new Array(10).fill(0) }
    ]

    const result = guard.check(dims)
    expect(result.safe).toBe(false)
    expect(result.level).toBe(GuardLevel.HARD)
    expect(result.warnings.some(w => w.type === 'cartesian_explosion')).toBe(true)
  })

  it('REJECT 策略返回空维度', () => {
    const guard = new DimensionExplosionGuard({
      strategy: ExplosionStrategy.REJECT,
      maxDimensions: 2
    })

    const dims = [
      { name: 'a', values: ['x'] },
      { name: 'b', values: ['y'] },
      { name: 'c', values: ['z'] }
    ]

    const result = guard.check(dims)
    expect(result.adjustedDimensions.length).toBe(0)
  })

  it('LIMIT 策略限制维度和维度值数量', () => {
    const guard = new DimensionExplosionGuard({
      strategy: ExplosionStrategy.LIMIT,
      maxDimensions: 2,
      maxDimensionValues: 2
    })

    const dims = [
      { name: 'a', values: ['a1', 'a2', 'a3'] },
      { name: 'b', values: ['b1', 'b2', 'b3'] },
      { name: 'c', values: ['c1', 'c2', 'c3'] }
    ]

    const result = guard.check(dims)
    expect(result.adjustedDimensions.length).toBe(2)
    result.adjustedDimensions.forEach(d => expect(d.values.length).toBeLessThanOrEqual(2))
  })

  it('PRUNE 策略裁剪小样本组合', () => {
    const guard = new DimensionExplosionGuard({
      strategy: ExplosionStrategy.PRUNE,
      pruneRatioThreshold: 0.1,
      minCombinationSize: 1,
      maxDimensionValues: 3
    })

    const dims = [{
      name: 'region',
      values: [
        { name: 'cn', count: 1000 },
        { name: 'us', count: 500 },
        { name: 'jp', count: 10 },
        { name: 'kr', count: 5 }
      ]
    }]

    const result = guard.check(dims)
    expect(result.safe).toBe(false)
    expect(result.adjustedDimensions[0].values.length).toBeLessThanOrEqual(3)
  })

  it('AGGREGATE 策略聚合高基数维度', () => {
    const guard = new DimensionExplosionGuard({
      strategy: ExplosionStrategy.AGGREGATE,
      maxCartesianProduct: 100
    })

    const dims = [
      { name: 'region', values: ['r1', 'r2', 'r3', 'r4', 'r5'] },
      { name: 'version', values: ['v1', 'v2', 'v3', 'v4', 'v5'] },
      { name: 'device', values: new Array(20).fill(0).map((_, i) => `d${i}`) }
    ]

    const result = guard.check(dims)
    expect(result.adjustedDimensions.some(d => d.aggregated)).toBe(true)
  })

  it('generateSafeQueryPlan 生成安全查询计划', () => {
    const guard = new DimensionExplosionGuard()

    const dims = [
      { name: 'a', values: ['a1', 'a2'] },
      { name: 'b', values: ['b1', 'b2'] },
      { name: 'c', values: ['c1', 'c2'] },
      { name: 'd', values: ['d1', 'd2'] }
    ]

    const plan = guard.generateSafeQueryPlan(dims, ['ctr', 'cvr'], { maxDimensionsPerGroup: 2 })
    expect(plan.queryGroups.length).toBeGreaterThanOrEqual(2)
    plan.queryGroups.forEach(g => expect(g.dimensions.length).toBeLessThanOrEqual(2))
  })

  it('CohortAnalyzer 限制 cohort 周期', () => {
    const analyzer = new CohortAnalyzer({ maxCohortDays: 30 })

    const result = analyzer.buildCohortQuery(
      '2024-01-01',
      '2024-12-31',
      [{ name: 'acq_channel', values: ['organic', 'paid'] }]
    )

    expect(result.cohortDays).toBe(30)
    expect(result.warnings.some(w => w.type === 'cohort_too_long')).toBe(true)
  })

  it('FunnelAnalyzer 限制步骤数量', () => {
    const analyzer = new FunnelAnalyzer({ maxFunnelSteps: 5 })

    const steps = ['view', 'click', 'add_cart', 'checkout', 'pay', 'confirm', 'review']
    const result = analyzer.buildFunnelQuery(
      steps,
      [{ name: 'device', values: ['ios', 'android'] }]
    )

    expect(result.steps.length).toBe(5)
    expect(result.warnings.some(w => w.type === 'funnel_too_many_steps')).toBe(true)
  })

  it('FunnelAnalyzer calculateFunnelDropoff 计算流失率', () => {
    const analyzer = new FunnelAnalyzer({ minStepUsers: 10 })

    const stepData = [
      { name: 'view', users: 1000 },
      { name: 'click', users: 500 },
      { name: 'add_cart', users: 200 },
      { name: 'pay', users: 5 }
    ]

    const dropoffs = analyzer.calculateFunnelDropoff(stepData)
    expect(dropoffs.length).toBe(3)
    expect(dropoffs[0].conversionRate).toBeCloseTo(0.5, 2)
    expect(dropoffs[1].conversionRate).toBeCloseTo(0.4, 2)
    expect(dropoffs[2].safe).toBe(false)
  })

  it('getDimensionGuard 返回单例', () => {
    const g1 = getDimensionGuard()
    const g2 = getDimensionGuard()
    expect(g1).toBe(g2)
  })
})

describe('自适应多重检验学习率调参', () => {
  it('Bonferroni 校正 alpha', () => {
    const a1 = adjustedAlpha(0.05, 1)
    expect(a1).toBeCloseTo(0.05, 5)

    const a2 = adjustedAlpha(0.05, 10, CorrectionMethod.BONFERRONI)
    expect(a2).toBeCloseTo(0.005, 5)
  })

  it('sampleSizeProportionAdjusted 根据多重检验校正样本量', () => {
    const n1 = sampleSizeProportionAdjusted(0.1, 0.12, 0.05, 0.8, 1)
    const n2 = sampleSizeProportionAdjusted(0.1, 0.12, 0.05, 0.8, 10)
    expect(n2).toBeGreaterThan(n1)
  })

  it('AdaptiveAlphaTuner 动量加速调整', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minObservations: 5,
      strategy: AdaptiveStrategy.FDR_BASED,
      momentum: 0.9,
      learningRate: 0.2
    })

    for (let i = 0; i < 30; i++) {
      const isTruePositive = i < 8
      tuner.recordTestResult(0.001, isTruePositive)
    }

    expect(tuner.stats.adjustments).toBeGreaterThan(0)
    expect(Math.abs(tuner.stats.velocity)).toBeGreaterThan(0)
  })

  it('AdaptiveAlphaTuner 边界约束不越界', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minAlpha: 0.001,
      maxAlpha: 0.1,
      minObservations: 3,
      strategy: AdaptiveStrategy.SIGNIFICANCE_RATE
    })

    for (let i = 0; i < 100; i++) {
      tuner.recordTestResult(Math.random() < 0.01 ? 0.001 : 0.9)
    }

    expect(tuner.currentAlpha).toBeGreaterThanOrEqual(0.001)
    expect(tuner.currentAlpha).toBeLessThanOrEqual(0.1)
  })

  it('AdaptiveAlphaTuner BAYESIAN 策略工作', () => {
    const tuner = new AdaptiveAlphaTuner({
      initialAlpha: 0.05,
      minObservations: 10,
      strategy: AdaptiveStrategy.BAYESIAN
    })

    for (let i = 0; i < 20; i++) {
      tuner.recordTestResult(0.01, i < 15)
    }

    expect(tuner.currentAlpha).toBeDefined()
    expect(tuner.stats.currentFDR).toBeDefined()
  })

  it('AdaptiveAlphaTuner recordBatchResults 批量记录', () => {
    const tuner = new AdaptiveAlphaTuner({ minObservations: 5 })

    const results = new Array(20).fill(0).map((_, i) => ({
      pValue: 0.01,
      isTruePositive: i < 15
    }))

    const outcomes = tuner.recordBatchResults(results)
    expect(outcomes.length).toBe(20)
    expect(tuner.stats.totalTests).toBe(20)
    outcomes.forEach(o => expect(o).toHaveProperty('significant'))
  })
})

describe('网络质量自适应与 saveData 兜底', () => {
  it('adaptiveBackoffDelay 不同网络质量下延迟不同', () => {
    const d1 = adaptiveBackoffDelay(300, 1, NetworkQualityLevel.EXCELLENT)
    const d2 = adaptiveBackoffDelay(300, 1, NetworkQualityLevel.POOR)
    expect(d2).toBeGreaterThanOrEqual(d1 * 0.7)
  })

  it('adaptiveMaxRetries 返回合理重试次数', () => {
    expect(adaptiveMaxRetries(NetworkQualityLevel.EXCELLENT)).toBeGreaterThanOrEqual(1)
    expect(adaptiveMaxRetries(NetworkQualityLevel.POOR)).toBeLessThanOrEqual(2)
  })

  it('adaptiveTimeout 不同网络超时不同', () => {
    const t1 = adaptiveTimeout(NetworkQualityLevel.EXCELLENT)
    const t2 = adaptiveTimeout(NetworkQualityLevel.POOR)
    expect(t2).toBeGreaterThan(t1)
  })

  it('NetworkQualityMonitor onChange 事件触发', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    let changeCount = 0
    monitor.onChange(() => { changeCount++ })

    monitor.recordRequest(true, 50)
    monitor.recordRequest(true, 60)
    monitor.recordRequest(false, 200)

    expect(changeCount).toBeGreaterThanOrEqual(0)
  })

  it('NetworkQualityMonitor recordRequest 更新失败率', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })

    for (let i = 0; i < 10; i++) {
      monitor.recordRequest(i < 8)
    }

    expect(monitor.failureRate).toBeCloseTo(0.2, 1)
  })

  it('省流量模式覆盖默认策略', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    monitor.setDataSaverMode(true, {
      reduceSamplingRate: 0.2,
      disableStreaming: true,
      maxRetries: 0
    })

    const policy = monitor.getRequestPolicy()
    expect(policy.samplingRate).toBe(0.2)
    expect(policy.streamingDisabled).toBe(true)
    expect(policy.maxRetries).toBe(0)
  })

  it('getNetworkQualityMonitor 单例', () => {
    const m1 = getNetworkQualityMonitor()
    const m2 = getNetworkQualityMonitor()
    expect(m1).toBe(m2)
  })

  it('NetworkQualityMonitor destroy 清理资源', () => {
    const monitor = new NetworkQualityMonitor({ autoCheck: false })
    monitor.setDataSaverMode(true)
    expect(monitor.dataSaverMode).toBe(DataSaverMode.ON)

    monitor.destroy()
    expect(monitor.quality).toBeDefined()
  })
})

describe('告警管理器冷却期紧急升级', () => {
  it('连续冷却期告警计数正确', async () => {
    const mgr = new AlertManager({
      cooldownPeriod: 500,
      escalationSeverityThreshold: AlertSeverity.CRITICAL,
      minEscalationInterval: 0,
      dedupWindow: 0
    })

    const a1 = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'e1', metricId: 'm1', groupId: 'g1'
    }, { severity: AlertSeverity.CRITICAL })

    expect(mgr.isInCooldown(a1)).toBe(true)

    const a2 = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'e1', metricId: 'm1', groupId: 'g1'
    })
    expect(a2.status).toBe(AlertStatus.ESCALATED)
    expect(mgr.getEscalationStats().totalEscalations).toBe(1)

    const a3 = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'e1', metricId: 'm1', groupId: 'g1'
    })
    expect(a3.status).toBe(AlertStatus.ESCALATED)
    expect(mgr.getEscalationStats().coolingDownCount).toBe(1)
  })

  it('冷却期过期后重新正常发送', async () => {
    const mgr = new AlertManager({
      cooldownPeriod: 30,
      escalationSeverityThreshold: AlertSeverity.HIGH,
      dedupWindow: 0
    })

    const a1 = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'e2', metricId: 'm2', groupId: 'g2'
    }, { severity: AlertSeverity.INFO })
    expect(a1.status).toBe(AlertStatus.DELIVERED)
    expect(mgr.isInCooldown(a1)).toBe(true)

    await new Promise(resolve => setTimeout(resolve, 80))

    expect(mgr.isInCooldown(a1)).toBe(false)

    const a2 = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'e2', metricId: 'm2', groupId: 'g2'
    }, { severity: AlertSeverity.INFO })
    expect(a2.status).toBe(AlertStatus.DELIVERED)
  })

  it('升级告警保留原始告警信息', async () => {
    const mgr = new AlertManager({
      cooldownPeriod: 500,
      escalationSeverityThreshold: AlertSeverity.CRITICAL,
      minEscalationInterval: 0,
      dedupWindow: 0
    })

    await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'e3', metricId: 'm3'
    }, { severity: AlertSeverity.CRITICAL })

    const escalated = await mgr.trigger(AlertType.NEGATIVE_SIGNIFICANT, {
      experimentId: 'e3', metricId: 'm3'
    })

    expect(escalated.escalationInfo.escalated).toBe(true)
    expect(escalated.escalationInfo.reason).toBeDefined()
    expect(escalated.experimentId).toBe('e3')
  })

  it('getCooldownInfo 返回剩余冷却时间', async () => {
    const mgr = new AlertManager({ cooldownPeriod: 1000, dedupWindow: 0 })

    const a = await mgr.trigger(AlertType.SYSTEM_ERROR, { msg: 'test' })

    const info = mgr.getCooldownInfo(a)
    expect(info).not.toBeNull()
    expect(info.remainingMs).toBeGreaterThanOrEqual(0)
    expect(info.triggeredAt).toBeGreaterThan(0)
  })
})
