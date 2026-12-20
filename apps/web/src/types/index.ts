/**
 * 全局业务类型定义（严格对齐后端 API 契约）
 */

/** 用户角色 */
export type Role = 'admin' | 'operator' | 'viewer'

/** 设备状态 */
export type DeviceStatus = 'online' | 'offline' | 'disabled'

/** 设备类型 */
export type DeviceType = 'temp_humidity' | 'air_quality' | 'combo'

/** 指标键 */
export type MetricKey = 'temp' | 'humidity' | 'co2' | 'pm25'

/** 告警级别 */
export type AlertLevel = 'info' | 'warn' | 'critical'

/** 告警状态 */
export type AlertStatus = 'open' | 'acked' | 'resolved'

/** 规则比较运算符 */
export type RuleOperator = 'gt' | 'gte' | 'lt' | 'lte'

/** 规则作用域模式 */
export type RuleScopeMode = 'all' | 'type' | 'ids'

/** 设备位置 */
export interface DeviceLocation {
  building: string
  floor?: number
  room: string
}

/** 设备视图对象 */
export interface DeviceView {
  id: string
  code: string
  name: string
  location: DeviceLocation
  type: DeviceType
  status: DeviceStatus
  tags: string[]
  lastSeenAt?: string
  createdAt: string
}

/** 指标集合（部分字段可选） */
export interface Metrics {
  temp?: number
  humidity?: number
  co2?: number
  pm25?: number
}

/** 最新遥测数据 */
export interface TelemetryLatest {
  deviceId: string
  ts: string
  metrics: Metrics
  status?: DeviceStatus
}

/** 单指标趋势点 */
export interface TelemetryPoint {
  ts: string
  temp?: number
  humidity?: number
  co2?: number
  pm25?: number
}

/** 遥测时序查询结果 */
export interface TelemetrySeries {
  deviceId: string
  interval: string
  points: TelemetryPoint[]
}

/** 规则作用域 */
export interface RuleScope {
  mode: RuleScopeMode
  deviceType?: string
  deviceIds?: string[]
}

/** 规则视图对象 */
export interface RuleView {
  id: string
  name: string
  scope: RuleScope
  metric: MetricKey
  operator: RuleOperator
  threshold: number
  durationSec: number
  level: AlertLevel
  enabled: boolean
  cooldownSec: number
  createdAt: string
  updatedAt: string
}

/** 创建规则请求体 */
export interface CreateRuleDto {
  name: string
  scope: RuleScope
  metric: MetricKey
  operator: RuleOperator
  threshold: number
  durationSec: number
  level: AlertLevel
  enabled?: boolean
  cooldownSec: number
}

/** 更新规则请求体 */
export type UpdateRuleDto = Partial<CreateRuleDto>

/** 告警视图对象 */
export interface AlertView {
  id: string
  ruleId: string
  ruleName?: string
  deviceId: string
  metric: MetricKey
  value: number
  threshold: number
  operator: string
  level: AlertLevel
  status: AlertStatus
  firstAt: string
  lastAt: string
  count: number
  ackedBy?: string
  ackedAt?: string
}

/** 日报对象 */
export interface DailyReport {
  id: string
  date: string
  markdown: string
  model: string
  generatedBy: 'llm' | 'template'
  createdAt: string
}

/** 登录返回的用户信息 */
export interface AuthUser {
  id: string
  username: string
  role: Role
}

/** 登录返回数据 */
export interface LoginResult {
  token: string
  expiresIn: number
  user: AuthUser
}

/** 分页返回结构 */
export interface PageResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

/** 概览统计 */
export interface StatsOverview {
  deviceTotal: number
  deviceOnline: number
  deviceOffline: number
  samples24h: number
  alerts: { open: number; today: number; total: number }
  averages: Record<MetricKey, number | null>
  generatedAt: string
}

/** 趋势查询结果（按设备分组） */
export interface StatsTrendItem {
  deviceId: string
  points: Array<{ ts: string; value: number }>
}

/** 统一响应包 */
export interface ApiEnvelope<T> {
  code: number
  data: T
  traceId?: string
  message?: string
}

/** 设备列表查询参数 */
export interface DeviceQuery {
  page?: number
  pageSize?: number
  status?: DeviceStatus | ''
  keyword?: string
}

/** 告警列表查询参数 */
export interface AlertQuery {
  level?: AlertLevel | ''
  status?: AlertStatus | ''
  deviceId?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

/** 新建设备请求体 */
export interface CreateDeviceDto {
  code: string
  name: string
  location: DeviceLocation
  type: DeviceType
  tags?: string[]
}

/** 更新设备请求体 */
export interface UpdateDeviceDto {
  name?: string
  location?: DeviceLocation
  tags?: string[]
  disabled?: boolean
}

/** 指标元信息：单位、名称、主题色、合理区间 */
export interface MetricMeta {
  key: MetricKey
  label: string
  unit: string
  color: string
  min: number
  max: number
  precision: number
}

/** 各指标元信息表（阈值单位跟随指标变化时使用） */
export const METRIC_META: Record<MetricKey, MetricMeta> = {
  temp: { key: 'temp', label: '温度', unit: '°C', color: '#38bdf8', min: -10, max: 50, precision: 1 },
  humidity: { key: 'humidity', label: '湿度', unit: '%', color: '#34d399', min: 0, max: 100, precision: 1 },
  co2: { key: 'co2', label: 'CO₂', unit: 'ppm', color: '#fbbf24', min: 350, max: 2000, precision: 0 },
  pm25: { key: 'pm25', label: 'PM2.5', unit: 'µg/m³', color: '#f472b6', min: 0, max: 200, precision: 0 }
}

/** 指标顺序（图表与卡片统一使用） */
export const METRIC_KEYS: MetricKey[] = ['temp', 'humidity', 'co2', 'pm25']

/** 设备类型中文名 */
export const DEVICE_TYPE_LABEL: Record<DeviceType, string> = {
  temp_humidity: '温湿度',
  air_quality: '空气质量',
  combo: '综合监测'
}

/** 设备状态中文名 */
export const DEVICE_STATUS_LABEL: Record<DeviceStatus, string> = {
  online: '在线',
  offline: '离线',
  disabled: '已停用'
}

/** 告警级别中文名 */
export const ALERT_LEVEL_LABEL: Record<AlertLevel, string> = {
  info: '提示',
  warn: '警告',
  critical: '严重'
}

/** 告警状态中文名 */
export const ALERT_STATUS_LABEL: Record<AlertStatus, string> = {
  open: '未确认',
  acked: '已确认',
  resolved: '已恢复'
}

/** 规则运算符中文名 */
export const RULE_OPERATOR_LABEL: Record<RuleOperator, string> = {
  gt: '大于 >',
  gte: '大于等于 ≥',
  lt: '小于 <',
  lte: '小于等于 ≤'
}

/** 角色中文名 */
export const ROLE_LABEL: Record<Role, string> = {
  admin: '管理员',
  operator: '操作员',
  viewer: '只读用户'
}
