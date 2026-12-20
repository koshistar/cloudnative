import { Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ReportsService } from "./reports.service";

@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  list(@Query("limit") limit = "20") {
    return this.reports.list(Number(limit) || 20);
  }

  @Get(":date")
  get(@Param("date") date: string) {
    return this.reports.get(date);
  }

  @Post("daily")
  generate(@Query("date") date?: string, @Query("force") force?: string) {
    const day = date ?? new Date().toISOString().slice(0, 10);
    return this.reports.generate(day, force === "true" || force === "1");
  }
}
