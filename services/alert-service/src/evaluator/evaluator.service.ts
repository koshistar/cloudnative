import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { EXCHANGES, ROUTING_KEYS, type MetricKey, type RuleOperator, type RuleView } from "@lab/shared";
import { RabbitService, RedisService, alertCreated, getTraceId } from "@lab/common";
import { RulesService } from "../rules/rules.service";
import { AlertsService } from "../alerts/alerts.service";

interface TelemetryMsg {
  schemaVersion: number;
  eventId: string;
  occurredAt: string;
  traceId?: string;
  payload: { deviceId: string; ts: string; metrics: Record<string, number | undefined> };
}

function compare(op: RuleOperator, value: number, threshold: number): boolean {
  switch (op) {
    case "gt": return value > threshold;
    case "gte": return value >= threshold;
    case "lt": return value < threshold;
    case "lte": return value <= threshold;
    default: return false;
  }
}

/**
 * 告警判定核心：
 * 1) 主链路 —— 消费 q.alert.eval（telemetry.ingested），实时判定；
 * 2) 兜底链路 —— 每 60 秒轮询 device-service /telemetry/latest，覆盖 MQ 不可用场景。
 * 两条链路共用 cooldown（Redis SET NX）与告警聚合，重复判定不会产生重复告警。
 */
@Injectable()
export class EvaluatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EvaluatorService.name);
  private sweepTimer: NodeJS.Timeout | null = null;
  private ruleCache: RuleView[] = [];
  private ruleCacheAt = 0;
  private deviceTypes = new Map<string, string>();
  private deviceTypesAt = 0;

  constructor(
    private readonly rules: RulesService,
    private readonly alerts: AlertsService,
    private readonly rabbit: RabbitService,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit() {
    await this.rabbit.consume("q.alert.eval", async (msg: TelemetryMsg) => {
      await this.evaluatePayload(msg.payload, msg.traceId ?? getTraceId());
    });
    this.sweepTimer = setInterval(() => this.sweep().catch(() => undefined), 60000);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  /** 规则缓存 15 秒，避免每条遥测都查库 */
  private async activeRules(): Promise<RuleView[]> {
    if (Date.now() - this.ruleCacheAt < 15000 && this.ruleCache.length) return this.ruleCache;
    this.ruleCache = await this.rules.enabled();
    this.ruleCacheAt = Date.now();
    return this.ruleCache;
  }

  /** 设备编号 -> 类型映射，用于 scope.mode=type 的匹配，60 秒刷新 */
  private async typeOf(deviceId: string): Promise<string | undefined> {
    if (Date.now() - this.deviceTypesAt > 60000 || this.deviceTypes.size === 0) {
      const base = process.env.DEVICE_SERVICE_URL ?? "http://localhost:3001";
      try {
        const res = await fetch(`${base}/api/v1/devices?page=1&pageSize=100`);
        const body: any = await res.json();
        this.deviceTypes = new Map((body?.data?.items ?? []).map((d: any) => [d.code, d.type]));
        this.deviceTypesAt = Date.now();
      } catch {
        /* 保持旧缓存 */
      }
    }
    return this.deviceTypes.get(deviceId);
  }

  private async matchesScope(rule: RuleView, deviceId: string): Promise<boolean> {
    const scope = rule.scope ?? { mode: "all" as const };
    if (scope.mode === "all" || !scope.mode) return true;
    if (scope.mode === "ids") return (scope.deviceIds ?? []).includes(deviceId);
    if (scope.mode === "type") {
      const type = await this.typeOf(deviceId);
      return Boolean(type) && type === scope.deviceType;
    }
    return false;
  }

  async evaluatePayload(payload: TelemetryMsg["payload"], traceId: string) {
    if (!payload?.deviceId || !payload?.metrics) return;
    const rules = await this.activeRules();
    const at = new Date(payload.ts);
    for (const rule of rules) {
      const value = payload.metrics[rule.metric as MetricKey];
      if (value === undefined || value === null || Number.isNaN(value)) continue;
      if (!(await this.matchesScope(rule, payload.deviceId))) continue;

      const breachKey = `breach:${rule.id}:${payload.deviceId}`;
      if (!compare(rule.operator, value, rule.threshold)) {
        await this.redis.set(breachKey, "", 5);
        continue;
      }
      // 持续时长判定：记录首次越界时间，满 durationSec 才告警
      if (rule.durationSec > 0) {
        const first = await this.redis.get(breachKey);
        if (!first) {
          await this.redis.set(breachKey, String(at.getTime()), rule.durationSec + 60);
          continue;
        }
        if (Date.now() - Number(first) < rule.durationSec * 1000) continue;
      }
      // 冷却窗口：同一规则同一设备 cooldownSec 内不重复建单
      const cooled = await this.redis.setNx(`cool:${rule.id}:${payload.deviceId}`, "1", Math.max(rule.cooldownSec, 10));
      if (!cooled) continue;

      try {
        const { alert, created } = await this.alerts.upsertForRule(rule, payload.deviceId, value, at, traceId);
        if (created) {
          alertCreated.inc({ level: alert.level, metric: alert.metric });
          await this.alerts.publish("created", alert);
        }
      } catch (e: any) {
        this.logger.error(`告警写入失败 rule=${rule.id} device=${payload.deviceId}: ${e?.message}`);
        throw e;
      }
    }
  }

  /** 兜底扫描：拉取所有设备最新读数并判定一次 */
  private async sweep() {
    const base = process.env.DEVICE_SERVICE_URL ?? "http://localhost:3001";
    try {
      const res = await fetch(`${base}/api/v1/telemetry/latest`);
      if (!res.ok) return;
      const body: any = await res.json();
      const rows: any[] = body?.data ?? [];
      for (const row of rows) {
        await this.evaluatePayload({ deviceId: row.deviceId, ts: row.ts, metrics: row.metrics }, getTraceId());
      }
    } catch {
      // device-service 不可用时静默跳过，下一轮再试
    }
  }
}
