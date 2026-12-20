import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from "@nestjs/common";
import { TelemetryService } from "./telemetry.service";
import { DeviceKeyGuard } from "../auth/device-key.guard";
import { DevicesService } from "../devices/devices.service";
import { RabbitService } from "@lab/common";
// DTO 必须以值导入：type-only 导入会在 emitDecoratorMetadata 里丢失类型信息，
// 导致 ValidationPipe 拿到 undefined 而静默跳过校验（body 变成空对象）
import { EXCHANGES, ROUTING_KEYS, IngestBatchDto, IngestItemDto, TelemetryQueryDto } from "@lab/shared";
import { randomUUID } from "node:crypto";
import { getTraceId } from "@lab/common";

@Controller()
export class TelemetryController {
  constructor(
    private readonly telemetry: TelemetryService,
    private readonly devices: DevicesService,
    private readonly rabbit: RabbitService,
  ) {}

  private async ingestItems(deviceCode: string, items: IngestItemDto[]) {
    const { inserted, duplicated, rejected } = await this.telemetry.ingest(deviceCode, items);
    if (inserted.length) await this.devices.touch(deviceCode);
    // 只向下游发送实际写入的记录，重投和过期数据不能触发告警。
    for (const item of inserted) {
      try {
        await this.rabbit.publish(
          EXCHANGES.TELEMETRY,
          ROUTING_KEYS.TELEMETRY_INGESTED,
          { deviceId: deviceCode, ts: item.ts.toISOString(), metrics: item.metrics },
          item.eventId,
          getTraceId(),
        );
      } catch {
        // MQ 不可用不影响写入：告警判定降级为定时扫描（由 alert-service 兜底）
      }
    }
    return { accepted: inserted.length, duplicated, rejected };
  }

  @Post("ingest")
  @HttpCode(202)
  @UseGuards(DeviceKeyGuard)
  async ingest(@Body() body: IngestItemDto, @Req() req: any) {
    return this.ingestItems(req.device.code, [body]);
  }

  @Post("ingest/batch")
  @HttpCode(202)
  @UseGuards(DeviceKeyGuard)
  async ingestBatch(@Body() body: IngestBatchDto, @Req() req: any) {
    return this.ingestItems(req.device.code, body.items);
  }

  @Get("telemetry/latest")
  async latest(@Query("deviceIds") deviceIds?: string) {
    const raw = deviceIds ? deviceIds.split(",").map((s) => s.trim()).filter(Boolean) : [];
    // 接受 ObjectId 或 code 两种标识，统一成存储用的 code
    const ids = await this.devices.toCodes(raw);
    return this.telemetry.latest(ids);
  }

  @Get("telemetry")
  async query(@Query() q: TelemetryQueryDto) {
    // 同上：前端手里是设备 id，库里存的是 code，先归一
    const [code] = await this.devices.toCodes([q.deviceId]);
    return this.telemetry.query(code ? { ...q, deviceId: code } : q);
  }
}
