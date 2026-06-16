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
    0.70: 1.03643,
    0.75: 1.15035,
    0.80: 1.28155,
    0.85: 1.43953,
    0.90: 1.64485,
    0.95: 1.95996,
    0.97: 2.17009,
    0.98: 2.32635,
    0.99: 2.57583
  }
  return map[confidenceLevel] !== undefined ? map[confidenceLevel] : 1.95996
}

export function confidenceInterval(meanVal, se, confidenceLevel = 0.95) {
  if (Number.isNaN(meanVal) || Number.isNaN(se) || se === null) return [NaN, NaN]
  const z = zCritical(confidenceLevel)
  const margin = z * se
  return [meanVal - margin, meanVal + margin]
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
