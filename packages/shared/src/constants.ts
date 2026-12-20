/** 指标量程与单位 */
export const METRIC_KEYS = ["temp", "humidity", "co2", "pm25"] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export const METRIC_META: Record<MetricKey, { unit: string; min: number; max: number; label: string }> = {
  temp: { unit: "°C", min: -40, max: 85, label: "温度" },
  humidity: { unit: "%RH", min: 0, max: 100, label: "湿度" },
  co2: { unit: "ppm", min: 0, max: 5000, label: "二氧化碳" },
  pm25: { unit: "µg/m³", min: 0, max: 1000, label: "PM2.5" },
};

export const ROLES = ["admin", "operator", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ALERT_LEVELS = ["info", "warn", "critical"] as const;
export type AlertLevel = (typeof ALERT_LEVELS)[number];

export const ALERT_STATUSES = ["open", "acked", "resolved"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const DEVICE_STATUSES = ["online", "offline", "disabled"] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export const RULE_OPERATORS = ["gt", "gte", "lt", "lte"] as const;
export type RuleOperator = (typeof RULE_OPERATORS)[number];

export const DEVICE_TYPES = ["temp_humidity", "air_quality", "combo"] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

/** 数据保留天数（TTL） */
export const TELEMETRY_TTL_SECONDS = 30 * 24 * 3600;
/** 设备离线判定阈值 */
export const OFFLINE_THRESHOLD_SEC = 60;
