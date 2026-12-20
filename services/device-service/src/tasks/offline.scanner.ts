import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { DevicesService } from "../devices/devices.service";

/** 每 30 秒扫描一次 lastSeenAt，超过 60 秒未上报的设备标 offline */
@Injectable()
export class OfflineScanner implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OfflineScanner.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly devices: DevicesService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.devices.scanOffline().then((n) => {
        if (n > 0) this.logger.log(`${n} 台设备标记为离线`);
      }).catch((e) => this.logger.warn(`离线扫描失败: ${e?.message}`));
    }, 30000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
