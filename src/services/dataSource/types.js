export const DataSourceType = {
  REST: 'rest',
  GRPC: 'grpc',
  SSE: 'sse'
}

export const StreamEventType = {
  METRIC_UPDATE: 'metric_update',
  EXPERIMENT_STATUS: 'experiment_status',
  TRAFFIC_CHANGE: 'traffic_change',
  ALERT_TRIGGERED: 'alert_triggered',
  ERROR: 'error',
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected'
}

export class StreamEvent {
  constructor(type, payload, timestamp = Date.now()) {
    this.type = type
    this.payload = payload
    this.timestamp = timestamp
    this.id = `evt_${timestamp}_${Math.random().toString(36).slice(2, 9)}`
  }
}

export class DataSourceError extends Error {
  constructor(message, { code = 'UNKNOWN', retryable = true, original = null } = {}) {
    super(message)
    this.name = 'DataSourceError'
    this.code = code
    this.retryable = retryable
    this.original = original
  }
}
