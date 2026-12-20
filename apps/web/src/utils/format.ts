/** 通用格式化工具 */

/** 补零 */
function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** 时间戳/字符串 -> Date；非法输入返回 null */
export function toDate(input?: string | number | Date | null): Date | null {
  if (input === undefined || input === null || input === '') return null
  const d = input instanceof Date ? input : new Date(input)
  return Number.isNaN(d.getTime()) ? null : d
}

/** 格式化为 YYYY-MM-DD HH:mm:ss */
export function formatDateTime(input?: string | number | Date | null): string {
  const d = toDate(input)
  if (!d) return '--'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** 格式化为 HH:mm */
export function formatTime(input?: string | number | Date | null): string {
  const d = toDate(input)
  if (!d) return '--'
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 格式化为 YYYY-MM-DD */
export function formatDate(input?: string | number | Date | null): string {
  const d = toDate(input)
  if (!d) return '--'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / 日期 */
export function fromNow(input?: string | number | Date | null): string {
  const d = toDate(input)
  if (!d) return '--'
  const diff = Date.now() - d.getTime()
  if (diff < 0) return formatDateTime(d)
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return '刚刚'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} 分钟前`
  const hour = Math.floor(min / 60)
  if (hour < 24) return `${hour} 小时前`
  const day = Math.floor(hour / 24)
  if (day < 30) return `${day} 天前`
  return formatDate(d)
}

/** 数值保留小数位，缺省 '--' */
export function formatNumber(value?: number | null, precision = 1): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '--'
  return value.toFixed(precision)
}

/** 生成最近 N 小时的时间区间（ISO 字符串） */
export function lastHoursRange(hours: number): { from: string; to: string } {
  const to = new Date()
  const from = new Date(to.getTime() - hours * 3600 * 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}
