import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import {
  AllExceptionsFilter,
  HealthController,
  HealthService,
  MetricsController,
  MetricsInterceptor,
  RabbitService,
  RedisService,
  ResponseInterceptor,
  mongoUri,
} from "@lab/common";
import { HourlyRollup, HourlyRollupSchema } from "./schemas/rollup.schema";
import { Report, ReportSchema } from "./schemas/report.schema";
import { RollupService } from "./rollup/rollup.service";
import { StatsService } from "./stats/stats.service";
import { StatsController } from "./stats/stats.controller";
import { ReportsService } from "./reports/reports.service";
import { ReportsController } from "./reports/reports.controller";

@Module({
  imports: [
    MongooseModule.forRoot(mongoUri()),
    MongooseModule.forFeature([
      { name: HourlyRollup.name, schema: HourlyRollupSchema },
      { name: Report.name, schema: ReportSchema },
    ]),
  ],
  controllers: [StatsController, ReportsController, HealthController, MetricsController],
  providers: [
    RollupService,
    StatsService,
    ReportsService,
    HealthService,
    RabbitService,
    RedisService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
})
export class AppModule {}
