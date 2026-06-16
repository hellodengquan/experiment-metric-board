export const PIIFieldType = {
  PHONE: 'phone',
  EMAIL: 'email',
  ID_CARD: 'id_card',
  NAME: 'name',
  ADDRESS: 'address',
  IP: 'ip',
  BANK_CARD: 'bank_card',
  AGE: 'age',
  BIRTHDAY: 'birthday',
  COORDINATE: 'coordinate',
  GENERIC: 'generic'
}

export const PIIMaskStrategy = {
  MIDDLE: 'middle',
  PREFIX: 'prefix',
  SUFFIX: 'suffix',
  HASH: 'hash',
  AGGREGATE: 'aggregate',
  RANGE: 'range',
  REMOVE: 'remove',
  REPLACE: 'replace'
}

export class PIIMasker {
  constructor(options = {}) {
    this.config = {
      maskChar: options.maskChar ?? '*',
      defaultKeepPrefix: options.defaultKeepPrefix ?? 3,
      defaultKeepSuffix: options.defaultKeepSuffix ?? 4,
      hashSalt: options.hashSalt ?? 'pii_mask_default_salt',
      rangeBuckets: options.rangeBuckets ?? {},
      ...options
    }

    this._fieldRules = new Map([
      ['phone', { type: PIIFieldType.PHONE, strategy: PIIMaskStrategy.MIDDLE, keepPrefix: 3, keepSuffix: 4 }],
      ['email', { type: PIIFieldType.EMAIL, strategy: PIIMaskStrategy.MIDDLE, keepPrefix: 2, keepSuffix: 0, special: 'email' }],
      ['id_card', { type: PIIFieldType.ID_CARD, strategy: PIIMaskStrategy.MIDDLE, keepPrefix: 6, keepSuffix: 4 }],
      ['name', { type: PIIFieldType.NAME, strategy: PIIMaskStrategy.PREFIX, keepPrefix: 1 }],
      ['address', { type: PIIFieldType.ADDRESS, strategy: PIIMaskStrategy.RANGE, bucketSize: 1 }],
      ['ip', { type: PIIFieldType.IP, strategy: PIIMaskStrategy.MIDDLE, keepPrefix: 2, keepSuffix: 0, special: 'ip' }],
      ['bank_card', { type: PIIFieldType.BANK_CARD, strategy: PIIMaskStrategy.MIDDLE, keepPrefix: 4, keepSuffix: 4 }],
      ['age', { type: PIIFieldType.AGE, strategy: PIIMaskStrategy.RANGE, bucketSize: 10 }],
      ['birthday', { type: PIIFieldType.BIRTHDAY, strategy: PIIMaskStrategy.AGGREGATE, granularity: 'year' }],
      ['coordinate', { type: PIIFieldType.COORDINATE, strategy: PIIMaskStrategy.RANGE, bucketSize: 0.01 }]
    ])

    this._sensitiveKeywords = [
      'phone', 'mobile', 'tel', 'email', 'mail', 'id_card', 'idcard',
      'idNumber', '身份证', '手机号', '电话', '邮箱', '姓名', '地址',
      'bank', '银行卡', 'ip', 'age', '生日', '坐标', 'latitude', 'longitude'
    ]
  }

  setFieldRule(fieldName, rule) {
    this._fieldRules.set(fieldName.toLowerCase(), rule)
  }

  getFieldRule(fieldName) {
    const key = fieldName.toLowerCase()
    if (this._fieldRules.has(key)) {
      return this._fieldRules.get(key)
    }

    for (const keyword of this._sensitiveKeywords) {
      if (key.includes(keyword)) {
        return { type: PIIFieldType.GENERIC, strategy: PIIMaskStrategy.MIDDLE, keepPrefix: 2, keepSuffix: 2, detected: true }
      }
    }

    return null
  }

  mask(value, fieldName, options = {}) {
    if (value === null || value === undefined || value === '') {
      return value
    }

    const rule = options.rule ?? this.getFieldRule(fieldName)
    const hasExplicitStrategy = options.strategy !== undefined
    if (!rule && !options.forceMask && !hasExplicitStrategy) {
      return value
    }

    const finalRule = rule || { strategy: options.strategy || PIIMaskStrategy.MIDDLE }
    const strategy = options.strategy || finalRule.strategy
    const strValue = String(value)

    if (finalRule.type === PIIFieldType.EMAIL && strategy === PIIMaskStrategy.MIDDLE) {
      const atIdx = strValue.indexOf('@')
      if (atIdx > 0) {
        const local = strValue.slice(0, atIdx)
        const domain = strValue.slice(atIdx)
        const keepPrefix = options.keepPrefix ?? finalRule.keepPrefix ?? 2
        const maskedLocal = local.length <= keepPrefix
          ? this.config.maskChar.repeat(local.length)
          : local.slice(0, keepPrefix) + this.config.maskChar.repeat(local.length - keepPrefix)
        return maskedLocal + domain
      }
    }

    if (finalRule.type === PIIFieldType.IP && strategy === PIIMaskStrategy.MIDDLE) {
      const parts = strValue.split('.')
      if (parts.length === 4) {
        const keepPrefix = options.keepPrefix ?? finalRule.keepPrefix ?? 2
        const keptStr = parts.slice(0, keepPrefix).join('.')
        const remainingLen = strValue.length - keptStr.length
        return keptStr + this.config.maskChar.repeat(Math.max(1, remainingLen))
      }
    }

    switch (strategy) {
      case PIIMaskStrategy.MIDDLE:
        return this._maskMiddle(String(value), {
          keepPrefix: options.keepPrefix ?? finalRule.keepPrefix ?? this.config.defaultKeepPrefix,
          keepSuffix: options.keepSuffix ?? finalRule.keepSuffix ?? this.config.defaultKeepSuffix
        })

      case PIIMaskStrategy.PREFIX:
        return this._maskPrefix(String(value), {
          keepPrefix: options.keepPrefix ?? finalRule.keepPrefix ?? 1
        })

      case PIIMaskStrategy.SUFFIX:
        return this._maskSuffix(String(value), {
          keepSuffix: options.keepSuffix ?? finalRule.keepSuffix ?? 4
        })

      case PIIMaskStrategy.HASH:
        return this._hash(String(value), options.salt || this.config.hashSalt)

      case PIIMaskStrategy.AGGREGATE:
        return this._aggregate(value, finalRule.granularity || 'year')

      case PIIMaskStrategy.RANGE:
        return this._toRange(value, options.bucketSize ?? finalRule.bucketSize ?? 10)

      case PIIMaskStrategy.REMOVE:
        return '[REDACTED]'

      case PIIMaskStrategy.REPLACE:
        return options.replaceWith ?? '***'

      default:
        return this._maskMiddle(String(value), {})
    }
  }

  maskObject(obj, options = {}) {
    if (!obj || typeof obj !== 'object') {
      return obj
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.maskObject(item, options))
    }

    const result = {}
    Object.entries(obj).forEach(([key, value]) => {
      if (value && typeof value === 'object') {
        result[key] = this.maskObject(value, options)
      } else {
        result[key] = this.mask(value, key, options)
      }
    })

    return result
  }

  maskTrafficRule(rule) {
    if (!rule) return rule

    const masked = { ...rule }

    if (rule.attribute) {
      const piiRule = this.getFieldRule(rule.attribute)
      if (piiRule) {
        masked.attribute = this.mask(rule.attribute, rule.attribute, {
          strategy: PIIMaskStrategy.REPLACE,
          replaceWith: `${piiRule.type}_field`
        })
        masked._piiDetected = true
        masked._piiType = piiRule.type
      }
    }

    if (rule.values !== undefined) {
      if (Array.isArray(rule.values)) {
        masked.values = rule.values.map(v => {
          const piiRule = this.getFieldRule(rule.attribute)
          if (piiRule) {
            return this.mask(v, rule.attribute, { forceMask: true })
          }
          return v
        })
      } else {
        const piiRule = this.getFieldRule(rule.attribute)
        if (piiRule) {
          masked.values = this.mask(rule.values, rule.attribute, { forceMask: true })
        }
      }
    }

    if (rule.value !== undefined) {
      const piiRule = this.getFieldRule(rule.attribute)
      if (piiRule) {
        masked.value = this.mask(rule.value, rule.attribute, { forceMask: true })
      }
    }

    return masked
  }

  scanForPII(obj) {
    const findings = []

    function scanRecursive(current, path = '') {
      if (!current || typeof current !== 'object') return

      Object.entries(current).forEach(([key, value]) => {
        const currentPath = path ? `${path}.${key}` : key
        const rule = this.getFieldRule(key)

        if (rule) {
          findings.push({
            path: currentPath,
            field: key,
            piiType: rule.type,
            confidence: rule.detected ? 'low' : 'high',
            sampleValue: typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, 10) : '[object]'
          })
        }

        if (value && typeof value === 'object') {
          scanRecursive.call(this, value, currentPath)
        }
      })
    }

    scanRecursive.call(this, obj)
    return findings
  }

  isPIIField(fieldName) {
    return this.getFieldRule(fieldName) !== null
  }

  _maskMiddle(str, { keepPrefix = 3, keepSuffix = 4 } = {}) {
    if (str.length <= keepPrefix + keepSuffix) {
      return this.config.maskChar.repeat(str.length)
    }
    const prefix = str.slice(0, keepPrefix)
    const suffix = keepSuffix > 0 ? str.slice(-keepSuffix) : ''
    const middle = this.config.maskChar.repeat(Math.max(0, str.length - keepPrefix - keepSuffix))
    return prefix + middle + suffix
  }

  _maskPrefix(str, { keepPrefix = 1 } = {}) {
    if (str.length <= keepPrefix) {
      return str
    }
    return str.slice(0, keepPrefix) + this.config.maskChar.repeat(str.length - keepPrefix)
  }

  _maskSuffix(str, { keepSuffix = 4 } = {}) {
    if (str.length <= keepSuffix) {
      return this.config.maskChar.repeat(str.length)
    }
    return this.config.maskChar.repeat(str.length - keepSuffix) + str.slice(-keepSuffix)
  }

  _hash(str, salt) {
    let hash = 0
    const toHash = salt + str
    for (let i = 0; i < toHash.length; i++) {
      const char = toHash.charCodeAt(i)
      hash = ((hash << 5) - hash) + char
      hash = hash & hash
    }
    return `h_${Math.abs(hash).toString(36).slice(0, 8)}`
  }

  _aggregate(value, granularity) {
    if (value === null || value === undefined) return value

    if (granularity === 'year') {
      const str = String(value)
      const match = str.match(/(\d{4})/)
      if (match) return `${match[1]}年`
      return value
    }

    if (granularity === 'month') {
      const str = String(value)
      const match = str.match(/(\d{4})-(\d{2})/)
      if (match) return `${match[1]}-${match[2]}`
      return value
    }

    return value
  }

  _toRange(value, bucketSize) {
    const num = Number(value)
    if (Number.isNaN(num)) return value

    const bucket = Math.floor(num / bucketSize) * bucketSize
    const next = bucket + bucketSize

    if (bucketSize >= 10) {
      return `${bucket}-${next}`
    } else if (bucketSize >= 1) {
      return `~${next}`
    } else {
      return `≈${bucket.toFixed(2)}`
    }
  }
}

export const defaultPIIMasker = new PIIMasker()

export function maskPII(value, fieldName, options) {
  return defaultPIIMasker.mask(value, fieldName, options)
}

export function maskTrafficRulePII(rule) {
  return defaultPIIMasker.maskTrafficRule(rule)
}

export function scanObjectForPII(obj) {
  return defaultPIIMasker.scanForPII(obj)
}

export function isPIIField(fieldName) {
  return defaultPIIMasker.isPIIField(fieldName)
}
