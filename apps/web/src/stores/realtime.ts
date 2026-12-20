import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getToken } from '@/api/http'
import { useAlertStore } from './alert'
import { useDeviceStore } from './device'
import type { AlertLevel, DeviceStatus, TelemetryLatest } from '@/types'

/** 数据通道状态 */
export type ChannelStatus = 'connecting' | 'ws' | 'polling' | 'closed'

/** WebSocket 事件定义 */
interface WsTelemetryBatch {
  event: 'telemetry.batch'
  data: TelemetryLatest[]
}
interface WsAlertCreated {
  event: 'alert.created'
  data: { id: string; deviceId: string; metric: string; level: AlertLevel; value: number; message?: string }
}
interface WsAlertAcked {
  event: 'alert.acked'
  data: { id: string; ackedBy?: string }
}
interface WsDeviceStatus {
  event: 'device.status'
  data: { deviceId: string; status: DeviceStatus }
}
type WsEvent = WsTelemetryBatch | WsAlertCreated | WsAlertAcked | WsDeviceStatus

/** 最大连续失败次数，超过后降级为轮询 */
const MAX_WS_FAILURES = 3
/** 重连退避下限 / 上限（毫秒） */
const BACKOFF_MIN = 1000
const BACKOFF_MAX = 10000
/** 轮询间隔（毫秒） */
const POLL_INTERVAL = 5000
/** 心跳间隔（毫秒） */
const HEARTBEAT_INTERVAL = 25000
/** 降级后再尝试恢复 WebSocket 的间隔（毫秒） */
const RECOVER_INTERVAL = 60000

/**
 * 实时数据通道：WebSocket（自动重连 + 心跳），失败 3 次降级为 5 秒轮询
 */
export const useRealtimeStore = defineStore('realtime', () => {
  const channel = ref<ChannelStatus>('closed')
  /** 连续失败次数 */
  const failures = ref(0)
  const lastMessageAt = ref<number>(0)
  /** 是否处于降级轮询 */
  const degraded = computed(() => channel.value === 'polling')
  /** 界面上展示的通道文案 */
  const channelLabel = computed(() => {
    switch (channel.value) {
      case 'ws':
        return '实时推送'
      case 'polling':
        return '轮询降级'
      case 'connecting':
        return '连接中'
      default:
        return '未连接'
    }
  })

  let socket: WebSocket | null = null
  let reconnectTimer: number | null = null
  let heartbeatTimer: number | null = null
  let pollTimer: number | null = null
  let recoverTimer: number | null = null
  let manualClosed = false
  /** 告警事件回调（由页面注册，用于弹通知/标题闪烁） */
  let alertHandler: ((payload: WsAlertCreated['data']) => void) | null = null

  function onAlertCreated(fn: (payload: WsAlertCreated['data']) => void): void {
    alertHandler = fn
  }

  /** 组装 WebSocket 地址（走 Vite 代理的 /ws） */
  function buildUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const token = getToken()
    return `${proto}://${window.location.host}/ws?token=${encodeURIComponent(token)}`
  }

  function clearTimers(): void {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer)
      heartbeatTimer = null
    }
    if (pollTimer !== null) {
      window.clearInterval(pollTimer)
      pollTimer = null
    }
    if (recoverTimer !== null) {
      window.clearInterval(recoverTimer)
      recoverTimer = null
    }
  }

  /** 处理收到的 WS 消息 */
  function handleMessage(raw: string): void {
    let payload: WsEvent
    try {
      payload = JSON.parse(raw) as WsEvent
    } catch {
      return
    }
    lastMessageAt.value = Date.now()

    const deviceStore = useDeviceStore()
    const alertStore = useAlertStore()

    switch (payload.event) {
      case 'telemetry.batch': {
        deviceStore.applyTelemetryBatch(payload.data)
        break
      }
      case 'alert.created': {
        alertStore.handleAlertCreated(payload.data)
        alertHandler?.(payload.data)
        break
      }
      case 'alert.acked': {
        alertStore.handleAlertAcked(payload.data.id, payload.data.ackedBy)
        break
      }
      case 'device.status': {
        deviceStore.applyDeviceStatus(payload.data.deviceId, payload.data.status)
        break
      }
      default:
        break
    }
  }

  /** 订阅主题 */
  function sendSubscribe(): void {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ event: 'subscribe', data: { topics: ['telemetry', 'alerts'] } }))
    }
  }

  /** 启动心跳 ping */
  function startHeartbeat(): void {
    if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer)
    heartbeatTimer = window.setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ event: 'ping' }))
      }
    }, HEARTBEAT_INTERVAL)
  }

  /** 降级：5 秒轮询最新值 */
  function startPolling(): void {
    if (pollTimer !== null) return
    channel.value = 'polling'
    const tick = async () => {
      const deviceStore = useDeviceStore()
      try {
        await deviceStore.fetchLatest(undefined, true)
      } catch {
        // 轮询失败静默，等待下一轮
      }
    }
    void tick()
    pollTimer = window.setInterval(() => void tick(), POLL_INTERVAL)
    // 定期尝试恢复 WebSocket
    if (recoverTimer === null) {
      recoverTimer = window.setInterval(() => {
        if (channel.value === 'polling') connect(true)
      }, RECOVER_INTERVAL)
    }
  }

  function stopPolling(): void {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer)
      pollTimer = null
    }
    if (recoverTimer !== null) {
      window.clearInterval(recoverTimer)
      recoverTimer = null
    }
  }

  /** 指数退避重连：1s → 2s → 4s → 8s → 10s 封顶 */
  function scheduleReconnect(): void {
    if (manualClosed) return
    failures.value += 1
    if (failures.value >= MAX_WS_FAILURES) {
      startPolling()
    }
    const delay = Math.min(BACKOFF_MIN * 2 ** (failures.value - 1), BACKOFF_MAX)
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
    reconnectTimer = window.setTimeout(() => connect(true), delay)
  }

  /** 建立连接（isRetry 表示重连尝试） */
  function connect(isRetry = false): void {
    manualClosed = false
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      return
    }
    if (channel.value !== 'polling') channel.value = 'connecting'

    try {
      socket = new WebSocket(buildUrl())
    } catch {
      scheduleReconnect()
      return
    }

    socket.onopen = () => {
      failures.value = 0
      channel.value = 'ws'
      stopPolling()
      sendSubscribe()
      startHeartbeat()
    }

    socket.onmessage = (evt: MessageEvent<string>) => handleMessage(evt.data)

    socket.onerror = () => {
      // onerror 之后必然触发 onclose，重连逻辑统一放在 onclose
    }

    socket.onclose = () => {
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer)
        heartbeatTimer = null
      }
      socket = null
      if (manualClosed) {
        channel.value = 'closed'
        return
      }
      if (isRetry) {
        // 重连失败（此前已是降级态则保持轮询）
        if (channel.value !== 'polling') channel.value = 'connecting'
      }
      scheduleReconnect()
    }
  }

  /** 断开并清理（登出时调用） */
  function disconnect(): void {
    manualClosed = true
    clearTimers()
    if (socket) {
      socket.onclose = null
      socket.close()
      socket = null
    }
    channel.value = 'closed'
    failures.value = 0
  }

  return {
    channel,
    channelLabel,
    degraded,
    failures,
    lastMessageAt,
    connect,
    disconnect,
    onAlertCreated
  }
})
