import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import {
  AllExceptionsFilter,
  MetricsController,
  MetricsInterceptor,
  HealthController,
  HealthService,
  RabbitService,
  ResponseInterceptor,
  mongoUri,
} from "@lab/common";
import { Device, DeviceSchema } from "./schemas/device.schema";
import { Telemetry, TelemetrySchema } from "./schemas/telemetry.schema";
import { DevicesService } from "./devices/devices.service";
import { DevicesController } from "./devices/devices.controller";
import { TelemetryService } from "./telemetry/telemetry.service";
import { TelemetryController } from "./telemetry/telemetry.controller";
import { DeviceKeyGuard } from "./auth/device-key.guard";
import { OfflineScanner } from "./tasks/offline.scanner";

@Module({
  imports: [
    MongooseModule.forRoot(mongoUri()),
    MongooseModule.forFeature([
      { name: Device.name, schema: DeviceSchema },
      { name: Telemetry.name, schema: TelemetrySchema },
    ]),
  ],
  controllers: [DevicesController, TelemetryController, HealthController, MetricsController],
  providers: [
    DevicesService,
    TelemetryService,
    DeviceKeyGuard,
    OfflineScanner,
    HealthService,
    RabbitService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
})
export class AppModule {}
