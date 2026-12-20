import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { METRIC_KEYS, METRIC_META } from "@lab/shared";
import { Report, ReportDocument } from "../schemas/report.schema";
import { StatsService } from "../stats/stats.service";
import { callLlm } from "./llm.client";

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @InjectModel(Report.name) private readonly model: Model<ReportDocument>,
    private readonly stats: StatsService,
  ) {}

  /**
   * 对外统一视图：库内字段名为 content/source，对外契约是 markdown/generatedBy。
   * 映射集中在这里，避免每个调用方各写一遍导致前后端字段漂移。
   */
  private toView(doc: any, withBody: boolean) {
    const view: Record<string, unknown> = {
      id: String(doc._id),
      date: doc.date,
      title: doc.title,
      model: doc.model ?? "",
      generatedBy: doc.source === "llm" ? "llm" : "template",
      createdAt: doc.createdAt,
    };
    if (withBody) {
      view.markdown = doc.content ?? "";
      view.metrics = doc.metrics ?? null;
    }
    return view;
  }

  async list(limit = 20) {
    const docs = await this.model.find().sort({ date: -1 }).limit(Math.min(limit, 100)).lean();
    return docs.map((d: any) => this.toView(d, false));
  }

  async get(date: string) {
    const doc = await this.model.findOne({ date }).lean();
    if (!doc) return null;
    return this.toView(doc, true);
  }

  /** 生成日报：数据汇总 -> 大模型润色 -> 失败降级模板；force=true 覆盖已有 */
  async generate(date: string, force = false) {
    const existing = await this.model.findOne({ date }).lean();
    if (existing && !force) return this.get(date);

    const overview: any = await this.stats.overview();
    const ranking: any[] = await this.stats.ranking("co2", 5);
    const trend: any[] = await this.stats.trend("temp", 24);
    const facts = {
      date,
      deviceTotal: overview?.deviceTotal ?? 0,
      deviceOnline: overview?.deviceOnline ?? 0,
      samples24h: overview?.samples24h ?? 0,
      alerts: overview?.alerts ?? {},
      averages: overview?.averages ?? {},
      topCo2: ranking,
      tempTrend: trend.slice(-12),
    };

    // 发往模型的排名只包含顺序和统计量，设备编号仅保留在本地。
    const topCo2 = ranking.map(({ avg, max, min, samples }, i) => ({ rank: i + 1, avg, max, min, samples }));
    const factText = JSON.stringify({ ...facts, topCo2 }, null, 2);
    const system =
      "你是物联网运维分析助手。根据给定的实验室环境监测数据写一份中文运行日报，" +
      "包含：总体运行情况、数据质量、告警分析、重点设备、处置建议五部分，使用 Markdown 小标题，" +
      "控制在 600 字以内，只使用给定数据，不得编造数值。";
    const user = `以下为 ${date} 的监测汇总数据（JSON）：\n${factText}`;

    const llm = await callLlm(system, user);
    const content = llm?.content ?? this.template(date, facts);
    const source = llm?.source ?? "template";
    const title = `${date} 实验室环境监测日报`;

    await this.model.updateOne(
      { date },
      { $set: { date, title, content, source, model: llm?.model ?? "", metrics: facts } },
      { upsert: true },
    );
    this.logger.log(`日报 ${date} 生成完成 source=${source}`);
    return this.get(date);
  }

  /** 模板降级：无 LLM 时按固定结构拼装，保证报告可用 */
  private template(date: string, facts: any): string {
    const avg = facts.averages ?? {};
    const fmt = (k: string) => (avg[k] === null || avg[k] === undefined ? "无数据" : `${avg[k]} ${METRIC_META[k as "temp"].unit}`);
    const lines = [
      `# ${date} 实验室环境监测日报`,
      "",
      "## 一、总体运行情况",
      `- 设备总数 ${facts.deviceTotal} 台，在线 ${facts.deviceOnline} 台，在线率 ${facts.deviceTotal ? Math.round((facts.deviceOnline / facts.deviceTotal) * 100) : 0}%。`,
      `- 24 小时累计采样 ${facts.samples24h} 条。`,
      "",
      "## 二、环境指标均值",
    ];
    for (const k of METRIC_KEYS) lines.push(`- ${METRIC_META[k].label}：${fmt(k)}`);
    lines.push("", "## 三、告警分析");
    lines.push(`- 未处理告警 ${facts.alerts?.open ?? 0} 条；累计 ${facts.alerts?.total ?? 0} 条。`);
    const byLevel = facts.alerts?.byLevel ?? {};
    lines.push(`- 分级：critical ${byLevel.critical ?? 0} / warn ${byLevel.warn ?? 0} / info ${byLevel.info ?? 0}。`);
    lines.push("", "## 四、重点关注设备（CO₂ 均值前 5）");
    if (facts.topCo2?.length) {
      for (const r of facts.topCo2) lines.push(`- ${r.deviceId}：均值 ${r.avg} ppm，峰值 ${r.max} ppm`);
    } else {
      lines.push("- 暂无排名数据");
    }
    lines.push("", "## 五、处置建议");
    lines.push("- 对 CO₂ 均值超过 1000 ppm 的区域优先检查新风系统与人员密度。");
    lines.push("- 对离线设备核对网络与供电，必要时轮换设备密钥。");
    lines.push("", `> 本报告由本地模板生成。`);
    return lines.join("\n");
  }
}