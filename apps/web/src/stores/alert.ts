import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { alertApi } from '@/api'
import type { AlertQuery, AlertView } from '@/types'

/**
 * 告警状态：未确认计数 + 列表
 */
export const useAlertStore = defineStore('alert', () => {
  const items = ref<AlertView[]>([])
  const total = ref(0)
  const page = ref(1)
  const pageSize = ref(20)
  const loading = ref(false)
  /** 未确认告警总数（铃铛角标） */
  const openCount = ref(0)

  const hasUnread = computed(() => openCount.value > 0)

  /** 拉取告警分页列表 */
  async function fetchAlerts(query: AlertQuery = {}): Promise<void> {
    loading.value = true
    try {
      const res = await alertApi.listAlerts(query)
      items.value = res.items
      total.value = res.total
      page.value = res.page
      pageSize.value = res.pageSize
    } finally {
      loading.value = false
    }
  }

  /** 刷新未确认数量（独立于列表筛选） */
  async function refreshOpenCount(): Promise<void> {
    const res = await alertApi.listAlerts({ status: 'open', page: 1, pageSize: 1 })
    openCount.value = res.total
  }

  /** 确认告警：更新本地列表与计数 */
  async function ack(id: string): Promise<AlertView> {
    const updated = await alertApi.ackAlert(id)
    const idx = items.value.findIndex((a) => a.id === id)
    if (idx >= 0) items.value[idx] = updated
    if (updated.status !== 'open') {
      openCount.value = Math.max(0, openCount.value - 1)
    }
    return updated
  }

  /** WebSocket 推送的新告警 */
  function handleAlertCreated(payload: { id: string; deviceId: string; metric: string; level: string; value: number; message?: string }): void {
    openCount.value += 1
    const exists = items.value.some((a) => a.id === payload.id)
    if (!exists && items.value.length < pageSize.value) {
      items.value = [
        {
          id: payload.id,
          ruleId: '',
          deviceId: payload.deviceId,
          metric: payload.metric as AlertView['metric'],
          value: payload.value,
          threshold: 0,
          operator: '',
          level: payload.level as AlertView['level'],
          status: 'open',
          firstAt: new Date().toISOString(),
          lastAt: new Date().toISOString(),
          count: 1
        },
        ...items.value
      ]
    }
  }

  /** WebSocket 推送的告警确认 */
  function handleAlertAcked(id: string, ackedBy?: string): void {
    const target = items.value.find((a) => a.id === id)
    if (target && target.status === 'open') {
      target.status = 'acked'
      target.ackedBy = ackedBy
      target.ackedAt = new Date().toISOString()
    }
    // 确认事件可能来自其他终端，或不在当前分页内。
    void refreshOpenCount().catch(() => undefined)
  }

  return {
    items,
    total,
    page,
    pageSize,
    loading,
    openCount,
    hasUnread,
    fetchAlerts,
    refreshOpenCount,
    ack,
    handleAlertCreated,
    handleAlertAcked
  }
})
