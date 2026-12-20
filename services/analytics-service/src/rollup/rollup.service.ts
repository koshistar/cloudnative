import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { METRIC_KEYS } from "@lab/shared";
import { RabbitService, RedisService } from "@lab/common";
import { HourlyRollup, HourlyRollupDocument } from "../schemas/rollup.schema";

interface Msg {
  eventId: string;
  payload: { deviceId: string; ts: string; metrics: Record<string, number | undefined> };
}

/** 消费 telemetry.# 写入小时级预聚合；eventId 在 Redis 去重，避免重投导致重复累加 */
@Injectable()
export class RollupService implements OnModuleInit {
  private readonly logger = new Logger(RollupService.name);

  constructor(
    @InjectModel(HourlyRollup.name) private readonly model: Model<HourlyRollupDocument>,
    private readonly rabbit: RabbitService,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit() {
    await this.rabbit.consume("q.analytics.rollup", async (msg: Msg) => {
      await this.apply(msg);
    });
  }

  async apply(msg: Msg) {
    const p = msg?.payload;
    if (!p?.deviceId || !p?.metrics) return;
    const first = await this.redis.setNx(`rollup:${msg.eventId}`, "1", 3600);
    if (!first) return;

    const ts = new Date(p.ts);
    const hour = new Date(Date.UTC(ts.getUTCFullYear(), ts.getUTCMonth(), ts.getUTCDate(), ts.getUTCHours()));
    const $set: Record<string, number> = {};
    const $min: Record<string, number> = {};
    const $max: Record<string, number> = {};
    const $inc: Record<string, number> = { "counts.__all": 1 };

    for (const key of METRIC_KEYS) {
      const v = p.metrics[key];
      if (v === undefined || v === null || Number.isNaN(v)) continue;
      $inc[`stats.${key}.count`] = 1;
      $inc[`stats.${key}.sum`] = v;
      $min[`stats.${key}.min`] = v;
      $max[`stats.${key}.max`] = v;
    }
    if (!Object.keys($inc).length) return;

    try {
      await this.model.updateOne(
        { deviceId: p.deviceId, hour },
        { $inc, $min, $max, $setOnInsert: { deviceId: p.deviceId, hour } },
        { upsert: true },
      );
    } catch (e: any) {
      // 并发 upsert 触发唯一索引冲突时忽略，下一条消息会继续累加
      if (e?.code !== 11000) this.logger.warn(`聚合写入失败: ${e?.message}`);
    }
  }
}
