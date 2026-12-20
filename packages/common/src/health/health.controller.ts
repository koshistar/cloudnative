import { Controller, Get, Injectable, Res } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { Connection } from "mongoose";

export interface HealthCheck {
  name: string;
  run: () => Promise<boolean>;
}

/**
 * 存活探针 /healthz：只表明进程活着，不依赖任何外部组件，避免依赖抖动导致 Pod 被误杀。
 * 就绪探针 /readyz：检查 Mongo（以及子类注册的其它依赖），失败返回 503。
 */
@Injectable()
export class HealthService {
  private readonly checks: HealthCheck[] = [];

  register(check: HealthCheck) {
    this.checks.push(check);
    return this;
  }

  async ready(): Promise<{ ok: boolean; details: Record<string, boolean> }> {
    const details: Record<string, boolean> = {};
    for (const c of this.checks) {
      try {
        details[c.name] = await c.run();
      } catch {
        details[c.name] = false;
      }
    }
    return { ok: Object.values(details).every(Boolean), details };
  }
}

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthService,
    @InjectConnection() private readonly connection: Connection,
  ) {
    this.health.register({ name: "mongo", run: async () => this.connection.readyState === 1 });
  }

  @Get("healthz")
  healthz() {
    return { status: "ok", service: process.env.SERVICE_NAME ?? "unknown", uptime: Math.round(process.uptime()) };
  }

  @Get("readyz")
  async readyz(@Res({ passthrough: true }) res: any) {
    const result = await this.health.ready();
    if (!result.ok) res.status(503);
    return { status: result.ok ? "ready" : "not-ready", checks: result.details };
  }
}
