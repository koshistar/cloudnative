import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { QUEUES, ROUTING_KEYS } from "@lab/shared";
import { RabbitService } from "@lab/common";
import { WsHub } from "../ws/ws.hub";

/** 订阅两类扇出队列并转成 WebSocket 事件 */
@Injectable()
export class EventConsumer implements OnModuleInit {
  private readonly logger = new Logger(EventConsumer.name);

  constructor(
    private readonly rabbit: RabbitService,
    private readonly hub: WsHub,
  ) {}

  async onModuleInit() {
    await this.rabbit.consume(QUEUES.WS_EVENTS, async (msg: any, raw: any) => {
      const key = raw?.fields?.routingKey ?? "";
      if (key === ROUTING_KEYS.TELEMETRY_INGESTED) {
        const p = msg?.payload;
        if (!p?.deviceId) return;
        const metrics: Record<string, number> = {};
        for (const [k, v] of Object.entries(p.metrics ?? {})) {
          if (typeof v === "number") metrics[k] = v;
        }
        this.hub.queueTelemetry(p.deviceId, p.ts, metrics);
        return;
      }
      if (key === ROUTING_KEYS.DEVICE_STATUS) {
        this.hub.broadcast("device.status", msg?.payload);
      }
    });

    await this.rabbit.consume(QUEUES.NOTIFY, async (msg: any, raw: any) => {
      const key = raw?.fields?.routingKey ?? "";
      const event = key === ROUTING_KEYS.ALERT_CREATED ? "alert.created" : key === ROUTING_KEYS.ALERT_ACKED ? "alert.acked" : "alert.updated";
      this.hub.broadcast(event, msg?.payload);
    });

    this.logger.log("WebSocket 事件消费已启动");
  }
}
