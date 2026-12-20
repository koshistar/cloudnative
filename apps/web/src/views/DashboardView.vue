<template>
  <div class="dashboard">
    <!-- 顶部标题栏 -->
    <header class="dash-header">
      <div class="header-left">
        <h1 class="dash-title">
          <span class="title-mark">🔬</span>
          智慧实验室环境监测平台
        </h1>
        <span class="dash-sub">LAB ENVIRONMENT MONITORING · REAL-TIME</span>
      </div>

      <div class="header-right">
        <ChannelBadge />
        <div class="clock mono">{{ clock }}</div>
        <el-tooltip content="返回管理台" placement="bottom">
          <el-button text circle @click="router.push('/devices')">
            <el-icon><Setting /></el-icon>
          </el-button>
        </el-tooltip>
        <el-badge :value="alertStore.openCount" :hidden="alertStore.openCount === 0" :max="99">
          <button class="bell-btn" :title="`未确认告警 ${alertStore.openCount} 条`" @click="router.push('/alerts')">
            <el-icon><Bell /></el-icon>
          </button>
        </el-badge>
      </div>
    </header>

    <!-- KPI 区 -->
    <section class="kpi-row">
      <KpiCard
        label="设备总数"
        :value="overview?.deviceTotal ?? 0"
        icon="Monitor"
        tone="brand"
        :hint="`在线 ${overview?.deviceOnline ?? 0} · 离线 ${overview?.deviceOffline ?? 0}`"
      />
      <KpiCard
        label="在线设备"
        :value="overview?.deviceOnline ?? 0"
        icon="CircleCheck"
        tone="success"
        :hint="onlineRateText"
      />
      <KpiCard
        label="未确认告警"
        :value="alertStore.openCount"
        icon="Warning"
        tone="danger"
        :hint="`今日累计 ${overview?.alerts.today ?? 0} 条`"
      />
      <KpiCard
        label="CO₂ 均值"
        :value="overview?.averages.co2 ?? null"
        unit="ppm"
        :precision="0"
        icon="Odometer"
        tone="warning"
        :hint="co2Hint"
      />
    </section>

    <!-- 主区域 -->
    <section class="main-grid">
      <div class="panel trend-panel">
        <div class="panel-head">
          <span class="panel-title">{{ rangeHours }} 小时环境趋势</span>
          <div class="panel-tools">
            <el-select
              v-model="activeDeviceId"
              placeholder="选择设备"
              size="small"
              class="device-select"
              :loading="deviceStore.loading"
              @change="loadTrend"
            >
              <el-option
                v-for="d in deviceStore.items"
                :key="d.id"
                :label="`${d.name}（${d.code}）`"
                :value="d.id"
              />
            </el-select>
            <el-radio-group v-model="rangeHours" size="small" @change="loadTrend">
              <el-radio-button :value="6">6h</el-radio-button>
              <el-radio-button :value="24">24h</el-radio-button>
              <el-radio-button :value="72">72h</el-radio-button>
            </el-radio-group>
          </div>
        </div>
        <div v-loading="trendLoading" class="trend-body">
          <TrendChart
            v-if="trend.times.length > 0"
            :times="trend.times"
            :series="trend.series"
            secondary-axis-name="ppm"
            height="100%"
          />
          <el-empty v-else description="暂无趋势数据" :image-size="70" />
        </div>
      </div>

      <div class="panel gauge-panel">
        <div class="panel-head">
          <span class="panel-title">CO₂ 实时浓度</span>
          <span class="live-tag mono">{{ lastUpdateText }}</span>
        </div>
        <div class="gauge-body">
          <Co2Gauge :value="currentCo2" :threshold="co2Threshold" height="100%" />
        </div>
        <div class="gauge-foot">
          <div class="foot-item">
            <span class="foot-label">阈值</span>
            <span class="foot-value" style="color: var(--danger)">{{ co2Threshold }} ppm</span>
          </div>
          <div class="foot-item">
            <span class="foot-label">当前状态</span>
            <el-tag :type="co2TagType" size="small" effect="dark" round>{{ co2StateText }}</el-tag>
          </div>
        </div>
      </div>
    </section>

    <!-- 设备卡片网格 -->
    <section class="panel devices-panel">
      <div class="panel-head">
        <span class="panel-title">设备实时状态</span>
        <span class="panel-hint">点击卡片切换趋势图设备</span>
      </div>
      <div v-loading="deviceStore.loading" class="device-grid">
        <DeviceCard
          v-for="d in deviceStore.items"
          :key="d.id"
          :device="d"
          :metrics="deviceStore.latest[d.id]?.metrics"
          :ts="deviceStore.latest[d.id]?.ts"
          :active="d.id === activeDeviceId"
          @select="selectDevice(d.id)"
        />
        <el-empty v-if="!deviceStore.loading && deviceStore.items.length === 0" description="暂无设备" />
      </div>
    </section>

    <div class="dash-footer">
      <span>数据通道：{{ realtime.channelLabel }}</span>
      <span>·</span>
      <span>统计更新时间：{{ formatDateTime(overview?.generatedAt) }}</span>
      <span>·</span>
      <span>趋势曲线每 60 秒自动刷新</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElNotification } from 'element-plus'
import { Bell, Setting } from '@element-plus/icons-vue'
import ChannelBadge from '@/components/ChannelBadge.vue'
import Co2Gauge from '@/components/charts/Co2Gauge.vue'
import TrendChart from '@/components/charts/TrendChart.vue'
import type { TrendSeries } from '@/components/charts/types'
import DeviceCard from '@/components/DeviceCard.vue'
import KpiCard from '@/components/KpiCard.vue'
import { statsApi, telemetryApi } from '@/api'
import { useAlertStore } from '@/stores/alert'
import { useDeviceStore } from '@/stores/device'
import { useRealtimeStore } from '@/stores/realtime'
import { METRIC_META, type StatsOverview, type TelemetryPoint } from '@/types'
import { formatDateTime, formatTime, lastHoursRange } from '@/utils/format'

const router = useRouter()
const deviceStore = useDeviceStore()
const alertStore = useAlertStore()
const realtime = useRealtimeStore()

const overview = ref<StatsOverview | null>(null)
const clock = ref('')
const rangeHours = ref(24)
const activeDeviceId = ref('')
const trendLoading = ref(false)
const lastUpdateTs = computed(() => deviceStore.latest[activeDeviceId.value]?.ts)

/** 趋势图数据：时间轴 + 三条序列 */
const trend = ref<{ times: string[]; series: TrendSeries[] }>({ times: [], series: [] })

const co2Threshold = 1000

let clockTimer: number | null = null
let trendTimer: number | null = null
let kpiTimer: number | null = null

const currentCo2 = computed<number | null>(() => {
  if (!activeDeviceId.value) return null
  const v = deviceStore.latest[activeDeviceId.value]?.metrics?.co2
  return v === undefined || v === null ? null : v
})

const co2StateText = computed(() => {
  if (currentCo2.value === null) return '无数据'
  if (currentCo2.value >= co2Threshold) return '超标'
  if (currentCo2.value >= co2Threshold * 0.8) return '偏高'
  return '正常'
})

const co2TagType = computed<'success' | 'warning' | 'danger' | 'info'>(() => {
  if (currentCo2.value === null) return 'info'
  if (currentCo2.value >= co2Threshold) return 'danger'
  if (currentCo2.value >= co2Threshold * 0.8) return 'warning'
  return 'success'
})

const onlineRateText = computed(() => {
  const total = overview.value?.deviceTotal ?? 0
  const online = overview.value?.deviceOnline ?? 0
  if (total === 0) return '暂无设备接入'
  return `在线率 ${((online / total) * 100).toFixed(1)}%`
})

const co2Hint = computed(() => {
  const avg = overview.value?.averages.co2
  if (avg === undefined || avg === null) return '暂无统计数据'
  return avg >= co2Threshold ? '已超出舒适区间' : '处于正常区间'
})

const lastUpdateText = computed(() => (lastUpdateTs.value ? formatTime(lastUpdateTs.value) : '--:--'))

/** 时钟 */
function tickClock(): void {
  const now = new Date()
  clock.value = formatDateTime(now)
}

/** 加载 KPI 概览 */
async function loadOverview(): Promise<void> {
  try {
    overview.value = await statsApi.getOverview(true)
    alertStore.openCount = overview.value.alerts.open
  } catch {
    // 静默失败：保留上一次数据
  }
}

/** 加载趋势数据 */
async function loadTrend(): Promise<void> {
  if (!activeDeviceId.value) return
  trendLoading.value = true
  try {
    const { from, to } = lastHoursRange(rangeHours.value)
    const res = await telemetryApi.getTelemetrySeries({
      deviceId: activeDeviceId.value,
      from,
      to,
      interval: rangeHours.value > 24 ? '15m' : '5m',
      metrics: ['temp', 'humidity', 'co2']
    })
    const points: TelemetryPoint[] = res.points ?? []
    const times = points.map((p) => formatTime(p.ts))
    const build = (key: 'temp' | 'humidity' | 'co2', axisIndex: 0 | 1): TrendSeries => {
      const meta = METRIC_META[key]
      return {
        name: meta.label,
        color: meta.color,
        unit: meta.unit,
        yAxisIndex: axisIndex,
        data: points.map((p) => (p[key] === undefined || p[key] === null ? null : Number(p[key])))
      }
    }
    trend.value = {
      times,
      series: [build('temp', 0), build('humidity', 0), build('co2', 1)]
    }
  } catch {
    trend.value = { times: [], series: [] }
  } finally {
    trendLoading.value = false
  }
}

/** 切换主图设备 */
function selectDevice(id: string): void {
  activeDeviceId.value = id
  void loadTrend()
}

/** 页面标题闪烁（收到新告警时） */
let titleTimer: number | null = null
function flashTitle(): void {
  const original = document.title
  let on = false
  if (titleTimer !== null) window.clearInterval(titleTimer)
  titleTimer = window.setInterval(() => {
    on = !on
    document.title = on ? '🔴 新告警 · 智慧实验室' : original
  }, 700)
  window.setTimeout(() => {
    if (titleTimer !== null) {
      window.clearInterval(titleTimer)
      titleTimer = null
    }
    document.title = original
  }, 6000)
}

/** 接收实时告警 */
function handleAlert(payload: { id: string; deviceId: string; metric: string; level: string; value: number; message?: string }): void {
  // 告警事件里的 deviceId 是设备 code，不是 ObjectId
  const trigger = deviceStore.byId[payload.deviceId] ?? deviceStore.byCode[payload.deviceId]
  const levelText = payload.level === 'critical' ? '严重' : payload.level === 'warn' ? '警告' : '提示'
  ElNotification({
    title: `${levelText}告警 · ${trigger?.name ?? payload.deviceId}`,
    message: payload.message ?? `指标 ${payload.metric} 当前值 ${payload.value}`,
    type: 'error',
    duration: 6000,
    position: 'bottom-right',
    customClass: 'alert-notification'
  })
  flashTitle()
  alertStore.refreshOpenCount().catch(() => void 0)
}

async function bootstrap(): Promise<void> {
  await deviceStore.fetchDevices({ page: 1, pageSize: 100 })
  await deviceStore.fetchLatest(undefined, true)

  if (deviceStore.items.length > 0 && !activeDeviceId.value) {
    // 优先选综合监测设备，其次第一台在线设备
    const preferred =
      deviceStore.items.find((d) => d.type === 'combo' && d.status === 'online') ??
      deviceStore.items.find((d) => d.status === 'online') ??
      deviceStore.items[0]
    activeDeviceId.value = preferred.id
  }
  await Promise.all([loadOverview(), loadTrend()])
}

onMounted(async () => {
  tickClock()
  clockTimer = window.setInterval(tickClock, 1000)

  realtime.onAlertCreated(handleAlert)
  realtime.connect()

  await bootstrap()

  // 趋势曲线每 60 秒刷新一次，避免频繁重绘
  trendTimer = window.setInterval(() => {
    void loadTrend()
    void loadOverview()
  }, 60000)

  // KPI 与设备状态每 30 秒兜底刷新
  kpiTimer = window.setInterval(() => {
    void loadOverview()
    if (deviceStore.items.length > 0) void deviceStore.fetchLatest(undefined, true)
  }, 30000)
})

onBeforeUnmount(() => {
  if (clockTimer !== null) window.clearInterval(clockTimer)
  if (trendTimer !== null) window.clearInterval(trendTimer)
  if (kpiTimer !== null) window.clearInterval(kpiTimer)
  if (titleTimer !== null) window.clearInterval(titleTimer)
  document.title = '智慧实验室环境监测平台'
})

</script>

<style scoped>
.dashboard {
  min-height: 100vh;
  padding: 16px 22px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: radial-gradient(1400px 700px at 18% -8%, #142743 0%, #0b1220 58%, #070d18 100%);
}

/* ===== 顶栏 ===== */
.dash-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 18px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-soft);
  background: linear-gradient(100deg, rgba(21, 36, 60, 0.92), rgba(11, 19, 33, 0.86));
  box-shadow: 0 8px 26px rgba(2, 8, 20, 0.45);
  flex-wrap: wrap;
}

.header-left {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dash-title {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.06em;
  background: linear-gradient(92deg, #ffffff 10%, #7dd3fc 58%, #38bdf8 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  white-space: nowrap;
}

.title-mark {
  font-size: 18px;
  -webkit-text-fill-color: initial;
}

.dash-sub {
  font-size: 10.5px;
  letter-spacing: 0.22em;
  color: var(--text-dim);
  padding-left: 2px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.clock {
  font-size: 13px;
  color: var(--text-sub);
  letter-spacing: 0.04em;
  padding: 4px 10px;
  border-radius: 8px;
  background: rgba(10, 18, 31, 0.6);
  border: 1px solid var(--border-soft);
}

.bell-btn {
  position: relative;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid var(--border-soft);
  background: rgba(10, 18, 31, 0.6);
  color: var(--text-sub);
  cursor: pointer;
  transition: color 0.16s ease, border-color 0.16s ease;
  font-size: 15px;
}

.bell-btn:hover {
  color: var(--brand);
  border-color: rgba(56, 189, 248, 0.5);
}

/* ===== KPI ===== */
.kpi-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

/* ===== 主区域 ===== */
.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 2.4fr) minmax(280px, 1fr);
  gap: 14px;
  min-height: 340px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-soft);
  flex-wrap: wrap;
}

.panel-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.device-select {
  width: 210px;
}

.panel-hint {
  font-size: 11.5px;
  color: var(--text-dim);
}

.trend-panel {
  display: flex;
  flex-direction: column;
  min-height: 340px;
}

.trend-body {
  flex: 1;
  min-height: 260px;
  padding: 8px 10px 10px;
  display: flex;
}

.trend-body > * {
  flex: 1;
  min-height: 0;
}

.gauge-panel {
  display: flex;
  flex-direction: column;
}

.gauge-body {
  flex: 1;
  min-height: 200px;
  padding: 4px 12px;
  display: flex;
}

.gauge-body > * {
  flex: 1;
  min-height: 0;
}

.live-tag {
  font-size: 11px;
  color: var(--text-dim);
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(56, 189, 248, 0.08);
  border: 1px solid rgba(56, 189, 248, 0.16);
}

.gauge-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px 14px;
  border-top: 1px solid var(--border-soft);
}

.foot-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.foot-label {
  font-size: 10.5px;
  color: var(--text-dim);
}

.foot-value {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
}

/* ===== 设备网格 ===== */
.devices-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 200px;
}

.device-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 12px;
  padding: 14px 16px;
  overflow-y: auto;
  max-height: 42vh;
}

.dash-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--text-dim);
  padding-top: 2px;
}

:deep(.alert-notification) {
  background: linear-gradient(150deg, rgba(62, 22, 26, 0.97), rgba(30, 12, 16, 0.97)) !important;
  border: 1px solid rgba(248, 113, 113, 0.45) !important;
}

:deep(.alert-notification .el-notification__title) {
  color: #fecaca !important;
}

@media (max-width: 1200px) {
  .kpi-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .main-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 720px) {
  .kpi-row {
    grid-template-columns: minmax(0, 1fr);
  }
  .dash-title {
    font-size: 15px;
  }
}
</style>
