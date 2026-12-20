import { Counter, Histogram, Registry, collectDefaultMetrics } from "prom-client";

export const registry = new Registry();
collectDefaultMetrics({ register: registry });

export const httpDuration = new Histogram({
  name: "http_request_duration_seconds",
  help: "HTTP 请求耗时",
  labelNames: ["method", "route", "status"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
});

export const httpTotal = new Counter({
  name: "http_requests_total",
  help: "HTTP 请求计数",
  labelNames: ["method", "route", "status"],
  registers: [registry],
});

export const telemetryIngested = new Counter({
  name: "telemetry_ingested_total",
  help: "遥测上报条数",
  labelNames: ["deviceId"],
  registers: [registry],
});

export const alertCreated = new Counter({
  name: "alert_created_total",
  help: "新建告警数",
  labelNames: ["level", "metric"],
  registers: [registry],
});

export const mqPublish = new Counter({
  name: "mq_publish_total",
  help: "MQ 发布消息数",
  labelNames: ["queue", "result"],
  registers: [registry],
});

export const mqConsume = new Counter({
  name: "mq_consume_total",
  help: "MQ 消费消息数",
  labelNames: ["queue", "result"],
  registers: [registry],
});

export const mqConsumeDuration = new Histogram({
  name: "mq_consume_duration_seconds",
  help: "MQ 消费耗时",
  labelNames: ["queue"],
  buckets: [0.005, 0.01, 0.05, 0.1, 0.5, 1, 5],
  registers: [registry],
});

export const llmCallDuration = new Histogram({
  name: "llm_call_duration_seconds",
  help: "大模型调用耗时",
  labelNames: ["model", "result"],
  buckets: [0.5, 1, 2, 5, 10, 20, 40],
  registers: [registry],
});

export const wsConnections = new Counter({
  name: "ws_connections_total",
  help: "WebSocket 连接累计数",
  registers: [registry],
});

export const wsActive = new Counter({
  name: "ws_messages_sent_total",
  help: "WebSocket 推送消息数",
  labelNames: ["event"],
  registers: [registry],
});
