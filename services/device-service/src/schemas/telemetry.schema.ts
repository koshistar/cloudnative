import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type TelemetryDocument = HydratedDocument<Telemetry>;

/**
 * 遥测原始数据。
 * 选用普通集合而非时序集合：时序集合不支持唯一索引，而 eventId 幂等是硬要求；
 * TTL（ts 字段 30 天）与 deviceId+ts 复合索引由 scripts/init-db.mjs 建立。
 */
@Schema({ collection: "telemetry", timestamps: false, autoIndex: false })
export class Telemetry {
  @Prop({ type: Date, required: true })
  ts: Date;

  @Prop({ required: true })
  deviceId: string;

  @Prop({ type: Object, required: true })
  metrics: { temp?: number; humidity?: number; co2?: number; pm25?: number };

  @Prop({ default: "good" })
  quality: string;

  /** 幂等键，唯一索引 */
  @Prop({ required: true })
  eventId: string;

  @Prop({ type: Date, required: true })
  receivedAt: Date;
}

export const TelemetrySchema = SchemaFactory.createForClass(Telemetry);
