import http from './http'
import type { MetricKey, TelemetryLatest, TelemetrySeries } from '@/types'

/** 批量获取最新值 */
export function getLatestTelemetry(deviceIds: string[], silent = false): Promise<TelemetryLatest[]> {
  if (deviceIds.length === 0) return Promise.resolve([])
  return http.get<TelemetryLatest[]>('/telemetry/latest', {
    params: { deviceIds: deviceIds.join(',') },
    silent
  })
}

export interface TelemetryQuery {
  deviceId: string
  from: string
  to: string
  interval?: string
  metrics?: MetricKey[]
}

/** 查询时序数据 */
export function getTelemetrySeries(query: TelemetryQuery): Promise<TelemetrySeries> {
  return http.get<TelemetrySeries>('/telemetry', {
    params: {
      deviceId: query.deviceId,
      from: query.from,
      to: query.to,
      interval: query.interval ?? '5m',
      metrics: (query.metrics ?? ['temp', 'humidity', 'co2']).join(',')
    }
  })
}
