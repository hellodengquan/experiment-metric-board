export function mean(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return NaN
  const sum = arr.reduce((s, v) => s + Number(v || 0), 0)
  return sum / arr.length
}

export function variance(arr, isSample = true) {
  if (!Array.isArray(arr) || arr.length <= 1) return NaN
  const m = mean(arr)
  if (Number.isNaN(m)) return NaN
  const squaredDiffs = arr.map(v => Math.pow(Number(v || 0) - m, 2))
  const divisor = isSample ? arr.length - 1 : arr.length
  return squaredDiffs.reduce((s, v) => s + v, 0) / divisor
}

export function stdDev(arr, isSample = true) {
  const v = variance(arr, isSample)
  return Number.isNaN(v) ? NaN : Math.sqrt(v)
}

export function standardError(arr, isSample = true) {
  if (!Array.isArray(arr) || arr.length === 0) return NaN
  const sd = stdDev(arr, isSample)
  return Number.isNaN(sd) ? NaN : sd / Math.sqrt(arr.length)
}

export function pooledStdDev(arr1, arr2) {
  if (!Array.isArray(arr1) || !Array.isArray(arr2)) return NaN
  if (arr1.length <= 1 || arr2.length <= 1) return NaN
  const v1 = variance(arr1, true)
  const v2 = variance(arr2, true)
  const n1 = arr1.length
  const n2 = arr2.length
  const pooled = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2)
  return Math.sqrt(pooled)
}

export function cohensD(arr1, arr2) {
  if (!Array.isArray(arr1) || !Array.isArray(arr2)) return NaN
  if (arr1.length === 0 || arr2.length === 0) return NaN
  const m1 = mean(arr1)
  const m2 = mean(arr2)
  const pooled = pooledStdDev(arr1, arr2)
  if (Number.isNaN(m1) || Number.isNaN(m2) || Number.isNaN(pooled) || pooled === 0) {
    return NaN
  }
  return (m2 - m1) / pooled
}

export function effectSizeLabel(d) {
  if (Number.isNaN(d) || d === null || d === undefined) return 'N/A'
  const abs = Math.abs(d)
  if (abs < 0.2) return '可忽略'
  if (abs < 0.5) return '小效应'
  if (abs < 0.8) return '中等效应'
  return '大效应'
}

export function effectSizeLevel(d) {
  if (Number.isNaN(d) || d === null || d === undefined) return 0
  const abs = Math.abs(d)
  if (abs < 0.2) return 1
  if (abs < 0.5) return 2
  if (abs < 0.8) return 3
  return 4
}

export function upliftPercent(control, treatment) {
  if (control === null || control === undefined || treatment === null || treatment === undefined) return NaN
  if (control === 0) return NaN
  return ((treatment - control) / control) * 100
}

export function zCritical(confidenceLevel = 0.95) {
  const map = {
    0.50: 0.67449,
    0.60: 0.84162,
    0.70: 1.03643,
    0.75: 1.15035,
    0.80: 1.28155,
    0.85: 1.43953,
    0.90: 1.64485,
    0.92: 1.75069,
    0.95: 1.95996,
    0.96: 2.05375,
    0.97: 2.17009,
    0.98: 2.32635,
    0.99: 2.57583,
    0.995: 2.80703,
    0.997: 2.96774,
    0.998: 3.09023,
    0.999: 3.29053,
    0.9995: 3.48076,
    0.9999: 3.71902
  }
  if (map[confidenceLevel] !== undefined) return map[confidenceLevel]
  const levels = Object.keys(map).map(Number).sort((a, b) => a - b)
  for (let i = 0; i < levels.length - 1; i++) {
    if (confidenceLevel > levels[i] && confidenceLevel < levels[i + 1]) {
      const t = (confidenceLevel - levels[i]) / (levels[i + 1] - levels[i])
      return map[levels[i]] + t * (map[levels[i + 1]] - map[levels[i]])
    }
  }
  return 1.95996
}

export function confidenceInterval(meanVal, se, confidenceLevel = 0.95) {
  if (Number.isNaN(meanVal) || Number.isNaN(se) || se === null) return [NaN, NaN]
  const z = zCritical(confidenceLevel)
  const margin = z * se
  return [meanVal - margin, meanVal + margin]
}

export function wilsonScoreInterval(successes, n, confidenceLevel = 0.95) {
  if (n === 0) {
    return [0, 1]
  }

  if (successes < 0 || successes > n || Number.isNaN(successes) || Number.isNaN(n)) {
    return [NaN, NaN]
  }

  if (n < 0) {
    return [NaN, NaN]
  }

  const z = zCritical(confidenceLevel)
  const zSq = z * z

  if (successes === 0) {
    const lower = 0
    const upper = 1 - Math.pow((1 - confidenceLevel), 1 / n)
    return [lower, Math.min(1, upper)]
  }

  if (successes === n) {
    const upper = 1
    const lower = Math.pow((1 - confidenceLevel), 1 / n)
    return [Math.max(0, lower), upper]
  }

  const pHat = successes / n
  const denominator = 1 + zSq / n
  const center = (pHat + zSq / (2 * n)) / denominator
  const halfWidth = (z * Math.sqrt(pHat * (1 - pHat) / n + zSq / (4 * n * n))) / denominator

  let lower = center - halfWidth
  let upper = center + halfWidth

  lower = Math.max(0, lower)
  upper = Math.min(1, upper)

  if (lower === upper) {
    const epsilon = 1e-6
    lower = Math.max(0, lower - epsilon)
    upper = Math.min(1, upper + epsilon)
  }

  return [lower, upper]
}

const SMALL_SAMPLE_THRESHOLD = 30

export function smartConfidenceInterval({
  successes = null,
  n = null,
  meanVal = null,
  se = null,
  confidenceLevel = 0.95,
  isProportion = false,
  smallSampleThreshold = SMALL_SAMPLE_THRESHOLD
} = {}) {
  if (isProportion && successes !== null && n !== null) {
    return {
      interval: wilsonScoreInterval(successes, n, confidenceLevel),
      method: 'wilson',
      note: n < smallSampleThreshold ? '小样本 Wilson 校正' : 'Wilson 区间'
    }
  }

  if (meanVal !== null && se !== null) {
    return {
      interval: confidenceInterval(meanVal, se, confidenceLevel),
      method: 'normal',
      note: '正态近似区间'
    }
  }

  return {
    interval: [NaN, NaN],
    method: 'unknown',
    note: '数据不足'
  }
}

export function shouldUseWilson(successes, n, threshold = SMALL_SAMPLE_THRESHOLD) {
  if (n <= threshold) return true
  const p = successes / n
  return p < 0.05 || p > 0.95
}

export function sampleSizeProportion(p1, p2, alpha = 0.05, power = 0.8) {
  if (p1 <= 0 || p1 >= 1 || p2 <= 0 || p2 >= 1) return NaN
  const zAlpha = zCritical(1 - alpha)
  const zBeta = zCritical(power)
  const pBar = (p1 + p2) / 2
  const numerator = Math.pow(zAlpha * Math.sqrt(2 * pBar * (1 - pBar)) + zBeta * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2)
  const denominator = Math.pow(p2 - p1, 2)
  if (denominator === 0) return NaN
  return Math.ceil(numerator / denominator)
}

export function sampleSizeMean(delta, sigma, alpha = 0.05, power = 0.8) {
  if (sigma <= 0 || delta <= 0) return NaN
  const zAlpha = zCritical(1 - alpha)
  const zBeta = zCritical(power)
  const n = 2 * Math.pow((zAlpha + zBeta) * sigma / delta, 2)
  return Math.ceil(n)
}

export function minimalDetectableEffect(n, sigma, alpha = 0.05, power = 0.8) {
  if (n <= 0 || sigma <= 0) return NaN
  const zAlpha = zCritical(1 - alpha)
  const zBeta = zCritical(power)
  const mde = (zAlpha + zBeta) * sigma * Math.sqrt(2 / n)
  return mde
}

export function minimalDetectableEffectProportion(n, p, alpha = 0.05, power = 0.8) {
  if (n <= 0 || p <= 0 || p >= 1) return NaN
  const zAlpha = zCritical(1 - alpha)
  const zBeta = zCritical(power)
  const mde = (zAlpha + zBeta) * Math.sqrt(2 * p * (1 - p) / n)
  return mde
}

export function isStatisticallySignificant(pValue, alpha = 0.05) {
  if (pValue === null || pValue === undefined || Number.isNaN(pValue)) return null
  return pValue < alpha
}

export function formatNumber(num, decimals = 2) {
  if (num === null || num === undefined || Number.isNaN(num)) return '-'
  return Number(num).toFixed(decimals)
}

export function formatPercent(num, decimals = 2) {
  if (num === null || num === undefined || Number.isNaN(num)) return '-'
  return Number(num).toFixed(decimals) + '%'
}

export const CorrectionMethod = {
  BONFERRONI: 'bonferroni',
  FDR: 'fdr',
  NONE: 'none'
}

export function bonferroniCorrection(alpha, numTests) {
  if (numTests <= 0 || alpha <= 0 || alpha >= 1) return NaN
  return alpha / numTests
}

export function fdrCorrection(pValues, alpha = 0.05) {
  if (!Array.isArray(pValues) || pValues.length === 0) return []
  const sorted = pValues
    .map((p, i) => ({ p, idx: i }))
    .filter(x => !Number.isNaN(x.p) && x.p !== null)
    .sort((a, b) => a.p - b.p)

  const m = sorted.length
  const results = new Array(pValues.length).fill(null)
  let maxRank = 0

  for (let i = m - 1; i >= 0; i--) {
    const rank = i + 1
    const threshold = (rank / m) * alpha
    if (sorted[i].p <= threshold) {
      maxRank = Math.max(maxRank, rank)
    }
  }

  for (let i = 0; i < m; i++) {
    const rank = i + 1
    const adjusted = Math.min(1, sorted[i].p * m / rank)
    results[sorted[i].idx] = {
      pValue: sorted[i].p,
      adjustedP: adjusted,
      significant: sorted[i].p <= (maxRank > 0 ? (maxRank / m) * alpha : 0)
    }
  }

  return results
}

export function adjustedAlpha(alpha, numTests, method = CorrectionMethod.BONFERRONI) {
  if (numTests <= 1) return alpha
  switch (method) {
    case CorrectionMethod.BONFERRONI:
      return bonferroniCorrection(alpha, numTests)
    case CorrectionMethod.FDR:
      return alpha
    default:
      return alpha
  }
}

export function sampleSizeProportionAdjusted(p1, p2, alpha = 0.05, power = 0.8, numTests = 1, method = CorrectionMethod.BONFERRONI) {
  const adjAlpha = adjustedAlpha(alpha, numTests, method)
  return sampleSizeProportion(p1, p2, adjAlpha, power)
}

export function sampleSizeMeanAdjusted(delta, sigma, alpha = 0.05, power = 0.8, numTests = 1, method = CorrectionMethod.BONFERRONI) {
  const adjAlpha = adjustedAlpha(alpha, numTests, method)
  return sampleSizeMean(delta, sigma, adjAlpha, power)
}

export function minimalDetectableEffectAdjusted(n, sigma, alpha = 0.05, power = 0.8, numTests = 1, method = CorrectionMethod.BONFERRONI) {
  const adjAlpha = adjustedAlpha(alpha, numTests, method)
  return minimalDetectableEffect(n, sigma, adjAlpha, power)
}

export function minimalDetectableEffectProportionAdjusted(n, p, alpha = 0.05, power = 0.8, numTests = 1, method = CorrectionMethod.BONFERRONI) {
  const adjAlpha = adjustedAlpha(alpha, numTests, method)
  return minimalDetectableEffectProportion(n, p, adjAlpha, power)
}

export const AdaptiveStrategy = {
  P_VALUE_BASED: 'p_value_based',
  FDR_BASED: 'fdr_based',
  SIGNIFICANCE_RATE: 'significance_rate',
  BAYESIAN: 'bayesian'
}

export class AdaptiveAlphaTuner {
  constructor(options = {}) {
    this.config = {
      initialAlpha: options.initialAlpha ?? 0.05,
      minAlpha: options.minAlpha ?? 0.001,
      maxAlpha: options.maxAlpha ?? 0.1,
      targetFDR: options.targetFDR ?? 0.05,
      learningRate: options.learningRate ?? 0.1,
      momentum: options.momentum ?? 0.7,
      strategy: options.strategy ?? AdaptiveStrategy.FDR_BASED,
      windowSize: options.windowSize ?? 100,
      minObservations: options.minObservations ?? 20,
      adaptiveLearningRate: options.adaptiveLearningRate ?? true,
      ...options
    }

    this._currentAlpha = this.config.initialAlpha
    this._velocity = 0
    this._history = []
    this._consecutiveAdjustments = 0
    this._lastAdjustment = null
    this._stats = {
      totalTests: 0,
      significantCount: 0,
      adjustments: 0,
      currentFDR: null,
      observedSignificanceRate: null
    }
  }

  get currentAlpha() {
    return this._currentAlpha
  }

  get stats() {
    return { ...this._stats, currentAlpha: this._currentAlpha, velocity: this._velocity }
  }

  get history() {
    return [...this._history]
  }

  recordTestResult(pValue, isTruePositive = null, metadata = {}) {
    const record = {
      pValue,
      significant: pValue < this._currentAlpha,
      isTruePositive,
      timestamp: Date.now(),
      metadata
    }

    this._history.push(record)
    this._stats.totalTests++

    if (record.significant) {
      this._stats.significantCount++
    }

    if (this._history.length > this.config.windowSize) {
      this._history.shift()
    }

    this._updateStats()

    if (this._history.length >= this.config.minObservations) {
      this._adjustAlpha()
    }

    return {
      significant: record.significant,
      currentAlpha: this._currentAlpha,
      adjusted: this._lastAdjustment !== null
    }
  }

  recordBatchResults(results) {
    const outcomes = []
    results.forEach(r => {
      outcomes.push(this.recordTestResult(r.pValue, r.isTruePositive, r.metadata))
    })
    return outcomes
  }

  _updateStats() {
    const recent = this._history.slice(-this.config.windowSize)

    if (recent.length > 0) {
      this._stats.observedSignificanceRate = recent.filter(r => r.significant).length / recent.length

      const knownTruth = recent.filter(r => r.isTruePositive !== null)
      if (knownTruth.length > 0) {
        const falsePositives = knownTruth.filter(r => r.significant && r.isTruePositive === false).length
        const totalSignificant = knownTruth.filter(r => r.significant).length
        this._stats.currentFDR = totalSignificant > 0 ? falsePositives / totalSignificant : 0
      }
    }
  }

  _adjustAlpha() {
    const strategy = this.config.strategy
    let gradient = 0

    switch (strategy) {
      case AdaptiveStrategy.P_VALUE_BASED:
        gradient = this._pValueBasedGradient()
        break

      case AdaptiveStrategy.FDR_BASED:
        gradient = this._fdrBasedGradient()
        break

      case AdaptiveStrategy.SIGNIFICANCE_RATE:
        gradient = this._significanceRateGradient()
        break

      case AdaptiveStrategy.BAYESIAN:
        gradient = this._bayesianGradient()
        break
    }

    if (gradient !== 0) {
      this._applyGradient(gradient)
    }
  }

  _pValueBasedGradient() {
    const recent = this._history.slice(-this.config.windowSize)
    const medianP = this._median(recent.map(r => r.pValue))
    const target = this._currentAlpha * 0.5

    if (medianP < target * 0.3) {
      return -0.1
    } else if (medianP < target * 0.7) {
      return -0.05
    } else if (medianP > target * 1.5) {
      return 0.1
    } else if (medianP > target * 1.2) {
      return 0.05
    }
    return 0
  }

  _fdrBasedGradient() {
    if (this._stats.currentFDR === null) return 0

    const fdr = this._stats.currentFDR
    const target = this.config.targetFDR

    if (fdr > target * 1.5) {
      return -0.15
    } else if (fdr > target * 1.2) {
      return -0.08
    } else if (fdr < target * 0.3) {
      return 0.1
    } else if (fdr < target * 0.6) {
      return 0.05
    }
    return 0
  }

  _significanceRateGradient() {
    const rate = this._stats.observedSignificanceRate
    const expectedRate = this._currentAlpha

    if (rate > expectedRate * 2) {
      return -0.12
    } else if (rate > expectedRate * 1.5) {
      return -0.06
    } else if (rate < expectedRate * 0.3) {
      return 0.08
    } else if (rate < expectedRate * 0.5) {
      return 0.04
    }
    return 0
  }

  _bayesianGradient() {
    const recent = this._history.slice(-this.config.windowSize)
    const significant = recent.filter(r => r.significant).length
    const n = recent.length

    const alphaPrior = 1
    const betaPrior = 1
    const posteriorAlpha = alphaPrior + significant
    const posteriorBeta = betaPrior + n - significant

    const expectedRate = posteriorAlpha / (posteriorAlpha + posteriorBeta)
    const target = this._currentAlpha

    if (expectedRate > target * 1.3) {
      return -0.1
    } else if (expectedRate < target * 0.7) {
      return 0.08
    }
    return 0
  }

  _applyGradient(gradient) {
    let learningRate = this.config.learningRate

    if (this.config.adaptiveLearningRate) {
      if (Math.abs(this._velocity) > 0.05 && Math.sign(gradient) === Math.sign(this._velocity)) {
        learningRate *= 1.2
      } else if (Math.sign(gradient) !== Math.sign(this._velocity) && this._velocity !== 0) {
        learningRate *= 0.5
        this._velocity *= 0.5
      }
    }

    this._velocity = this.config.momentum * this._velocity + (1 - this.config.momentum) * gradient

    const maxChange = this.config.initialAlpha * 0.05
    const change = Math.max(-maxChange, Math.min(maxChange, this._velocity * learningRate))

    const newAlpha = this._currentAlpha + change
    const clampedAlpha = Math.max(this.config.minAlpha, Math.min(this.config.maxAlpha, newAlpha))

    if (clampedAlpha !== this._currentAlpha) {
      this._lastAdjustment = {
        from: this._currentAlpha,
        to: clampedAlpha,
        gradient,
        velocity: this._velocity,
        timestamp: Date.now()
      }
      this._currentAlpha = clampedAlpha
      this._consecutiveAdjustments++
      this._stats.adjustments++
    } else {
      this._consecutiveAdjustments = 0
    }
  }

  _median(arr) {
    if (!arr.length) return 0
    const sorted = [...arr].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  }

  reset() {
    this._currentAlpha = this.config.initialAlpha
    this._velocity = 0
    this._history = []
    this._consecutiveAdjustments = 0
    this._lastAdjustment = null
    this._stats = {
      totalTests: 0,
      significantCount: 0,
      adjustments: 0,
      currentFDR: null,
      observedSignificanceRate: null
    }
  }

  getSuggestedSampleSize(baseSize, numTests = 1) {
    const adjustedAlpha = adjustedAlpha(this._currentAlpha, numTests, CorrectionMethod.BONFERRONI)
    const alphaRatio = this.config.initialAlpha / adjustedAlpha
    return Math.ceil(baseSize * Math.sqrt(alphaRatio))
  }
}

export function createAdaptiveTuner(options) {
  return new AdaptiveAlphaTuner(options)
}

export function adaptiveAlphaAdjust(historicalPValues, targetFDR = 0.05) {
  if (!Array.isArray(historicalPValues) || historicalPValues.length === 0) {
    return { alpha: 0.05, method: 'default', confidence: 'low' }
  }

  const sorted = [...historicalPValues].sort((a, b) => a - b)
  const m = sorted.length

  let maxK = 0
  for (let k = m; k >= 1; k--) {
    if (sorted[k - 1] <= (k / m) * targetFDR) {
      maxK = k
      break
    }
  }

  if (maxK > 0) {
    const pi0 = Math.min(1, (m - maxK + 1) / (m * (1 - targetFDR)))
    const adjustedAlpha = targetFDR / pi0
    return {
      alpha: Math.max(0.001, Math.min(0.1, adjustedAlpha)),
      method: 'adaptive_pi0',
      pi0,
      significantTests: maxK,
      confidence: m >= 50 ? 'high' : 'medium'
    }
  }

  return {
    alpha: 0.05,
    method: 'conservative',
    confidence: 'low',
    note: 'No significant tests found in historical data'
  }
}
