<template>
  <div ref="elRef" class="co2-gauge" :style="{ height }"></div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { echarts, type EChartsInstance } from '@/plugins/echarts'

const props = withDefaults(
  defineProps<{
    /** 当前 CO₂ 值（ppm） */
    value: number | null
    /** 阈值（红区起点，ppm） */
    threshold?: number
    height?: string
  }>(),
  { threshold: 1000, height: '100%' }
)

const elRef = ref<HTMLDivElement | null>(null)
const chart = shallowRef<EChartsInstance | null>(null)
let observer: ResizeObserver | null = null

/** 色带分界与大屏的偏高、超标判定保持一致。 */
const gaugeMax = 2000

function buildOption(): echarts.EChartsCoreOption {
  const val = props.value ?? 0
  const over = props.value !== null && props.value >= props.threshold
  return {
    backgroundColor: 'transparent',
    series: [
      {
        type: 'gauge',
        startAngle: 210,
        endAngle: -30,
        min: 0,
        max: gaugeMax,
        splitNumber: 5,
        radius: '96%',
        center: ['50%', '58%'],
        progress: {
          show: true,
          width: 14,
          roundCap: true,
          itemStyle: { color: over ? '#f87171' : '#38bdf8' }
        },
        axisLine: {
          roundCap: true,
          lineStyle: {
            width: 14,
            color: [
              [props.threshold * 0.8 / gaugeMax, 'rgba(52, 211, 153, 0.35)'],
              [props.threshold / gaugeMax, 'rgba(251, 191, 36, 0.35)'],
              [1, 'rgba(248, 113, 113, 0.35)']
            ]
          }
        },
        pointer: {
          show: props.value !== null,
          width: 4,
          length: '58%',
          itemStyle: { color: over ? '#f87171' : '#e6eefc' }
        },
        anchor: {
          show: true,
          size: 12,
          itemStyle: { color: over ? '#f87171' : '#38bdf8', borderWidth: 3, borderColor: '#0b1220' }
        },
        axisTick: { distance: -18, length: 5, lineStyle: { color: 'rgba(159,178,204,0.5)' } },
        splitLine: { distance: -20, length: 10, lineStyle: { color: 'rgba(159,178,204,0.65)', width: 1.5 } },
        axisLabel: { distance: -6, color: '#6b8098', fontSize: 10 },
        title: {
          offsetCenter: [0, '78%'],
          color: '#9fb2cc',
          fontSize: 12
        },
        detail: {
          valueAnimation: true,
          offsetCenter: [0, '42%'],
          fontSize: 26,
          fontWeight: 700,
          color: over ? '#f87171' : '#e6eefc',
          formatter: (v: number) => props.value === null ? '—' : `${Math.round(v)}`
        },
        data: [{ value: val, name: props.value === null ? '暂无数据 · ppm' : 'ppm' }]
      }
    ]
  }
}

function render(): void {
  chart.value?.setOption(buildOption(), true)
}

onMounted(() => {
  if (!elRef.value) return
  chart.value = echarts.init(elRef.value, undefined, { renderer: 'canvas' })
  render()
  observer = new ResizeObserver(() => chart.value?.resize())
  observer.observe(elRef.value)
})

watch(() => [props.value, props.threshold], render)

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  chart.value?.dispose()
  chart.value = null
})
</script>

<style scoped>
.co2-gauge {
  width: 100%;
  min-height: 180px;
}
</style>
