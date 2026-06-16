import { SseDataSourceAdapter } from './sseAdapter.js'
import { DataSourceError } from './types.js'

export class GrpcDataSourceAdapter extends SseDataSourceAdapter {
  constructor(config = {}) {
    super(config)
    this._grpcTransport = config.transport || 'grpc-web-text'
    this._stubs = {}
    this._streamInterceptors = []
  }

  async connect() {
    if (this.connected) return true

    if (this.useMock) {
      return this._connectMockGrpc()
    }
    return this._connectRealGrpc()
  }

  async _connectRealGrpc() {
    throw new DataSourceError(
      'gRPC-web requires @improbable-eng/grpc-web package. ' +
      'Set useMock: true for development, or install the package.',
      { code: 'GRPC_NOT_IMPLEMENTED', retryable: false }
    )
  }

  async _connectMockGrpc() {
    this._connected = true
    this._emit('connected', { type: 'grpc-mock', transport: this._grpcTransport })
    this._startMockStream()
    return true
  }

  async unaryCall(method, requestMessage, options = {}) {
    if (this.useMock) {
      return this._mockUnaryCall(method, requestMessage, options)
    }
    throw new DataSourceError('gRPC unary call not implemented', { code: 'NOT_IMPLEMENTED', retryable: false })
  }

  async _mockUnaryCall(method, requestMessage, options = {}) {
    await this._delay(150 + Math.random() * 250)

    switch (method) {
      case 'experiment.ListExperiments':
        return { code: 0, data: (await this.fetchExperiments()).data }
      case 'experiment.GetExperimentGroups':
        return { code: 0, data: (await this.fetchExperimentGroups(requestMessage.experimentId)).data }
      case 'experiment.GetMetrics':
        return { code: 0, data: (await this.fetchExperimentMetrics(requestMessage.experimentId, requestMessage.filters)).data }
      default:
        throw new DataSourceError(`Unknown gRPC method: ${method}`, { code: 'UNKNOWN_METHOD', retryable: false })
    }
  }

  serverStream(method, requestMessage, options = {}) {
    const stream = {
      on: (event, handler) => {},
      cancel: () => {}
    }

    if (this.useMock) {
      return this._mockServerStream(method, requestMessage, options)
    }

    return stream
  }

  _mockServerStream(method, requestMessage, options = {}) {
    const handlers = new Map()
    let cancelled = false

    const emit = (event, data) => {
      if (cancelled) return
      if (handlers.has(event)) {
        handlers.get(event).forEach(h => {
          try { h(data) } catch (e) { console.error('Stream handler error:', e) }
        })
      }
    }

    const timer = setInterval(() => {
      if (cancelled) return
      const metricId = ['ctr', 'conversion', 'retention'][Math.floor(Math.random() * 3)]
      emit('data', {
        metricId,
        timestamp: Date.now(),
        value: Math.random() * 20 + 10,
        confInterval: [0, 0]
      })
    }, 2000)

    return {
      on(event, handler) {
        if (!handlers.has(event)) handlers.set(event, new Set())
        handlers.get(event).add(handler)
        return this
      },
      cancel() {
        cancelled = true
        clearInterval(timer)
        emit('end', { reason: 'cancelled' })
      }
    }
  }

  addInterceptor(interceptor) {
    this._streamInterceptors.push(interceptor)
  }

  getStub(serviceName) {
    if (!this._stubs[serviceName]) {
      this._stubs[serviceName] = this._createMockStub(serviceName)
    }
    return this._stubs[serviceName]
  }

  _createMockStub(serviceName) {
    return new Proxy({}, {
      get: (_, method) => {
        return (request, options) => this.unaryCall(`${serviceName}.${method}`, request, options)
      }
    })
  }

  async disconnect() {
    Object.values(this._stubs).forEach(stub => {
      if (stub.close) stub.close()
    })
    this._stubs = {}
    return super.disconnect()
  }
}
