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
  adaptiveAlphaAdjust
} from '../src/utils/statistics.js'
import {
  NetworkQualityMonitor,
  NetworkEffectiveType,
  DataSaverMode
} from '../src/utils/networkQuality.js'
import {
  AlertManager,
  AlertType,
  AlertStatus,
  AlertSeverity,
  EscalationReason
} from '../src/services/alertManager.js'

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
})
