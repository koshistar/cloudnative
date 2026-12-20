import http from './http'
import type { AlertQuery, AlertView, PageResult } from '@/types'

/** 告警分页列表 */
export function listAlerts(query: AlertQuery = {}): Promise<PageResult<AlertView>> {
  return http.get<PageResult<AlertView>>('/alerts', {
    params: {
      level: query.level || undefined,
      status: query.status || undefined,
      deviceId: query.deviceId || undefined,
      from: query.from || undefined,
      to: query.to || undefined,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20
    }
  })
}

/** 确认告警 */
export function ackAlert(id: string): Promise<AlertView> {
  return http.post<AlertView>(`/alerts/${encodeURIComponent(id)}/ack`)
}
