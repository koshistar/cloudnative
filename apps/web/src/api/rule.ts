import http from './http'
import type { CreateRuleDto, RuleView, UpdateRuleDto } from '@/types'

/** 规则列表（非分页） */
export function listRules(): Promise<RuleView[]> {
  return http.get<RuleView[]>('/rules')
}

/** 新建规则 */
export function createRule(payload: CreateRuleDto): Promise<RuleView> {
  return http.post<RuleView>('/rules', payload)
}

/** 更新规则 */
export function updateRule(id: string, payload: UpdateRuleDto): Promise<RuleView> {
  return http.patch<RuleView>(`/rules/${encodeURIComponent(id)}`, payload)
}

/** 删除规则 */
export function deleteRule(id: string): Promise<{ ok: true }> {
  return http.delete<{ ok: true }>(`/rules/${encodeURIComponent(id)}`)
}
