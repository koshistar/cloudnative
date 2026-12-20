import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { ApiError, EXCHANGES, ROUTING_KEYS, type AlertQueryDto, type AlertView, type RuleView } from "@lab/shared";
import { RabbitService, getTraceId } from "@lab/common";
import { Alert, AlertDocument } from "../schemas/alert.schema";

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    @InjectModel(Alert.name) private readonly model: Model<AlertDocument>,
    private readonly rabbit: RabbitService,
  ) {}

  static toView(d: any): AlertView {
    return {
      id: String(d._id),
      ruleId: d.ruleId,
      ruleName: d.ruleName,
      deviceId: d.deviceId,
      metric: d.metric,
      value: d.value,
      threshold: d.threshold,
      operator: d.operator,
      level: d.level,
      status: d.status,
      firstAt: new Date(d.firstAt ?? d.createdAt ?? Date.now()).toISOString(),
      lastAt: new Date(d.lastAt ?? d.createdAt ?? Date.now()).toISOString(),
      count: d.count ?? 1,
      ackedBy: d.ackedBy || undefined,
      ackedAt: d.ackedAt ? new Date(d.ackedAt).toISOString() : undefined,
    };
  }

  async list(q: AlertQueryDto): Promise<{ items: AlertView[]; total: number; page: number; pageSize: number }> {
    const page = q.page ?? 1;
    const pageSize = Math.min(q.pageSize ?? 20, 100);
    const filter: any = {};
    if (q.status) filter.status = q.status;
    if (q.level) filter.level = q.level;
    if (q.deviceId) filter.deviceId = q.deviceId;
    if (q.from || q.to) {
      filter.lastAt = {};
      if (q.from) filter.lastAt.$gte = new Date(q.from);
      if (q.to) filter.lastAt.$lte = new Date(q.to);
    }
    const [docs, total] = await Promise.all([
      this.model.find(filter).sort({ lastAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
      this.model.countDocuments(filter),
    ]);
    return { items: docs.map(AlertsService.toView), total, page, pageSize };
  }

  /** 大屏汇总：按等级/状态计数 */
  async summary(): Promise<{ total: number; byLevel: Record<string, number>; byStatus: Record<string, number>; open: number; today: number }> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [byLevel, byStatus, today] = await Promise.all([
      this.model.aggregate([{ $group: { _id: "$level", n: { $sum: 1 } } }]),
      this.model.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      this.model.countDocuments({ lastAt: { $gte: startOfDay } }),
    ]);
    const lv: Record<string, number> = { info: 0, warn: 0, critical: 0 };
    const st: Record<string, number> = { open: 0, acked: 0, resolved: 0 };
    for (const r of byLevel) lv[r._id] = r.n;
    for (const r of byStatus) st[r._id] = r.n;
    return { total: Object.values(st).reduce((a, b) => a + b, 0), byLevel: lv, byStatus: st, open: st.open ?? 0, today };
  }

  /**
   * 命中规则时写入告警：已存在未恢复告警则累加次数与时间，否则新建。
   * 并发场景由 uk_open_alert 唯一索引兜底，冲突时退化为累加。
   */
  async upsertForRule(rule: RuleView, deviceId: string, value: number, at: Date, traceId: string): Promise<{ alert: AlertView; created: boolean }> {
    const existing = await this.model.findOneAndUpdate(
      { ruleId: rule.id, deviceId, status: "open" },
      { $inc: { count: 1 }, $set: { lastAt: at, value }, $setOnInsert: { firstAt: at } },
      { new: true },
    );
    if (existing) return { alert: AlertsService.toView(existing.toObject()), created: false };

    try {
      const doc = await this.model.create({
        deviceId,
        ruleId: rule.id,
        ruleName: rule.name,
        metric: rule.metric,
        operator: rule.operator,
        threshold: rule.threshold,
        value,
        level: rule.level,
        status: "open",
        firstAt: at,
        lastAt: at,
        count: 1,
        traceId,
      });
      return { alert: AlertsService.toView(doc.toObject()), created: true };
    } catch (e: any) {
      if (e?.code === 11000) {
        const doc = await this.model.findOneAndUpdate(
          { ruleId: rule.id, deviceId, status: "open" },
          { $inc: { count: 1 }, $set: { lastAt: at, value } },
          { new: true },
        );
        if (doc) return { alert: AlertsService.toView(doc.toObject()), created: false };
      }
      throw e;
    }
  }

  async publish(event: "created" | "acked", alert: AlertView) {
    const key = event === "created" ? ROUTING_KEYS.ALERT_CREATED : ROUTING_KEYS.ALERT_ACKED;
    try {
      await this.rabbit.publish(EXCHANGES.ALERTS, key, alert, `${alert.id}:${event}:${Date.now()}`, getTraceId());
    } catch (e: any) {
      // 发布失败不影响主流程，前端轮询兜底
      this.logger.warn(`告警事件发布失败: ${e?.message}`);
    }
  }

  async ack(id: string, operator: string): Promise<AlertView> {
    const doc = await this.model.findById(id);
    if (!doc) throw ApiError.notFound("告警不存在");
    if (doc.status === "resolved") throw ApiError.conflict("告警已恢复，无需确认");
    doc.status = "acked";
    doc.ackedAt = new Date();
    doc.ackedBy = operator;
    await doc.save();
    const view = AlertsService.toView(doc.toObject());
    await this.publish("acked", view);
    return view;
  }

  async resolve(id: string, operator: string): Promise<AlertView> {
    const doc = await this.model.findById(id);
    if (!doc) throw ApiError.notFound("告警不存在");
    doc.status = "resolved";
    doc.resolvedAt = new Date();
    doc.ackedBy = doc.ackedBy || operator;
    await doc.save();
    const view = AlertsService.toView(doc.toObject());
    await this.publish("acked", view);
    return view;
  }
}
