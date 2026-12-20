import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";
import { ALERT_LEVELS, ALERT_STATUSES, METRIC_KEYS, RULE_OPERATORS, type AlertLevel, type AlertStatus, type MetricKey, type RuleOperator } from "@lab/shared";

export type AlertDocument = HydratedDocument<Alert>;

/**
 * 告警聚合模型：同一规则 + 同一设备 + 未恢复的告警只保留一条，
 * 后续每次命中只累加 count / 刷新 lastAt，避免刷屏。恢复后再次触发才新建。
 */
@Schema({ collection: "alerts", timestamps: true })
export class Alert {
  @Prop({ required: true, index: true })
  deviceId: string;

  @Prop({ required: true })
  ruleId: string;

  @Prop({ required: true })
  ruleName: string;

  @Prop({ required: true, enum: METRIC_KEYS })
  metric: MetricKey;

  @Prop({ required: true, enum: RULE_OPERATORS })
  operator: RuleOperator;

  @Prop({ required: true })
  threshold: number;

  @Prop({ required: true })
  value: number;

  @Prop({ required: true, enum: ALERT_LEVELS })
  level: AlertLevel;

  @Prop({ required: true, enum: ALERT_STATUSES, default: "open" })
  status: AlertStatus;

  @Prop({ type: Date, required: true })
  firstAt: Date;

  @Prop({ type: Date, required: true })
  lastAt: Date;

  @Prop({ default: 1 })
  count: number;

  @Prop({ default: "" })
  ackedBy: string;

  @Prop({ type: Date })
  ackedAt?: Date;

  @Prop({ type: Date })
  resolvedAt?: Date;

  @Prop({ default: "" })
  traceId: string;
}

export const AlertSchema = SchemaFactory.createForClass(Alert);
// 未恢复告警的唯一键：并发判定时靠唯一索引兜底，避免重复建单
AlertSchema.index(
  { ruleId: 1, deviceId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "open" }, name: "uk_open_alert" },
);
AlertSchema.index({ status: 1, lastAt: -1 });
AlertSchema.index({ deviceId: 1, lastAt: -1 });
