import http from './http'
import type { MetricKey, StatsOverview, StatsTrendItem } from '@/types'

/** 总览 KPI */
export function getOverview(silent = false): Promise<StatsOverview> {
  return http.get<StatsOverview>('/stats/overview', { silent })
}

/** 多设备趋势 */
export function getTrend(params: {
  metric: MetricKey
  deviceIds: string[]
  hours: number
}): Promise<StatsTrendItem[]> {
  return http.get<StatsTrendItem[]>('/stats/trend', {
    params: {
      metric: params.metric,
      deviceIds: params.deviceIds.join(','),
      hours: params.hours
    }
  })
}
