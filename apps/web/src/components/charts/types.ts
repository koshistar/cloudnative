/** 趋势图序列定义 */
export interface TrendSeries {
  name: string
  color: string
  unit: string
  /** 与 times 等长的数值数组，缺失用 null 表示断点 */
  data: Array<number | null>
  /** 是否使用右侧 Y 轴（量纲差异大时使用） */
  yAxisIndex?: number
}
