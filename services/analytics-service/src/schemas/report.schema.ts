import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type ReportDocument = HydratedDocument<Report>;

@Schema({ collection: "reports", timestamps: true })
export class Report {
  /** 日报日期 YYYY-MM-DD，唯一 */
  @Prop({ required: true, unique: true })
  date: string;

  @Prop({ required: true })
  title: string;

  /** 大模型生成的正文（Markdown） */
  @Prop({ required: true })
  content: string;

  /** llm = 大模型生成，template = 模板降级 */
  @Prop({ default: "template" })
  source: "llm" | "template";

  @Prop({ default: "" })
  model: string;

  @Prop({ type: Object, default: {} })
  metrics: Record<string, unknown>;
}

export const ReportSchema = SchemaFactory.createForClass(Report);
