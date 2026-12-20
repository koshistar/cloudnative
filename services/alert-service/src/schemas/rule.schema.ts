import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";
import { ALERT_LEVELS, METRIC_KEYS, RULE_OPERATORS, type AlertLevel, type MetricKey, type RuleOperator } from "@lab/shared";

export type RuleDocument = HydratedDocument<Rule>;

/** 规则作用域：all=全部设备 / type=按设备类型 / ids=按设备编号 */
@Schema({ _id: false })
export class RuleScope {
  @Prop({ required: true, enum: ["all", "type", "ids"], default: "all" })
  mode: "all" | "type" | "ids";

  @Prop({ default: "" })
  deviceType?: string;

  @Prop({ type: [String], default: [] })
  deviceIds?: string[];
}
export const RuleScopeSchema = SchemaFactory.createForClass(RuleScope);

@Schema({ collection: "rules", timestamps: true })
export class Rule {
  @Prop({ required: true })
  name: string;

  @Prop({ type: RuleScopeSchema, required: true })
  scope: RuleScope;

  @Prop({ required: true, enum: METRIC_KEYS })
  metric: MetricKey;

  @Prop({ required: true, enum: RULE_OPERATORS })
  operator: RuleOperator;

  @Prop({ required: true })
  threshold: number;

  /** 连续超限持续秒数，0 表示立即触发 */
  @Prop({ default: 0 })
  durationSec: number;

  @Prop({ required: true, enum: ALERT_LEVELS, default: "warn" })
  level: AlertLevel;

  /** 抑制窗口：同一规则同一设备在该窗口内不重复新建告警 */
  @Prop({ default: 300 })
  cooldownSec: number;

  @Prop({ default: true })
  enabled: boolean;
}

export const RuleSchema = SchemaFactory.createForClass(Rule);
RuleSchema.index({ enabled: 1, metric: 1 });
