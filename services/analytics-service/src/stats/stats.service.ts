import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { METRIC_KEYS, type MetricKey } from "@lab/shared";
import { HourlyRollup, HourlyRollupDocument } from "../schemas/rollup.schema";

const DEVICE_URL = () => process.env.DEVICE_SERVICE_URL ?? "http://localhost:3001";
const ALERT_URL = () => process.env.ALERT_SERVICE_URL ?? "http://localhost:3002";

async function getJson(url: string, timeoutMs = 2500): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const body: any = await res.json();
    return body?.data ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class StatsService {
  constructor(@InjectModel(HourlyRollup.name) private readonly model: Model<HourlyRollupDocument>) {}

  /** 大屏概览：设备在线率、今日数据量、告警态势、各指标均值 */
  async overview() {
    const [devicePage, online, offline, alertSummary] = await Promise.all([
      getJson(`${DEVICE_URL()}/api/v1/devices?page=1&pageSize=1`),
      getJson(`${DEVICE_URL()}/api/v1/devices?status=online&page=1&pageSize=1`),
      getJson(`${DEVICE_URL()}/api/v1/devices?status=offline&page=1&pageSize=1`),
      getJson(`${ALERT_URL()}/api/v1/alerts/summary`),
    ]);
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const rollups = await this.model.find({ hour: { $gte: since } }).lean();
    let samples = 0;
    const acc: Record<string, { sum: number; count: number }> = {};
    for (const r of rollups) {
      samples += (r as any).counts?.__all ?? 0;
      for (const key of METRIC_KEYS) {
        const s = (r as any).stats?.[key];
        if (!s) continue;
        acc[key] = acc[key] ?? { sum: 0, count: 0 };
        acc[key].sum += s.sum;
        acc[key].count += s.count;
      }
    }
    const averages: Record<string, number | null> = {};
    for (const key of METRIC_KEYS) {
      averages[key] = acc[key] && acc[key].count ? Math.round((acc[key].sum / acc[key].count) * 100) / 100 : null;
    }
    return {
      deviceTotal: devicePage?.total ?? 0,
      deviceOnline: online?.total ?? 0,
      deviceOffline: offline?.total ?? 0,
      samples24h: samples,
      alerts: alertSummary ?? { total: 0, open: 0, today: 0, byLevel: {}, byStatus: {} },
      averages,
      generatedAt: new Date().toISOString(),
    };
  }

  /** 指标趋势：从小时聚合表还原（rangeHours 默认 24） */
  async trend(metric: MetricKey, hours = 24, deviceId?: string) {
    const since = new Date(Date.now() - hours * 3600 * 1000);
    const match: any = { hour: { $gte: since } };
    if (deviceId) match.deviceId = deviceId;
    const rows = await this.model.aggregate([
      { $match: match },
      { $sort: { hour: 1 } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%dT%H:00:00.000Z", date: "$hour" } },
          sum: { $sum: `$stats.${metric}.sum` },
          count: { $sum: `$stats.${metric}.count` },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 400 },
    ]);
    return rows.map((r: any) => ({
      ts: r._id,
      value: r.count ? Math.round((r.sum / r.count) * 100) / 100 : null,
    }));
  }

  /** 设备排名：按指定指标 24h 均值从高到低 */
  async ranking(metric: MetricKey, limit = 5, hours = 24) {
    const since = new Date(Date.now() - hours * 3600 * 1000);
    const rows = await this.model.aggregate([
      { $match: { hour: { $gte: since } } },
      {
        $group: {
          _id: "$deviceId",
          sum: { $sum: `$stats.${metric}.sum` },
          count: { $sum: `$stats.${metric}.count` },
          max: { $max: `$stats.${metric}.max` },
          min: { $min: `$stats.${metric}.min` },
        },
      },
      { $match: { count: { $gt: 0 } } },
      { $addFields: { avg: { $round: [{ $divide: ["$sum", "$count"] }, 2] } } },
      { $sort: { avg: -1 } },
      { $limit: Math.min(limit, 50) },
    ]);
    return rows.map((r: any) => ({ deviceId: r._id, avg: r.avg, max: r.max, min: r.min, samples: r.count }));
  }

  /** 异常统计：超出量程的采样占比（quality=suspect 由写入侧标记，这里按 rollup 的极值近似） */
  async anomaly(hours = 24) {
    const since = new Date(Date.now() - hours * 3600 * 1000);
    const rows = await this.model.aggregate([
      { $match: { hour: { $gte: since } } },
      {
        $group: {
          _id: null,
          tempMax: { $max: "$stats.temp.max" },
          co2Max: { $max: "$stats.co2.max" },
          pm25Max: { $max: "$stats.pm25.max" },
          humidityMin: { $min: "$stats.humidity.min" },
          humidityMax: { $max: "$stats.humidity.max" },
        },
      },
    ]);
    const r = rows[0] ?? {};
    return {
      windowHours: hours,
      extremes: {
        tempMax: r.tempMax ?? null,
        co2Max: r.co2Max ?? null,
        pm25Max: r.pm25Max ?? null,
        humidityMin: r.humidityMin ?? null,
        humidityMax: r.humidityMax ?? null,
      },
    };
  }
}
