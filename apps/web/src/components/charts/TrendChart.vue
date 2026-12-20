<template>
  <div ref="elRef" class="trend-chart" :style="{ height }"></div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { echarts, type EChartsInstance } from '@/plugins/echarts'
import type { TrendSeries } from './types'

const props = withDefaults(
  defineProps<{
    times: string[]
    series: TrendSeries[]
    height?: string
    /** 第二 Y 轴名称（CO₂ 等量纲不同的指标） */
    secondaryAxisName?: string
  }>(),
  { height: '100%', secondaryAxisName: '' }
)

const elRef = ref<HTMLDivElement | null>(null)
const chart = shallowRef<EChartsInstance | null>(null)
let observer: ResizeObserver | null = null

/** 组装 ECharts option */
function buildOption(): echarts.EChartsCoreOption {
  const hasSecondary = props.series.some((s) => s.yAxisIndex === 1)
  return {
    backgroundColor: 'transparent',
    grid: { left: 52, right: hasSecondary ? 58 : 24, top: 38, bottom: 34 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(11, 18, 32, 0.94)',
      borderColor: 'rgba(120, 160, 220, 0.28)',
      textStyle: { color: '#e6eefc', fontSize: 12 },
      axisPointer: { type: 'line', lineStyle: { color: 'rgba(56,189,248,0.55)' } }
    },
    legend: {
      top: 4,
      left: 'center',
      itemWidth: 10,
      itemHeight: 10,
      icon: 'roundRect',
      textStyle: { color: '#9fb2cc', fontSize: 12 }
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: props.times,
      axisLine: { lineStyle: { color: 'rgba(120,160,220,0.24)' } },
      axisTick: { show: false },
      axisLabel: { color: '#6b8098', fontSize: 11, hideOverlap: true }
    },
    yAxis: [
      {
        type: 'value',
        name: '温湿度',
        nameTextStyle: { color: '#6b8098', fontSize: 11, padding: [0, 0, 0, -28] },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: 'rgba(120,160,220,0.12)', type: 'dashed' } },
        axisLabel: { color: '#6b8098', fontSize: 11 }
      },
      {
        type: 'value',
        name: props.secondaryAxisName,
        show: hasSecondary,
        nameTextStyle: { color: '#6b8098', fontSize: 11, padding: [0, -28, 0, 0] },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: '#6b8098', fontSize: 11 }
      }
    ],
    series: props.series.map((s) => ({
      name: `${s.name} (${s.unit})`,
      type: 'line',
      smooth: true,
      showSymbol: props.times.length < 12,
      symbolSize: 6,
      yAxisIndex: s.yAxisIndex ?? 0,
      connectNulls: true,
      lineStyle: { width: 2, color: s.color },
      itemStyle: { color: s.color },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: `${s.color}38` },
            { offset: 1, color: `${s.color}00` }
          ]
        }
      },
      data: s.data
    }))
  }
}

function render(): void {
  if (!chart.value) return
  chart.value.setOption(buildOption(), true)
}

onMounted(() => {
  if (!elRef.value) return
  chart.value = echarts.init(elRef.value, undefined, { renderer: 'canvas' })
  render()
  observer = new ResizeObserver(() => chart.value?.resize())
  observer.observe(elRef.value)
})

watch(() => [props.times, props.series], render, { deep: true })

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  // 必须释放 ECharts 实例，避免内存泄漏
  chart.value?.dispose()
  chart.value = null
})
</script>

<style scoped>
.trend-chart {
  width: 100%;
  min-height: 200px;
}
</style>
