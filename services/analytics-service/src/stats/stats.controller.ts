import { Controller, Get, Query } from "@nestjs/common";
import { StatsService } from "./stats.service";
import type { MetricKey } from "@lab/shared";

@Controller("stats")
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get("overview")
  overview() {
    return this.stats.overview();
  }

  @Get("trend")
  trend(
    @Query("metric") metric: MetricKey = "temp",
    @Query("hours") hours = "24",
    @Query("deviceId") deviceId?: string,
  ) {
    return this.stats.trend(metric, Math.min(Number(hours) || 24, 168), deviceId);
  }

  @Get("ranking")
  ranking(
    @Query("metric") metric: MetricKey = "temp",
    @Query("limit") limit = "5",
    @Query("hours") hours = "24",
  ) {
    return this.stats.ranking(metric, Number(limit) || 5, Math.min(Number(hours) || 24, 168));
  }

  @Get("anomaly")
  anomaly(@Query("hours") hours = "24") {
    return this.stats.anomaly(Math.min(Number(hours) || 24, 168));
  }
}
