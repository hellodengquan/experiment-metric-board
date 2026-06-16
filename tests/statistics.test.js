import { describe, it, expect } from 'vitest'
import {
  mean,
  variance,
  stdDev,
  standardError,
  pooledStdDev,
  cohensD,
  effectSizeLabel,
  effectSizeLevel,
  upliftPercent,
  zCritical,
  confidenceInterval,
  sampleSizeProportion,
  sampleSizeMean,
  minimalDetectableEffect,
  minimalDetectableEffectProportion,
  isStatisticallySignificant,
  formatNumber,
  formatPercent
} from '../src/utils/statistics.js'

describe('描述性统计函数', () => {
  describe('mean', () => {
    it('正确计算数组均值', () => {
      expect(mean([1, 2, 3, 4, 5])).toBe(3)
      expect(mean([10, 20, 30])).toBe(20)
    })

    it('空数组返回 NaN', () => {
      expect(Number.isNaN(mean([]))).toBe(true)
    })

    it('非数组返回 NaN', () => {
      expect(Number.isNaN(mean(null))).toBe(true)
      expect(Number.isNaN(mean(undefined))).toBe(true)
      expect(Number.isNaN(mean('not array'))).toBe(true)
    })

    it('正确处理单元素数组', () => {
      expect(mean([42])).toBe(42)
    })

    it('正确处理负数和小数', () => {
      expect(mean([-1, -2, -3])).toBe(-2)
      expect(mean([1.5, 2.5, 3.5])).toBe(2.5)
    })
  })

  describe('variance', () => {
    it('正确计算样本方差', () => {
      const v = variance([2, 4, 4, 4, 5, 5, 7, 9])
      expect(v).toBeCloseTo(4.571, 2)
    })

    it('正确计算总体方差', () => {
      const v = variance([2, 4, 4, 4, 5, 5, 7, 9], false)
      expect(v).toBe(4)
    })

    it('长度<=1的数组返回 NaN', () => {
      expect(Number.isNaN(variance([1]))).toBe(true)
      expect(Number.isNaN(variance([]))).toBe(true)
    })

    it('相同值的数组方差为0', () => {
      expect(variance([5, 5, 5, 5])).toBe(0)
    })
  })

  describe('stdDev', () => {
    it('标准差是方差的平方根', () => {
      const arr = [2, 4, 4, 4, 5, 5, 7, 9]
      expect(stdDev(arr)).toBeCloseTo(Math.sqrt(variance(arr)), 5)
    })

    it('相同值的数组标准差为0', () => {
      expect(stdDev([3, 3, 3])).toBe(0)
    })
  })

  describe('standardError', () => {
    it('标准误 = 标准差 / sqrt(n)', () => {
      const arr = [1, 2, 3, 4, 5]
      expect(standardError(arr)).toBeCloseTo(stdDev(arr) / Math.sqrt(5), 5)
    })

    it('空数组返回 NaN', () => {
      expect(Number.isNaN(standardError([]))).toBe(true)
    })
  })
})

describe('效应量计算', () => {
  describe('pooledStdDev', () => {
    it('正确计算合并标准差', () => {
      const arr1 = [1, 2, 3, 4, 5]
      const arr2 = [3, 4, 5, 6, 7]
      const n1 = arr1.length
      const n2 = arr2.length
      const v1 = variance(arr1, true)
      const v2 = variance(arr2, true)
      const expected = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2))
      expect(pooledStdDev(arr1, arr2)).toBeCloseTo(expected, 5)
    })

    it('无效输入返回 NaN', () => {
      expect(Number.isNaN(pooledStdDev([1], [2]))).toBe(true)
      expect(Number.isNaN(pooledStdDev(null, [1, 2, 3]))).toBe(true)
    })
  })

  describe('cohensD', () => {
    it('相同分布的 Cohen\'s d ≈ 0', () => {
      const arr1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      const arr2 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      expect(cohensD(arr1, arr2)).toBeCloseTo(0, 5)
    })

    it('均值差异越大效应量越大', () => {
      const base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      const smallShift = base.map(x => x + 1)
      const largeShift = base.map(x => x + 10)
      expect(Math.abs(cohensD(base, largeShift))).toBeGreaterThan(Math.abs(cohensD(base, smallShift)))
    })

    it('空数组返回 NaN', () => {
      expect(Number.isNaN(cohensD([], [1, 2, 3]))).toBe(true)
    })

    it('合并标准差为0时返回 NaN', () => {
      expect(Number.isNaN(cohensD([5, 5, 5], [5, 5, 5]))).toBe(true)
    })
  })

  describe('effectSizeLabel & effectSizeLevel', () => {
    it('正确标记效应量等级', () => {
      expect(effectSizeLabel(0)).toBe('可忽略')
      expect(effectSizeLabel(0.1)).toBe('可忽略')
      expect(effectSizeLabel(0.3)).toBe('小效应')
      expect(effectSizeLabel(0.6)).toBe('中等效应')
      expect(effectSizeLabel(1.0)).toBe('大效应')
    })

    it('取绝对值判断等级', () => {
      expect(effectSizeLabel(-0.5)).toBe('中等效应')
      expect(effectSizeLabel(-1.2)).toBe('大效应')
    })

    it('无效输入返回 N/A 或 0', () => {
      expect(effectSizeLabel(NaN)).toBe('N/A')
      expect(effectSizeLabel(null)).toBe('N/A')
      expect(effectSizeLevel(NaN)).toBe(0)
      expect(effectSizeLevel(undefined)).toBe(0)
    })
  })
})

describe('提升百分比', () => {
  describe('upliftPercent', () => {
    it('正确计算正向提升', () => {
      expect(upliftPercent(100, 120)).toBe(20)
      expect(upliftPercent(50, 75)).toBe(50)
    })

    it('正确计算负向下降', () => {
      expect(upliftPercent(100, 80)).toBe(-20)
    })

    it('基准值为0返回 NaN', () => {
      expect(Number.isNaN(upliftPercent(0, 100))).toBe(true)
    })

    it('空值返回 NaN', () => {
      expect(Number.isNaN(upliftPercent(null, 100))).toBe(true)
      expect(Number.isNaN(upliftPercent(100, undefined))).toBe(true)
    })
  })
})

describe('置信区间与Z值', () => {
  describe('zCritical', () => {
    it('返回正确的 Z 临界值', () => {
      expect(zCritical(0.95)).toBeCloseTo(1.96, 2)
      expect(zCritical(0.99)).toBeCloseTo(2.58, 2)
      expect(zCritical(0.90)).toBeCloseTo(1.645, 2)
    })

    it('未知置信水平使用插值或默认', () => {
      expect(zCritical(0.42)).toBeCloseTo(1.96, 0)
      expect(zCritical(0.0)).toBeCloseTo(1.96, 0)
    })
  })

  describe('confidenceInterval', () => {
    it('正确计算置信区间', () => {
      const ci = confidenceInterval(50, 2, 0.95)
      const z = zCritical(0.95)
      expect(ci[0]).toBeCloseTo(50 - z * 2, 5)
      expect(ci[1]).toBeCloseTo(50 + z * 2, 5)
    })

    it('无效输入返回 [NaN, NaN]', () => {
      const ci = confidenceInterval(NaN, 2)
      expect(Number.isNaN(ci[0])).toBe(true)
      expect(Number.isNaN(ci[1])).toBe(true)
    })
  })
})

describe('样本量与MDE计算', () => {
  describe('sampleSizeProportion', () => {
    it('返回正整数样本量', () => {
      const n = sampleSizeProportion(0.05, 0.06, 0.05, 0.8)
      expect(n).toBeGreaterThan(0)
      expect(Number.isInteger(n)).toBe(true)
    })

    it('效应量越小样本量越大', () => {
      const bigDiff = sampleSizeProportion(0.05, 0.10, 0.05, 0.8)
      const smallDiff = sampleSizeProportion(0.05, 0.06, 0.05, 0.8)
      expect(smallDiff).toBeGreaterThan(bigDiff)
    })

    it('置信度越高样本量越大', () => {
      const lowConf = sampleSizeProportion(0.05, 0.06, 0.10, 0.8)
      const highConf = sampleSizeProportion(0.05, 0.06, 0.01, 0.8)
      expect(highConf).toBeGreaterThan(lowConf)
    })

    it('功效越高样本量越大', () => {
      const lowPower = sampleSizeProportion(0.05, 0.06, 0.05, 0.7)
      const highPower = sampleSizeProportion(0.05, 0.06, 0.05, 0.95)
      expect(highPower).toBeGreaterThan(lowPower)
    })

    it('无效比例值返回 NaN', () => {
      expect(Number.isNaN(sampleSizeProportion(0, 0.5))).toBe(true)
      expect(Number.isNaN(sampleSizeProportion(1.5, 0.5))).toBe(true)
      expect(Number.isNaN(sampleSizeProportion(0.5, 0.5))).toBe(true)
    })
  })

  describe('sampleSizeMean', () => {
    it('返回正整数样本量', () => {
      const n = sampleSizeMean(5, 10, 0.05, 0.8)
      expect(n).toBeGreaterThan(0)
      expect(Number.isInteger(n)).toBe(true)
    })

    it('标准差越大样本量越大', () => {
      const smallSigma = sampleSizeMean(5, 10, 0.05, 0.8)
      const largeSigma = sampleSizeMean(5, 100, 0.05, 0.8)
      expect(largeSigma).toBeGreaterThan(smallSigma)
    })

    it('无效输入返回 NaN', () => {
      expect(Number.isNaN(sampleSizeMean(0, 10))).toBe(true)
      expect(Number.isNaN(sampleSizeMean(5, -1))).toBe(true)
    })
  })

  describe('minimalDetectableEffect', () => {
    it('样本量越大MDE越小', () => {
      const smallN = minimalDetectableEffect(100, 10)
      const largeN = minimalDetectableEffect(10000, 10)
      expect(smallN).toBeGreaterThan(largeN)
    })

    it('无效输入返回 NaN', () => {
      expect(Number.isNaN(minimalDetectableEffect(0, 10))).toBe(true)
      expect(Number.isNaN(minimalDetectableEffect(100, 0))).toBe(true)
    })
  })

  describe('minimalDetectableEffectProportion', () => {
    it('返回正值 MDE', () => {
      const mde = minimalDetectableEffectProportion(10000, 0.05)
      expect(mde).toBeGreaterThan(0)
    })

    it('无效输入返回 NaN', () => {
      expect(Number.isNaN(minimalDetectableEffectProportion(0, 0.5))).toBe(true)
      expect(Number.isNaN(minimalDetectableEffectProportion(100, 1.5))).toBe(true)
    })
  })
})

describe('显著性判断', () => {
  describe('isStatisticallySignificant', () => {
    it('p < α 返回 true', () => {
      expect(isStatisticallySignificant(0.01)).toBe(true)
      expect(isStatisticallySignificant(0.04, 0.05)).toBe(true)
    })

    it('p >= α 返回 false', () => {
      expect(isStatisticallySignificant(0.06)).toBe(false)
      expect(isStatisticallySignificant(0.05)).toBe(false)
    })

    it('无效p值返回 null', () => {
      expect(isStatisticallySignificant(null)).toBeNull()
      expect(isStatisticallySignificant(NaN)).toBeNull()
      expect(isStatisticallySignificant(undefined)).toBeNull()
    })
  })
})

describe('格式化函数', () => {
  describe('formatNumber', () => {
    it('正确格式化数字', () => {
      expect(formatNumber(3.14159)).toBe('3.14')
      expect(formatNumber(3.14159, 3)).toBe('3.142')
      expect(formatNumber(100)).toBe('100.00')
    })

    it('空值返回 -', () => {
      expect(formatNumber(null)).toBe('-')
      expect(formatNumber(NaN)).toBe('-')
      expect(formatNumber(undefined)).toBe('-')
    })
  })

  describe('formatPercent', () => {
    it('添加百分号', () => {
      expect(formatPercent(85.5)).toBe('85.50%')
      expect(formatPercent(100)).toBe('100.00%')
    })

    it('空值返回 -', () => {
      expect(formatPercent(null)).toBe('-')
    })
  })
})
