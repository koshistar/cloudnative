import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type HourlyRollupDocument = HydratedDocument<HourlyRollup>;

/** 小时级预聚合：小时窗口内的 sum/count/min/max，用于秒开大屏与长周期报表 */
@Schema({ collection: "telemetry_hourly", timestamps: true })
export class HourlyRollup {
  @Prop({ required: true, index: true })
  deviceId: string;

  @Prop({ type: Date, required: true })
  hour: Date;

  /**
   * 各指标聚合值。
   * 注意：必须显式声明，否则 Mongoose 严格模式会把 $inc/$min/$max 里的未知路径直接丢弃。
   */
  @Prop({ type: Object, default: {} })
  stats: Record<string, { sum: number; count: number; min: number; max: number }>;

  /** 采样计数，__all 为总条数；同样必须显式声明，否则 samples24h 恒为 0 */
  @Prop({ type: Object, default: {} })
  counts: Record<string, number>;
}

export const HourlyRollupSchema = SchemaFactory.createForClass(HourlyRollup);
HourlyRollupSchema.index({ deviceId: 1, hour: -1 }, { unique: true });
