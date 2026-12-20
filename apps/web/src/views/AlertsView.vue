<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2>告警中心</h2>
        <div class="sub">按级别、状态、设备与时间范围检索告警并执行确认</div>
      </div>
      <div class="toolbar">
        <el-button :icon="Refresh" @click="reload()">刷新</el-button>
        <el-button :icon="BellFilled" @click="ackAllOpen" :disabled="openOnPage === 0">
          确认本页全部 ({{ openOnPage }})
        </el-button>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="panel filter-panel">
      <el-select v-model="query.level" placeholder="全部级别" clearable style="width: 130px" @change="reload(1)">
        <el-option label="提示" value="info" />
        <el-option label="警告" value="warn" />
        <el-option label="严重" value="critical" />
      </el-select>

      <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px" @change="reload(1)">
        <el-option label="未确认" value="open" />
        <el-option label="已确认" value="acked" />
        <el-option label="已恢复" value="resolved" />
      </el-select>

      <el-select
        v-model="query.deviceId"
        placeholder="全部设备"
        clearable
        filterable
        style="width: 200px"
        @change="reload(1)"
      >
        <el-option v-for="d in devices" :key="d.id" :label="`${d.name}（${d.code}）`" :value="d.code" />
      </el-select>

      <el-date-picker
        v-model="dateRange"
        type="datetimerange"
        range-separator="至"
        start-placeholder="开始时间"
        end-placeholder="结束时间"
        style="width: 380px"
        @change="reload(1)"
      />

      <el-button :icon="Search" type="primary" plain @click="reload(1)">查询</el-button>
      <el-button :icon="RefreshLeft" @click="resetFilter">重置</el-button>
    </div>

    <div class="panel table-panel">
      <el-table
        v-loading="loading"
        :data="rows"
        :row-class-name="rowClassName"
        style="width: 100%"
      >
        <el-table-column label="级别" width="96">
          <template #default="{ row }">
            <el-tag :type="levelTagType(row.level)" size="small" effect="dark" round>
              {{ ALERT_LEVEL_LABEL[row.level as AlertLevel] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="设备" min-width="160">
          <template #default="{ row }">
            <div class="device-cell">
              <span>{{ deviceName(row.deviceId) }}</span>
              <span class="mono text-dim">{{ deviceCode(row.deviceId) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="规则" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <span>{{ row.ruleName || row.ruleId || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="指标 / 数值" width="170">
          <template #default="{ row }">
            <span class="metric-name">{{ METRIC_META[row.metric as MetricKey]?.label ?? row.metric }}</span>
            <span class="metric-value mono" :style="{ color: METRIC_META[row.metric as MetricKey]?.color }">
              {{ formatMetric(row.metric as MetricKey, row.value) }}
            </span>
            <span class="text-dim mono threshold">{{ operatorText(row.operator) }}{{ row.threshold }}</span>
          </template>
        </el-table-column>
        <el-table-column label="触发次数" width="92" align="center">
          <template #default="{ row }">
            <span class="mono">{{ row.count }}</span>
          </template>
        </el-table-column>
        <el-table-column label="首次 / 最近" width="180">
          <template #default="{ row }">
            <div class="time-cell">
              <span>{{ formatDateTime(row.firstAt) }}</span>
              <span class="text-dim">{{ fromNow(row.lastAt) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <div class="status-cell">
              <span>{{ ALERT_STATUS_LABEL[row.status as AlertStatus] }}</span>
              <span v-if="row.ackedBy" class="text-dim by">by {{ row.ackedBy }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button
              link
              type="primary"
              size="small"
              :disabled="row.status !== 'open'"
              :loading="ackingId === row.id"
              @click="handleAck(row)"
            >
              确认
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="没有符合条件的告警" :image-size="80" />
        </template>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next"
          background
          @current-change="reload()"
          @size-change="reload(1)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { BellFilled, Refresh, RefreshLeft, Search } from '@element-plus/icons-vue'
import { alertApi, deviceApi } from '@/api'
import {
  ALERT_LEVEL_LABEL,
  ALERT_STATUS_LABEL,
  METRIC_META,
  type AlertLevel,
  type AlertQuery,
  type AlertStatus,
  type AlertView,
  type DeviceView,
  type MetricKey
} from '@/types'
import { formatDateTime, fromNow } from '@/utils/format'

const loading = ref(false)
const rows = ref<AlertView[]>([])
const total = ref(0)
const devices = ref<DeviceView[]>([])
const ackingId = ref('')

const dateRange = ref<[Date, Date] | null>(null)

const query = reactive({
  level: '' as AlertLevel | '',
  status: '' as AlertStatus | '',
  deviceId: '',
  page: 1,
  pageSize: 20
})

const openOnPage = computed(() => rows.value.filter((a) => a.status === 'open').length)

const deviceMap = computed<Record<string, DeviceView>>(() => {
  const map: Record<string, DeviceView> = {}
  for (const d of devices.value) {
    map[d.id] = d
    // 告警文档里的 deviceId 是设备 code（见 device-service 的 alerts 写入），两套键都建上
    map[d.code] = d
  }
  return map
})

function deviceName(id: string): string {
  return deviceMap.value[id]?.name ?? id
}

function deviceCode(id: string): string {
  return deviceMap.value[id]?.code ?? ''
}

function levelTagType(level: AlertLevel): 'info' | 'warning' | 'danger' {
  if (level === 'critical') return 'danger'
  if (level === 'warn') return 'warning'
  return 'info'
}

/** critical 行红色、warn 行橙色 */
function rowClassName({ row }: { row: AlertView }): string {
  if (row.level === 'critical') return 'row-critical'
  if (row.level === 'warn') return 'row-warn'
  return ''
}

function operatorText(op: string): string {
  const map: Record<string, string> = { gt: '>', gte: '≥', lt: '<', lte: '≤' }
  return map[op] ?? op
}

function formatMetric(metric: MetricKey, value: number): string {
  const meta = METRIC_META[metric]
  if (!meta) return String(value)
  return `${value.toFixed(meta.precision)} ${meta.unit}`
}

async function loadDevices(): Promise<void> {
  try {
    devices.value = await deviceApi.listDeviceOptions()
  } catch {
    devices.value = []
  }
}

async function reload(page?: number): Promise<void> {
  if (typeof page === 'number') query.page = page
  loading.value = true
  try {
    const params: AlertQuery = {
      level: query.level,
      status: query.status,
      deviceId: query.deviceId || undefined,
      page: query.page,
      pageSize: query.pageSize
    }
    if (dateRange.value) {
      params.from = dateRange.value[0].toISOString()
      params.to = dateRange.value[1].toISOString()
    }
    const res = await alertApi.listAlerts(params)
    rows.value = res.items
    total.value = res.total
  } catch {
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function resetFilter(): void {
  query.level = ''
  query.status = ''
  query.deviceId = ''
  query.page = 1
  dateRange.value = null
  void reload(1)
}

async function handleAck(row: AlertView): Promise<void> {
  ackingId.value = row.id
  try {
    await alertApi.ackAlert(row.id)
    ElMessage.success('告警已确认')
    await reload()
  } catch {
    // 统一提示
  } finally {
    ackingId.value = ''
  }
}

async function ackAllOpen(): Promise<void> {
  const targets = rows.value.filter((a) => a.status === 'open')
  if (targets.length === 0) return
  try {
    await ElMessageBox.confirm(`确定确认本页 ${targets.length} 条未确认告警吗？`, '批量确认', {
      confirmButtonText: '确认',
      cancelButtonText: '取消',
      type: 'warning'
    })
  } catch {
    return
  }
  let ok = 0
  for (const item of targets) {
    try {
      await alertApi.ackAlert(item.id)
      ok += 1
    } catch {
      // 单条失败不影响其他
    }
  }
  ElMessage.success(`已确认 ${ok} 条告警`)
  await reload()
}

onMounted(async () => {
  await loadDevices()
  await reload()
})
</script>

<style scoped>
.filter-panel {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 14px;
}

.table-panel {
  padding: 6px 14px 14px;
}

.device-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
}

.device-cell .mono {
  font-size: 11px;
}

.metric-name {
  font-size: 12px;
  color: var(--text-sub);
  margin-right: 6px;
}

.metric-value {
  font-size: 13.5px;
  font-weight: 650;
}

.threshold {
  margin-left: 6px;
  font-size: 11px;
}

.time-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}

.status-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12.5px;
}

.status-cell .by {
  font-size: 10.5px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  padding: 12px 4px 0;
}

/* 行高亮：critical 红、warn 橙 */
:deep(.row-critical) {
  --el-table-tr-bg-color: rgba(248, 113, 113, 0.09);
}

:deep(.row-critical td.el-table__cell:first-child) {
  box-shadow: inset 3px 0 0 rgba(248, 113, 113, 0.85);
}

:deep(.row-warn) {
  --el-table-tr-bg-color: rgba(251, 191, 36, 0.08);
}

:deep(.row-warn td.el-table__cell:first-child) {
  box-shadow: inset 3px 0 0 rgba(251, 191, 36, 0.8);
}

:deep(.row-critical:hover > td.el-table__cell) {
  background: rgba(248, 113, 113, 0.14) !important;
}

:deep(.row-warn:hover > td.el-table__cell) {
  background: rgba(251, 191, 36, 0.12) !important;
}
</style>
