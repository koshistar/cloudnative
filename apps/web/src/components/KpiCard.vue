<template>
  <div class="kpi-card" :class="tone">
    <div class="kpi-top">
      <span class="kpi-label">{{ label }}</span>
      <el-icon class="kpi-icon"><component :is="icon" /></el-icon>
    </div>
    <div class="kpi-value-row">
      <span class="kpi-value">{{ display }}</span>
      <span v-if="unit" class="kpi-unit">{{ unit }}</span>
    </div>
    <div class="kpi-foot">{{ hint }}</div>
    <div class="kpi-glow"></div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    value: number | string | null | undefined
    unit?: string
    precision?: number
    hint?: string
    icon?: string
    /** 色调：default / success / warning / danger / brand */
    tone?: 'default' | 'success' | 'warning' | 'danger' | 'brand'
  }>(),
  { unit: '', precision: 0, hint: '', icon: 'DataLine', tone: 'default' }
)

const display = computed(() => {
  if (props.value === null || props.value === undefined || props.value === '') return '--'
  if (typeof props.value === 'number') return props.value.toFixed(props.precision)
  return props.value
})
</script>

<style scoped>
.kpi-card {
  position: relative;
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-soft);
  background: linear-gradient(150deg, rgba(24, 38, 62, 0.95), rgba(12, 20, 35, 0.92));
  overflow: hidden;
  isolation: isolate;
}

.kpi-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--accent, var(--brand));
  opacity: 0.85;
}

.kpi-card.brand {
  --accent: #38bdf8;
}
.kpi-card.success {
  --accent: #34d399;
}
.kpi-card.warning {
  --accent: #fbbf24;
}
.kpi-card.danger {
  --accent: #f87171;
}
.kpi-card.default {
  --accent: #a78bfa;
}

.kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kpi-label {
  font-size: 12.5px;
  color: var(--text-sub);
  letter-spacing: 0.04em;
}

.kpi-icon {
  font-size: 16px;
  color: var(--accent, var(--brand));
  opacity: 0.85;
}

.kpi-value-row {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin-top: 8px;
}

.kpi-value {
  font-family: var(--font-mono);
  font-size: 30px;
  font-weight: 700;
  line-height: 1.05;
  color: var(--text-main);
  text-shadow: 0 0 18px rgba(56, 189, 248, 0.18);
}

.kpi-unit {
  font-size: 12px;
  color: var(--text-dim);
}

.kpi-foot {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--text-dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.kpi-glow {
  position: absolute;
  right: -30px;
  top: -40px;
  width: 110px;
  height: 110px;
  border-radius: 50%;
  background: radial-gradient(circle, var(--accent, #38bdf8) 0%, transparent 68%);
  opacity: 0.14;
  z-index: -1;
}
</style>
