import { Body, Controller, Get, Param, Post, Query, Req } from "@nestjs/common";
import { AlertsService } from "./alerts.service";
// DTO 必须值导入：type-only 会让装饰器元数据退化为 Function，校验被静默跳过
import { AlertQueryDto } from "@lab/shared";

@Controller("alerts")
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  list(@Query() q: AlertQueryDto) {
    return this.alerts.list(q);
  }

  @Get("summary")
  summary() {
    return this.alerts.summary();
  }

  @Post(":id/ack")
  ack(@Param("id") id: string, @Body() body: { operator?: string }, @Req() req: any) {
    // 网关透传了 X-User-Name，优先使用当前登录用户
    const operator = req.headers["x-user-name"] || body?.operator || "system";
    return this.alerts.ack(id, String(operator));
  }

  @Post(":id/resolve")
  resolve(@Param("id") id: string, @Body() body: { operator?: string }, @Req() req: any) {
    const operator = req.headers["x-user-name"] || body?.operator || "system";
    return this.alerts.resolve(id, String(operator));
  }
}
