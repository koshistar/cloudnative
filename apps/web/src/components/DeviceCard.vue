<template>
  <div class="device-card" :class="[device.status, { active }]" @click="$emit('select')">
    <div class="head">
      <div class="name" :title="device.name">{{ device.name }}</div>
      <span class="status-dot" :class="device.status"></span>
    </div>

    <div class="code mono">{{ device.code }}</div>

    <div class="metrics">
      <div v-for="m in visibleMetrics" :key="m.key" class="metric">
        <span class="metric-label">{{ m.label }}</span>
        <span class="metric-value" :style="{ color: m.color }">
          {{ m.text }}<i class="unit">{{ m.unit }}</i>
        </span>
      </div>
      <div v-if="visibleMetrics.length === 0" class="metric empty">暂无遥测数据</div>
    </div>

    <div class="foot">
      <span class="loc">{{ locationText }}</span>
      <span class="ts">{{ lastText }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { METRIC_META, METRIC_KEYS, type DeviceView, type Metrics, type MetricKey } from '@/types'
import { formatTime } from '@/utils/format'

const props = withDefaults(
  defineProps<{
    device: DeviceView
    metrics?: Metrics
    ts?: string
    active?: boolean
  }>(),
  { metrics: () => ({}), ts: '', active: false }
)

defineEmits<{ select: [] }>()

/** 该设备类型应展示的指标 */
function metricsForType(type: DeviceView['type']): MetricKey[] {
  if (type === 'temp_humidity') return ['temp', 'humidity']
  if (type === 'air_quality') return ['co2', 'pm25']
  return METRIC_KEYS
}

/** 只展示有值的指标 */
const visibleMetrics = computed(() => {
  return metricsForType(props.device.type)
    .filter((key) => props.metrics[key] !== undefined && props.metrics[key] !== null)
    .map((key) => {
      const meta = METRIC_META[key]
      const raw = props.metrics[key] as number
      return {
        key,
        label: meta.label,
        unit: meta.unit,
        color: meta.color,
        text: raw.toFixed(meta.precision)
      }
    })
})

const locationText = computed(() => {
  const { building, floor, room } = props.device.location
  return [building, floor !== undefined && floor !== null ? `${floor}F` : '', room]
    .filter(Boolean)
    .join(' · ') || '未设置位置'
})

const lastText = computed(() => {
  if (props.device.status === 'disabled') return '已停用'
  if (!props.ts) return '暂无上报'
  return formatTime(props.ts)
})
</script>

<style scoped>
.device-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--radius);
  border: 1px solid var(--border-soft);
  background: linear-gradient(155deg, rgba(22, 35, 58, 0.9), rgba(13, 22, 38, 0.86));
  cursor: pointer;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
  position: relative;
  overflow: hidden;
}

.device-card::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.device-card:hover {
  transform: translateY(-2px);
  border-color: var(--border-strong);
  box-shadow: 0 8px 24px rgba(3, 10, 22, 0.55);
}

.device-card.active {
  border-color: rgba(56, 189, 248, 0.6);
  box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.35), 0 0 22px rgba(56, 189, 248, 0.18);
}

.device-card.offline {
  opacity: 0.78;
}

.device-card.disabled {
  opacity: 0.55;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.status-dot.online {
  background: var(--success);
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.16);
}

.status-dot.offline {
  background: var(--danger);
  box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.14);
}

.status-dot.disabled {
  background: var(--text-dim);
}

.code {
  font-size: 11px;
  color: var(--text-dim);
  letter-spacing: 0.04em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 10px;
  margin-top: 2px;
}

.metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.metric.empty {
  grid-column: 1 / -1;
  color: var(--text-dim);
  font-size: 12px;
}

.metric-label {
  font-size: 10.5px;
  color: var(--text-dim);
  letter-spacing: 0.03em;
}

.metric-value {
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 650;
  line-height: 1.15;
}

.metric-value .unit {
  margin-left: 2px;
  font-size: 10px;
  font-style: normal;
  font-weight: 400;
  color: var(--text-dim);
}

.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  padding-top: 7px;
  border-top: 1px dashed rgba(120, 160, 220, 0.14);
  font-size: 11px;
  color: var(--text-dim);
}

.loc {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
