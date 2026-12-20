/** RabbitMQ 拓扑常量：禁止在业务代码里手写字符串 */
export const EXCHANGES = {
  TELEMETRY: "lab.telemetry",
  ALERTS: "lab.alerts",
  EVENTS: "lab.events",
  DLX: "lab.dlx",
} as const;

export const QUEUES = {
  ALERT_EVAL: "q.alert.eval",
  ALERT_EVAL_DLQ: "q.alert.eval.dlq",
  NOTIFY: "q.notify",
  ANALYTICS_ROLLUP: "q.analytics.rollup",
  WS_EVENTS: "q.ws.events",
} as const;

export const ROUTING_KEYS = {
  TELEMETRY_INGESTED: "telemetry.ingested",
  TELEMETRY_ALL: "telemetry.#",
  ALERT_CREATED: "alert.created",
  ALERT_ACKED: "alert.acked",
  ALERT_ALL: "alert.#",
  DLQ_ALERT_EVAL: "dlq.alert.eval",
  DEVICE_STATUS: "device.status",
  EVENTS_ALL: "#",
} as const;

/** 消息信封：eventId 全链路复用，schemaVersion 必带 */
export interface MessageEnvelope<T> {
  schemaVersion: 1;
  eventId: string;
  occurredAt: string;
  traceId?: string;
  payload: T;
}
