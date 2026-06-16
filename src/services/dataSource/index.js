import { DataSourceType, StreamEventType, StreamEvent, DataSourceError } from './types.js'
import { RestDataSourceAdapter } from './restAdapter.js'
import { SseDataSourceAdapter } from './sseAdapter.js'
import { GrpcDataSourceAdapter } from './grpcAdapter.js'

export function createDataSource(type = DataSourceType.REST, config = {}) {
  switch (type) {
    case DataSourceType.REST:
      return new RestDataSourceAdapter(config)
    case DataSourceType.SSE:
      return new SseDataSourceAdapter(config)
    case DataSourceType.GRPC:
      return new GrpcDataSourceAdapter(config)
    default:
      throw new DataSourceError(`Unknown data source type: ${type}`, { code: 'UNKNOWN_TYPE', retryable: false })
  }
}

export {
  DataSourceType,
  StreamEventType,
  StreamEvent,
  DataSourceError,
  RestDataSourceAdapter,
  SseDataSourceAdapter,
  GrpcDataSourceAdapter
}
