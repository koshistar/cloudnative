import http from './http'
import type { DailyReport } from '@/types'

/** 生成日报（LLM 可能较慢，单独放宽超时） */
export function generateDailyReport(date?: string): Promise<DailyReport> {
  return http.post<DailyReport>('/reports/daily', {}, { params: { date }, timeout: 60000 })
}

/** 最近日报列表 */
export type ReportSummary = Omit<DailyReport, 'markdown'>

export function listReports(limit = 10): Promise<ReportSummary[]> {
  return http.get<ReportSummary[]>('/reports', { params: { limit } })
}

export function getReport(date: string): Promise<DailyReport | null> {
  return http.get<DailyReport | null>(`/reports/${encodeURIComponent(date)}`)
}
