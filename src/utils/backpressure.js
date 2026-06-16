export const BackpressureStrategy = {
  DROP_OLDEST: 'drop_oldest',
  DROP_LATEST: 'drop_latest',
  ERROR: 'error',
  BLOCK: 'block',
  DEBOUNCE: 'debounce'
}

export class BackpressureController {
  constructor(options = {}) {
    this.config = {
      highWaterMark: options.highWaterMark ?? 100,
      lowWaterMark: options.lowWaterMark ?? 30,
      strategy: options.strategy ?? BackpressureStrategy.DROP_OLDEST,
      debounceMs: options.debounceMs ?? 100,
      onOverflow: options.onOverflow ?? null,
      onDrain: options.onDrain ?? null,
      ...options
    }

    this._buffer = []
    this._isBlocked = false
    this._debounceTimer = null
    this._pendingFlush = null
    this._stats = {
      totalReceived: 0,
      totalDropped: 0,
      totalProcessed: 0,
      overflowCount: 0
    }

    this._processor = null
  }

  get isFull() {
    return this._buffer.length >= this.config.highWaterMark
  }

  get isEmpty() {
    return this._buffer.length === 0
  }

  get size() {
    return this._buffer.length
  }

  get stats() {
    return { ...this._stats, bufferSize: this._buffer.length, blocked: this._isBlocked }
  }

  setProcessor(processor) {
    this._processor = processor
    if (processor && !this.isEmpty) {
      this._scheduleFlush()
    }
  }

  push(item, options = {}) {
    this._stats.totalReceived++

    if (this.isFull) {
      return this._handleOverflow(item, options)
    }

    if (this.config.strategy === BackpressureStrategy.DEBOUNCE) {
      return this._handleDebounce(item, options)
    }

    this._buffer.push({
      item,
      priority: options.priority ?? 0,
      timestamp: Date.now(),
      id: options.id ?? `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
    })

    if (this._processor && !this._pendingFlush) {
      this._scheduleFlush()
    }

    this._checkWatermark()
    return { accepted: true, buffered: true }
  }

  _handleOverflow(item, options) {
    this._stats.overflowCount++

    const strategy = options.strategy ?? this.config.strategy

    switch (strategy) {
      case BackpressureStrategy.DROP_OLDEST:
        const dropped = this._buffer.shift()
        this._stats.totalDropped++
        this._emitOverflow({ dropped, strategy: 'drop_oldest' })
        return this.push(item, { ...options, strategy: 'none' })

      case BackpressureStrategy.DROP_LATEST:
        this._stats.totalDropped++
        this._emitOverflow({ dropped: item, strategy: 'drop_latest' })
        return { accepted: false, dropped: true, reason: 'buffer_full' }

      case BackpressureStrategy.ERROR:
        throw new Error(`Backpressure buffer overflow (size: ${this._buffer.length})`)

      case BackpressureStrategy.BLOCK:
        this._isBlocked = true
        return { accepted: false, blocked: true }

      default:
        this._stats.totalDropped++
        return { accepted: false, dropped: true }
    }
  }

  _handleDebounce(item, options) {
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer)
    }

    this._buffer = [{
      item,
      priority: options.priority ?? 0,
      timestamp: Date.now(),
      id: options.id ?? 'debounced'
    }]

    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null
      if (this._processor && this._buffer.length > 0) {
        this._scheduleFlush()
      }
    }, this.config.debounceMs)

    return { accepted: true, buffered: true, debounced: true }
  }

  _checkWatermark() {
    if (this.isFull && !this._isBlocked) {
      if (this.config.onOverflow) {
        this.config.onOverflow(this.stats)
      }
    } else if (this._buffer.length <= this.config.lowWaterMark && this._isBlocked) {
      this._isBlocked = false
      if (this.config.onDrain) {
        this.config.onDrain(this.stats)
      }
    }
  }

  _emitOverflow(info) {
    if (this.config.onOverflow) {
      this.config.onOverflow({ ...this.stats, ...info })
    }
  }

  async _scheduleFlush() {
    if (this._pendingFlush || !this._processor) return

    this._pendingFlush = (async () => {
      try {
        while (!this.isEmpty && this._processor) {
          const batchSize = Math.min(this.config.batchSize ?? 10, this._buffer.length)
          const batch = this._buffer.slice(0, batchSize)
          const items = batch.map(b => b.item)

          try {
            await this._processor(items, batch)
            this._buffer.splice(0, batchSize)
            this._stats.totalProcessed += items.length
          } catch (e) {
            console.error('Backpressure processor error:', e)
            await this._delay(100)
          }

          this._checkWatermark()
        }
      } finally {
        this._pendingFlush = null
      }
    })()

    return this._pendingFlush
  }

  async flush() {
    if (this._processor) {
      if (this._pendingFlush) {
        await this._pendingFlush
      }
      await this._scheduleFlush()
    }
    return this._buffer.length
  }

  clear() {
    const dropped = this._buffer.length
    this._buffer = []
    this._stats.totalDropped += dropped
    this._isBlocked = false
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer)
      this._debounceTimer = null
    }
    return dropped
  }

  async drain() {
    await this.flush()
    return this._stats.totalProcessed
  }

  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  destroy() {
    this.clear()
    this._processor = null
  }
}

export function createBackpressureController(options) {
  return new BackpressureController(options)
}

export class WindowedRateLimiter {
  constructor(windowMs, maxRequests) {
    this.windowMs = windowMs
    this.maxRequests = maxRequests
    this._timestamps = []
  }

  tryAcquire(count = 1) {
    const now = Date.now()
    const windowStart = now - this.windowMs

    this._timestamps = this._timestamps.filter(t => t >= windowStart)

    if (this._timestamps.length + count <= this.maxRequests) {
      for (let i = 0; i < count; i++) {
        this._timestamps.push(now)
      }
      return { allowed: true, remaining: this.maxRequests - this._timestamps.length }
    }

    return {
      allowed: false,
      retryAfter: this._timestamps[0] + this.windowMs - now,
      remaining: 0
    }
  }

  reset() {
    this._timestamps = []
  }

  get remaining() {
    const now = Date.now()
    const windowStart = now - this.windowMs
    this._timestamps = this._timestamps.filter(t => t >= windowStart)
    return Math.max(0, this.maxRequests - this._timestamps.length)
  }
}
