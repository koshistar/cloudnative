import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import {
  METRIC_META,
  METRIC_KEYS,
  type IngestItemDto,
  type LatestReading,
  type MetricKey,
  type TelemetryPoint,
  type TelemetryQueryDto,
  parseMetricList,
} from "@lab/shared";
import { Telemetry } from "../schemas/telemetry.schema";
import { telemetryIngested } from "@lab/common";

const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;

/**
 * 分钟粒度到 $dateTrunc 单位的映射。
 * 注意：MongoDB 的 $dateTrunc 只接受 year/quarter/month/week/day/hour/minute/second/millisecond，
 * 传 "m"/"h"/"d" 这类缩写会直接报 unknown time unit。秒数用于 binSize 的兜底。
 */
const INTERVAL_MAP: Record<string, { unit: string; binSize: number }> = {
  "1m": { unit: "minute", binSize: 1 },
  "5m": { unit: "minute", binSize: 5 },
  "15m": { unit: "minute", binSize: 15 },
  "1h": { unit: "hour", binSize: 1 },
  "1d": { unit: "day", binSize: 1 },
};

@Injectable()
export class TelemetryService {
  private readonly logger = new Logger(TelemetryService.name);

  constructor(@InjectModel(Telemetry.name) private readonly model: Model<Telemetry>) {}

  /** 量程校验：越界数据标记 suspect 但照常入库，不丢原始数据 */
  private checkQuality(metrics: Record<string, number | undefined>): string {
    for (const key of METRIC_KEYS) {
      const v = metrics[key];
      if (v === undefined) continue;
      const meta = METRIC_META[key as MetricKey];
      if (v < meta.min || v > meta.max) return "suspect";
    }
    return "good";
  }

  /**
   * 写入遥测：eventId 唯一索引保证幂等。
   * 批量写入使用 insertMany(ordered:false)，已存在的 eventId 由 E11000 跳过。
   */
  async ingest(deviceCode: string, items: IngestItemDto[]) {
    const now = Date.now();
    const docs: any[] = [];
    let rejected = 0;
    for (const item of items) {
      const ts = new Date(item.ts).getTime();
      if (Number.isNaN(ts) || Math.abs(now - ts) > MAX_CLOCK_SKEW_MS) {
        rejected++;
        continue;
      }
      docs.push({
        ts: new Date(item.ts),
        deviceId: deviceCode,
        metrics: item.metrics,
        quality: this.checkQuality(item.metrics as any),
        eventId: item.eventId,
        receivedAt: new Date(),
      });
    }
    let inserted: Telemetry[] = [];
    if (!docs.length) return { inserted, duplicated: 0, rejected };
    let duplicated = 0;
    try {
      inserted = await this.model.insertMany(docs, { ordered: false });
    } catch (e: any) {
      // 部分成功：insertedDocs 是成功写入的文档
      if (!Array.isArray(e?.insertedDocs) || !e.writeErrors?.length) throw e;
      inserted = e.insertedDocs;
      // Mongoose 的 WriteError 只暴露 { err, index }，真正的 code/errmsg 在 we.err 里，
      // 直接读 we.code 永远是 undefined —— 这会把幂等重投误判成 rejected。
      const writeErrors: any[] = e?.writeErrors ?? [];
      for (const we of writeErrors) {
        const code = we?.code ?? we?.err?.code;
        const errmsg = String(we?.errmsg ?? we?.err?.errmsg ?? we?.message ?? we?.err?.message ?? "");
        if (code === 11000 || errmsg.includes("E11000") || /duplicate key/i.test(errmsg)) duplicated++;
        else {
          rejected++;
          this.logger.warn(`写入被拒绝: ${code ?? "unknown"}`);
        }
      }
    }
    telemetryIngested.inc({ deviceId: deviceCode }, inserted.length);
    return { inserted, duplicated, rejected };
  }

  /** 大屏首屏：每台设备的最后一条读数（时序集合按 metaField 取最新） */
  async latest(deviceIds: string[]): Promise<LatestReading[]> {
    const match: any = {};
    if (deviceIds.length) match.deviceId = { $in: deviceIds };
    const rows = await this.model.aggregate([
      { $match: match },
      { $sort: { ts: -1 } },
      { $group: { _id: "$deviceId", doc: { $first: "$$ROOT" } } },
      { $replaceRoot: { newRoot: "$doc" } },
      { $sort: { deviceId: 1 } },
      { $limit: 200 },
    ]);
    return rows.map((r: any) => ({
      deviceId: r.deviceId,
      ts: new Date(r.ts).toISOString(),
      metrics: r.metrics ?? {},
    }));
  }

  /** 历史查询：$dateTrunc 分桶聚合，按指标取均值 */
  async query(q: TelemetryQueryDto): Promise<{ deviceId: string; interval: string; points: TelemetryPoint[] }> {
    const interval = q.interval ?? "5m";
    const bucket = INTERVAL_MAP[interval] ?? INTERVAL_MAP["5m"];
    const metrics = parseMetricList(q.metrics);
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 24 * 3600 * 1000);

    const groupStage: any = { _id: { $dateTrunc: { date: "$ts", unit: bucket.unit, binSize: bucket.binSize } } };
    for (const m of metrics) groupStage[m] = { $avg: `$metrics.${m}` };

    const rows = await this.model.aggregate([
      { $match: { deviceId: q.deviceId, ts: { $gte: from, $lte: to } } },
      { $group: groupStage },
      { $sort: { _id: 1 } },
      { $limit: q.limit ?? 5000 },
    ]);

    const points: TelemetryPoint[] = rows.map((r: any) => {
      const p: any = { ts: new Date(r._id).toISOString() };
      for (const m of metrics) p[m] = r[m] === undefined || r[m] === null ? null : Math.round(r[m] * 100) / 100;
      return p;
    });
    return { deviceId: q.deviceId, interval, points };
  }

  async countSince(deviceId: string, from: Date): Promise<number> {
    return this.model.countDocuments({ deviceId, ts: { $gte: from } });
  }
}
