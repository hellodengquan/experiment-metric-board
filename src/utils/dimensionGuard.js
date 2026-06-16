export const ExplosionStrategy = {
  REJECT: 'reject',
  LIMIT: 'limit',
  AGGREGATE: 'aggregate',
  PRUNE: 'prune',
  WARN: 'warn'
}

export const GuardLevel = {
  WARN: 'warn',
  SOFT: 'soft',
  HARD: 'hard'
}

export class DimensionExplosionGuard {
  constructor(options = {}) {
    this.config = {
      maxDimensions: options.maxDimensions ?? 8,
      maxDimensionValues: options.maxDimensionValues ?? 50,
      maxCartesianProduct: options.maxCartesianProduct ?? 10000,
      maxCombinationsPerQuery: options.maxCombinationsPerQuery ?? 500,
      strategy: options.strategy ?? ExplosionStrategy.PRUNE,
      level: options.level ?? GuardLevel.SOFT,
      pruneRatioThreshold: options.pruneRatioThreshold ?? 0.01,
      minCombinationSize: options.minCombinationSize ?? 5,
      onExplosion: options.onExplosion ?? null,
      onPrune: options.onPrune ?? null,
      ...options
    }
    this._stats = {
      queriesChecked: 0,
      explosionsDetected: 0,
      combinationsPruned: 0,
      totalCombinations: 0
    }
  }

  get stats() {
    return { ...this._stats }
  }

  estimateCombinations(dimensions) {
    if (!Array.isArray(dimensions) || dimensions.length === 0) return 0
    let total = 1
    for (const dim of dimensions) {
      const valueCount = Array.isArray(dim.values)
        ? dim.values.length
        : (dim.cardinality ?? dim.valueCount ?? 10)
      if (valueCount <= 0) return 0
      total *= valueCount
      if (total > this.config.maxCartesianProduct * 100) {
        return total
      }
    }
    return total
  }

  check(dimensions, context = {}) {
    this._stats.queriesChecked++

    const result = {
      safe: true,
      level: GuardLevel.WARN,
      estimatedCombinations: this.estimateCombinations(dimensions),
      dimensionsCount: dimensions?.length ?? 0,
      warnings: [],
      actions: [],
      adjustedDimensions: dimensions,
      ...context
    }

    if (!dimensions || dimensions.length === 0) {
      return result
    }

    if (dimensions.length > this.config.maxDimensions) {
      result.warnings.push({
        type: 'too_many_dimensions',
        message: `维度数量 ${dimensions.length} 超过上限 ${this.config.maxDimensions}`,
        threshold: this.config.maxDimensions,
        actual: dimensions.length
      })
      result.safe = false
      result.level = this.config.level
    }

    let maxDimValues = 0
    dimensions.forEach((dim, idx) => {
      const valueCount = Array.isArray(dim.values)
        ? dim.values.length
        : (dim.cardinality ?? dim.valueCount ?? 0)
      maxDimValues = Math.max(maxDimValues, valueCount)
      if (valueCount > this.config.maxDimensionValues) {
        result.warnings.push({
          type: 'dimension_too_wide',
          message: `维度 ${dim.name || idx} 值数量 ${valueCount} 超过上限 ${this.config.maxDimensionValues}`,
          dimension: dim.name || idx,
          threshold: this.config.maxDimensionValues,
          actual: valueCount
        })
        result.safe = false
        result.level = result.level === GuardLevel.HARD ? GuardLevel.HARD : this.config.level
      }
    })

    const estimated = result.estimatedCombinations
    this._stats.totalCombinations += estimated

    if (estimated > this.config.maxCartesianProduct) {
      result.warnings.push({
        type: 'cartesian_explosion',
        message: `笛卡尔积 ${estimated} 超过安全上限 ${this.config.maxCartesianProduct}`,
        threshold: this.config.maxCartesianProduct,
        actual: estimated
      })
      result.safe = false
      result.level = GuardLevel.HARD
    } else if (estimated > this.config.maxCartesianProduct * 0.5) {
      result.warnings.push({
        type: 'cartesian_warning',
        message: `笛卡尔积 ${estimated} 接近上限 ${this.config.maxCartesianProduct}`,
        threshold: this.config.maxCartesianProduct,
        actual: estimated
      })
    }

    if (estimated > this.config.maxCombinationsPerQuery) {
      result.warnings.push({
        type: 'query_too_large',
        message: `单次查询组合数 ${estimated} 超过上限 ${this.config.maxCombinationsPerQuery}`,
        threshold: this.config.maxCombinationsPerQuery,
        actual: estimated
      })
      result.safe = false
    }

    if (!result.safe) {
      this._stats.explosionsDetected++
      result.adjustedDimensions = this._applyStrategy(dimensions, result)
      if (this.config.onExplosion) {
        try { this.config.onExplosion(result) } catch (e) {}
      }
    }

    return result
  }

  _applyStrategy(dimensions, checkResult) {
    const strategy = this.config.strategy

    switch (strategy) {
      case ExplosionStrategy.REJECT:
        return []

      case ExplosionStrategy.LIMIT:
        return this._applyLimit(dimensions)

      case ExplosionStrategy.AGGREGATE:
        return this._applyAggregate(dimensions)

      case ExplosionStrategy.PRUNE:
        return this._applyPrune(dimensions, checkResult)

      case ExplosionStrategy.WARN:
      default:
        return dimensions
    }
  }

  _applyLimit(dimensions) {
    return dimensions
      .slice(0, this.config.maxDimensions)
      .map(dim => {
        if (Array.isArray(dim.values) && dim.values.length > this.config.maxDimensionValues) {
          return { ...dim, values: dim.values.slice(0, this.config.maxDimensionValues) }
        }
        return dim
      })
  }

  _applyAggregate(dimensions) {
    const result = []
    const sorted = [...dimensions].sort((a, b) => {
      const aCount = Array.isArray(a.values) ? a.values.length : (a.cardinality ?? 0)
      const bCount = Array.isArray(b.values) ? b.values.length : (b.cardinality ?? 0)
      return bCount - aCount
    })

    let total = 1
    for (const dim of sorted) {
      const valueCount = Array.isArray(dim.values) ? dim.values.length : (dim.cardinality ?? 10)
      if (total * valueCount <= this.config.maxCartesianProduct) {
        result.push(dim)
        total *= valueCount
      } else {
        result.push({
          ...dim,
          aggregated: true,
          values: Array.isArray(dim.values) ? ['__ALL__'] : undefined,
          originalCardinality: valueCount
        })
      }
    }
    return result
  }

  _applyPrune(dimensions, checkResult) {
    const result = dimensions.map(dim => {
      if (!Array.isArray(dim.values)) return dim

      const pruned = dim.values.filter((v, i) => {
        const size = v.sampleSize ?? v.count ?? (dim.sampleSizes?.[i])
        if (size === undefined) return true
        const total = dim.values.reduce((s, val, idx) => s + (val.sampleSize ?? val.count ?? dim.sampleSizes?.[idx] ?? 0), 0)
        const ratio = total > 0 ? size / total : 1
        return ratio >= this.config.pruneRatioThreshold || i < this.config.minCombinationSize
      })

      const prunedCount = dim.values.length - pruned.length
      if (prunedCount > 0) {
        this._stats.combinationsPruned += prunedCount
        if (this.config.onPrune) {
          try {
            this.config.onPrune({
              dimension: dim.name,
              pruned: prunedCount,
              originalCount: dim.values.length,
              remainingCount: pruned.length
            })
          } catch (e) {}
        }
      }

      return { ...dim, values: pruned, prunedCount }
    })

    if (result.length > this.config.maxDimensions) {
      return this._applyLimit(result)
    }

    return result
  }

  generateSafeQueryPlan(dimensions, metrics, options = {}) {
    const checkResult = this.check(dimensions, { metrics: metrics?.length ?? 0 })
    const groupOptions = { ...options }

    return {
      ...checkResult,
      strategy: this.config.strategy,
      queryGroups: this._generateQueryGroups(checkResult.adjustedDimensions, metrics, groupOptions),
      queryCount: 0,
      totalRows: 0
    }
  }

  _generateQueryGroups(dimensions, metrics, options) {
    if (!dimensions || dimensions.length === 0) {
      return [{ dimensions: [], metrics: metrics || [] }]
    }

    const groups = []
    const maxPerGroup = options.maxDimensionsPerGroup ?? Math.min(3, dimensions.length)
    const actualMax = Math.max(1, Math.min(maxPerGroup, dimensions.length))
    const sorted = [...dimensions].sort((a, b) => {
      const aCount = Array.isArray(a.values) ? a.values.length : (a.cardinality ?? 100)
      const bCount = Array.isArray(b.values) ? b.values.length : (b.cardinality ?? 100)
      return aCount - bCount
    })

    for (let i = 0; i < sorted.length; i += actualMax) {
      groups.push({
        dimensions: sorted.slice(i, i + actualMax),
        metrics: metrics || []
      })
    }

    return groups
  }
}

export class CohortAnalyzer extends DimensionExplosionGuard {
  constructor(options = {}) {
    super({
      maxDimensions: 6,
      maxDimensionValues: 100,
      maxCartesianProduct: 5000,
      maxCombinationsPerQuery: 200,
      ...options
    })
    this.config.maxCohortDays = options.maxCohortDays ?? 90
    this.config.maxCohortSize = options.maxCohortSize ?? 100000
  }

  buildCohortQuery(startDate, endDate, dimensions, options = {}) {
    const days = Math.ceil((new Date(endDate) - new Date(startDate)) / 86400000)

    const cohortDimensions = dimensions.map(d => ({
      ...d,
      values: Array.isArray(d.values) ? d.values.slice(0, this.config.maxDimensionValues) : d.values
    }))

    const checkResult = this.check(cohortDimensions, {
      cohortDays: days,
      startDate,
      endDate
    })

    if (days > this.config.maxCohortDays) {
      checkResult.warnings.push({
        type: 'cohort_too_long',
        message: `Cohort 周期 ${days} 天超过上限 ${this.config.maxCohortDays}`,
        threshold: this.config.maxCohortDays,
        actual: days
      })
      checkResult.safe = false
    }

    return {
      ...checkResult,
      startDate: days > this.config.maxCohortDays
        ? new Date(new Date(endDate) - this.config.maxCohortDays * 86400000).toISOString().slice(0, 10)
        : startDate,
      endDate,
      cohortDays: Math.min(days, this.config.maxCohortDays)
    }
  }
}

export class FunnelAnalyzer extends DimensionExplosionGuard {
  constructor(options = {}) {
    super({
      maxDimensions: 5,
      maxDimensionValues: 30,
      maxCartesianProduct: 2000,
      maxCombinationsPerQuery: 100,
      ...options
    })
    this.config.maxFunnelSteps = options.maxFunnelSteps ?? 10
    this.config.minStepUsers = options.minStepUsers ?? 10
  }

  buildFunnelQuery(steps, dimensions, options = {}) {
    const checkResult = this.check(dimensions, {
      stepCount: steps?.length ?? 0
    })

    if (steps && steps.length > this.config.maxFunnelSteps) {
      checkResult.warnings.push({
        type: 'funnel_too_many_steps',
        message: `漏斗步骤 ${steps.length} 超过上限 ${this.config.maxFunnelSteps}`,
        threshold: this.config.maxFunnelSteps,
        actual: steps.length
      })
      checkResult.safe = false
    }

    return {
      ...checkResult,
      steps: steps?.slice(0, this.config.maxFunnelSteps) ?? [],
      minStepUsers: this.config.minStepUsers
    }
  }

  calculateFunnelDropoff(stepData) {
    if (!stepData || stepData.length < 2) return []

    const result = []
    for (let i = 1; i < stepData.length; i++) {
      const prev = stepData[i - 1]?.users ?? 0
      const curr = stepData[i]?.users ?? 0
      const dropoffRate = prev > 0 ? (prev - curr) / prev : 0
      const conversionRate = prev > 0 ? curr / prev : 0

      result.push({
        step: i,
        stepName: stepData[i]?.name ?? `step_${i}`,
        users: curr,
        dropoff: prev - curr,
        dropoffRate: Number(dropoffRate.toFixed(4)),
        conversionRate: Number(conversionRate.toFixed(4)),
        safe: curr >= this.config.minStepUsers
      })
    }
    return result
  }
}

let _sharedGuard = null

export function getDimensionGuard() {
  if (!_sharedGuard) {
    _sharedGuard = new DimensionExplosionGuard()
  }
  return _sharedGuard
}
