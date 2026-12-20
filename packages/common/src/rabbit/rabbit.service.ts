import { rabbitUrl } from "../env";
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { EXCHANGES, QUEUES, ROUTING_KEYS } from "@lab/shared";
import { mqConsume, mqConsumeDuration, mqPublish } from "../metrics/metrics";

type Handler = (payload: any, msg: any) => Promise<void>;
interface ConsumerSpec { queue: string; handler: Handler }

/**
 * RabbitMQ 封装：拓扑声明、发布确认、手动 ack、失败重试与死信。
 * 断线自动重连，重连后重新声明拓扑并恢复消费者。
 */
@Injectable()
export class RabbitService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitService.name);
  private connection: any = null;
  private channel: any = null;
  private consumers: ConsumerSpec[] = [];
  private connecting: Promise<void> | null = null;
  private closing = false;
  private readonly maxRetries = 3;

  /** 同 RedisService：不声明构造参数，地址在运行时从环境变量读取，避免 DI 解析基础类型失败 */
  private readonly url = rabbitUrl();

  async onModuleInit() {
    try {
      await this.connect();
    } catch (e: any) {
      this.logger.warn(`RabbitMQ 首次连接失败，将后台重试: ${e?.message}`);
      this.scheduleReconnect(3000);
    }
  }

  async onModuleDestroy() {
    this.closing = true;
    try {
      await this.channel?.close();
      await this.connection?.close();
    } catch { /* ignore */ }
  }

  private async connect(): Promise<void> {
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      const amqp = await import("amqplib");
      const conn = await (amqp as any).connect(this.url);
      conn.on("error", (e: Error) => this.logger.error(`RabbitMQ 连接错误: ${e.message}`));
      conn.on("close", () => {
        this.channel = null;
        if (!this.closing) this.scheduleReconnect(2000);
      });
      const ch = await conn.createConfirmChannel();
      ch.on("error", (e: Error) => this.logger.error(`RabbitMQ 通道错误: ${e.message}`));
      ch.prefetch(20);
      this.connection = conn;
      this.channel = ch;
      await this.assertTopology(ch);
      for (const spec of this.consumers) await this.bindConsumer(ch, spec);
      this.logger.log("RabbitMQ 已连接，拓扑已声明");
    })();
    try {
      await this.connecting;
    } finally {
      this.connecting = null;
    }
  }

  private async assertTopology(ch: any) {
    await ch.assertExchange(EXCHANGES.TELEMETRY, "topic", { durable: true });
    await ch.assertExchange(EXCHANGES.ALERTS, "topic", { durable: true });
    await ch.assertExchange(EXCHANGES.EVENTS, "topic", { durable: true });
    await ch.assertExchange(EXCHANGES.DLX, "topic", { durable: true });

    await ch.assertQueue(QUEUES.ALERT_EVAL_DLQ, { durable: true });
    await ch.bindQueue(QUEUES.ALERT_EVAL_DLQ, EXCHANGES.DLX, ROUTING_KEYS.DLQ_ALERT_EVAL);

    await ch.assertQueue(QUEUES.ALERT_EVAL, {
      durable: true,
      arguments: {
        "x-dead-letter-exchange": EXCHANGES.DLX,
        "x-dead-letter-routing-key": ROUTING_KEYS.DLQ_ALERT_EVAL,
      },
    });
    await ch.bindQueue(QUEUES.ALERT_EVAL, EXCHANGES.TELEMETRY, ROUTING_KEYS.TELEMETRY_INGESTED);

    await ch.assertQueue(QUEUES.NOTIFY, { durable: true });
    await ch.bindQueue(QUEUES.NOTIFY, EXCHANGES.ALERTS, ROUTING_KEYS.ALERT_ALL);

    await ch.assertQueue(QUEUES.ANALYTICS_ROLLUP, { durable: true });
    await ch.bindQueue(QUEUES.ANALYTICS_ROLLUP, EXCHANGES.TELEMETRY, ROUTING_KEYS.TELEMETRY_ALL);

    // WebSocket 推送扇出队列：聚合遥测 / 告警 / 设备状态三类事件，
    // 网关离线时消息 60 秒过期，避免堆积
    await ch.assertQueue(QUEUES.WS_EVENTS, {
      durable: true,
      arguments: { "x-message-ttl": 60000, "x-max-length": 20000 },
    });
    await ch.bindQueue(QUEUES.WS_EVENTS, EXCHANGES.TELEMETRY, ROUTING_KEYS.TELEMETRY_INGESTED);
    await ch.bindQueue(QUEUES.WS_EVENTS, EXCHANGES.EVENTS, ROUTING_KEYS.EVENTS_ALL);
  }

  private scheduleReconnect(delayMs: number) {
    if (this.closing) return;
    setTimeout(() => {
      if (this.closing || this.channel) return;
      this.connect().catch((e) => this.scheduleReconnect(Math.min(delayMs * 2, 30000)));
    }, delayMs);
  }

  /** 发布消息；channel 未就绪时抛错，由调用方决定是否降级 */
  async publish(exchange: string, routingKey: string, payload: unknown, eventId: string, traceId = ""): Promise<void> {
    const ch = this.channel;
    if (!ch) {
      mqPublish.inc({ queue: routingKey, result: "no-channel" });
      throw new Error("RabbitMQ 未连接");
    }
    const body = Buffer.from(JSON.stringify({
      schemaVersion: 1,
      eventId,
      occurredAt: new Date().toISOString(),
      traceId,
      payload,
    }));
    try {
      await new Promise<void>((resolve, reject) => {
        ch.publish(exchange, routingKey, body, {
          persistent: true,
          contentType: "application/json",
          messageId: eventId,
          headers: { "x-trace-id": traceId },
        }, (err: any) => (err ? reject(err) : resolve()));
      });
      mqPublish.inc({ queue: routingKey, result: "ok" });
    } catch (e: any) {
      mqPublish.inc({ queue: routingKey, result: "fail" });
      this.logger.error(`发布失败 ${exchange}/${routingKey}: ${e?.message}`);
      throw e;
    }
  }

  async consume(queue: string, handler: Handler): Promise<void> {
    const spec: ConsumerSpec = { queue, handler };
    this.consumers.push(spec);
    if (this.channel) await this.bindConsumer(this.channel, spec);
  }

  private async bindConsumer(ch: any, spec: ConsumerSpec) {
    await ch.consume(spec.queue, async (msg: any) => {
      if (!msg) return;
      const started = process.hrtime.bigint();
      let payload: any = null;
      try {
        payload = JSON.parse(msg.content.toString());
      } catch {
        this.logger.error(`消息体不是合法 JSON，直接进死信: ${spec.queue}`);
        ch.nack(msg, false, false);
        mqConsume.inc({ queue: spec.queue, result: "bad-json" });
        return;
      }
      try {
        await spec.handler(payload, msg);
        ch.ack(msg);
        mqConsume.inc({ queue: spec.queue, result: "ok" });
      } catch (e: any) {
        const retries = Number(msg.properties.headers?.["x-retries"] ?? 0);
        mqConsume.inc({ queue: spec.queue, result: "fail" });
        this.logger.error(`消费失败(${retries}/${this.maxRetries}) ${spec.queue}: ${e?.message}`);
        if (retries < this.maxRetries) {
          // 延迟重投：指数退避，保留原 exchange/routingKey
          const delay = 1000 * Math.pow(2, retries);
          ch.ack(msg);
          setTimeout(() => {
            try {
              ch.publish(msg.fields.exchange, msg.fields.routingKey, msg.content, {
                persistent: true,
                contentType: "application/json",
                headers: { ...(msg.properties.headers ?? {}), "x-retries": retries + 1 },
              });
            } catch (err: any) {
              this.logger.error(`重投失败: ${err?.message}`);
            }
          }, delay);
        } else {
          // 超过重试次数 -> 通过队列的 DLX 进入死信队列
          ch.nack(msg, false, false);
        }
      } finally {
        const seconds = Number(process.hrtime.bigint() - started) / 1e9;
        mqConsumeDuration.observe({ queue: spec.queue }, seconds);
      }
    }, { noAck: false });
    this.logger.log(`已订阅队列 ${spec.queue}`);
  }

  isReady(): boolean {
    return Boolean(this.channel);
  }
}
