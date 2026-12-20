<template>
  <div class="channel-badge" :class="store.channel" :title="tooltip">
    <span class="dot" :class="{ pulse: store.channel === 'ws' }"></span>
    <span class="label">{{ store.channelLabel }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRealtimeStore } from '@/stores/realtime'

const store = useRealtimeStore()

const tooltip = computed(() => {
  if (store.channel === 'ws') {
    return 'WebSocket 实时推送已连接（每 25 秒心跳）'
  }
  if (store.channel === 'polling') {
    return `WebSocket 连续失败 ${store.failures} 次，已降级为 5 秒轮询 /telemetry/latest`
  }
  if (store.channel === 'connecting') return '正在建立实时连接…'
  return '数据通道未启动'
})
</script>

<style scoped>
.channel-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border-soft);
  background: rgba(10, 18, 31, 0.6);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--text-sub);
  white-space: nowrap;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-dim);
}

.channel-badge.ws {
  color: var(--success);
  border-color: rgba(52, 211, 153, 0.4);
  background: rgba(52, 211, 153, 0.1);
}
.channel-badge.ws .dot {
  background: var(--success);
}
.dot.pulse {
  animation: channel-pulse 1.8s ease-out infinite;
}

.channel-badge.polling {
  color: var(--warning);
  border-color: rgba(251, 191, 36, 0.4);
  background: rgba(251, 191, 36, 0.1);
}
.channel-badge.polling .dot {
  background: var(--warning);
  animation: channel-blink 1.1s ease-in-out infinite;
}

.channel-badge.connecting {
  color: var(--brand);
  border-color: rgba(56, 189, 248, 0.35);
}
.channel-badge.connecting .dot {
  background: var(--brand);
}

@keyframes channel-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.55);
  }
  70% {
    box-shadow: 0 0 0 6px rgba(52, 211, 153, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0);
  }
}

@keyframes channel-blink {
  50% {
    opacity: 0.25;
  }
}
</style>
