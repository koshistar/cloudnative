import http from './http'
import type {
  CreateDeviceDto,
  DeviceQuery,
  DeviceView,
  PageResult,
  UpdateDeviceDto
} from '@/types'

/** 设备分页列表 */
export function listDevices(query: DeviceQuery = {}): Promise<PageResult<DeviceView>> {
  return http.get<PageResult<DeviceView>>('/devices', {
    params: {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      status: query.status || undefined,
      keyword: query.keyword || undefined
    }
  })
}

/** 告警筛选和规则范围都需要完整的设备选项，每页最多 100 台。 */
export async function listDeviceOptions(): Promise<DeviceView[]> {
  const { items, total } = await listDevices({ page: 1, pageSize: 100 })
  for (let page = 2; (page - 1) * 100 < total; page++) {
    const next = await listDevices({ page, pageSize: 100 })
    items.push(...next.items)
  }
  return items
}

/** 新建设备（返回一次性明文 apiKey） */
export function createDevice(payload: CreateDeviceDto): Promise<{ device: DeviceView; apiKey: string }> {
  return http.post<{ device: DeviceView; apiKey: string }>('/devices', payload)
}

/** 设备详情 */
export function getDevice(code: string): Promise<DeviceView> {
  return http.get<DeviceView>(`/devices/${encodeURIComponent(code)}`)
}

/** 更新设备 */
export function updateDevice(code: string, payload: UpdateDeviceDto): Promise<DeviceView> {
  return http.patch<DeviceView>(`/devices/${encodeURIComponent(code)}`, payload)
}

/** 轮换设备密钥 */
export function rotateDeviceKey(code: string): Promise<{ apiKey: string }> {
  return http.post<{ apiKey: string }>(`/devices/${encodeURIComponent(code)}/rotate-key`)
}

/** 删除设备 */
export function deleteDevice(code: string): Promise<{ ok: true }> {
  return http.delete<{ ok: true }>(`/devices/${encodeURIComponent(code)}`)
}
