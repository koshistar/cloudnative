import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { deviceApi, telemetryApi } from '@/api'
import type { DeviceQuery, DeviceView, TelemetryLatest } from '@/types'

/**
 * 设备状态：列表 + 最新遥测值缓存
 */
export const useDeviceStore = defineStore('device', () => {
  /** 设备列表（当前页） */
  const items = ref<DeviceView[]>([])
  const total = ref(0)
  const page = ref(1)
  const pageSize = ref(20)
  const loading = ref(false)
  /** deviceId -> 最新遥测 */
  const latest = ref<Record<string, TelemetryLatest>>({})

  /** code -> 设备 */
  const byCode = computed<Record<string, DeviceView>>(() => {
    const map: Record<string, DeviceView> = {}
    for (const d of items.value) map[d.code] = d
    return map
  })

  /** id -> 设备 */
  const byId = computed<Record<string, DeviceView>>(() => {
    const map: Record<string, DeviceView> = {}
    for (const d of items.value) map[d.id] = d
    return map
  })

  /**
   * 把外部标识统一成设备 id。
   * 后端遥测/告警/状态事件里用的是设备 code（业务编号，见 telemetry.schema 的 deviceId 字段），
   * 而列表与路由用 ObjectId。这里做一次归一，避免大屏按 id 取 latest 时全部落空。
   */
  function resolveId(ref: string): string {
    if (!ref) return ''
    const hit = byId.value[ref] ?? byCode.value[ref]
    return hit ? hit.id : ref
  }

  /** 在线设备数量（列表范围内） */
  const onlineCount = computed(() => items.value.filter((d) => d.status === 'online').length)

  /** 拉取设备分页列表 */
  async function fetchDevices(query: DeviceQuery = {}): Promise<void> {
    loading.value = true
    try {
      const res = await deviceApi.listDevices(query)
      items.value = res.items
      total.value = res.total
      page.value = res.page
      pageSize.value = res.pageSize
    } finally {
      loading.value = false
    }
  }

  /** 拉取指定设备的最新遥测（silent 供轮询使用） */
  async function fetchLatest(deviceIds?: string[], silent = true): Promise<void> {
    const ids = deviceIds ?? items.value.map((d) => d.id)
    if (ids.length === 0) return
    const list = await telemetryApi.getLatestTelemetry(ids, silent)
    for (const item of list) {
      // 接口返回的 deviceId 是设备 code，缓存统一按 id 存放，模板里才能用 d.id 直取
      latest.value[resolveId(item.deviceId)] = { ...item, deviceId: resolveId(item.deviceId) }
    }
  }

  /** 应用 WebSocket 推送的遥测批次 */
  function applyTelemetryBatch(batch: TelemetryLatest[]): void {
    for (const item of batch) {
      const key = resolveId(item.deviceId)
      const prev = latest.value[key]
      latest.value[key] = {
        deviceId: key,
        ts: item.ts ?? prev?.ts ?? new Date().toISOString(),
        metrics: { ...(prev?.metrics ?? {}), ...(item.metrics ?? {}) },
        status: item.status ?? prev?.status ?? 'online'
      }
    }
  }

  /** 更新单台设备状态（device.status 事件） */
  function applyDeviceStatus(deviceId: string, status: DeviceView['status']): void {
    const target = byId.value[resolveId(deviceId)] ?? byCode.value[deviceId]
    if (target) target.status = status
  }

  /** 取某设备最新指标值 */
  function metricsOf(deviceId: string) {
    return latest.value[resolveId(deviceId)]?.metrics ?? {}
  }

  return {
    items,
    total,
    page,
    pageSize,
    loading,
    latest,
    byCode,
    byId,
    onlineCount,
    fetchDevices,
    fetchLatest,
    applyTelemetryBatch,
    applyDeviceStatus,
    metricsOf
  }
})
