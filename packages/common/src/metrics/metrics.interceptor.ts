import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable, tap } from "rxjs";
import { httpDuration, httpTotal } from "./metrics";

/** 记录每个路由的耗时与状态码；route 用控制器路径而非实际 URL，避免标签爆炸 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req: any = context.switchToHttp().getRequest();
    const res: any = context.switchToHttp().getResponse();
    const start = process.hrtime.bigint();
    const route = req.route?.path ? String(req.route.path) : (req.path ?? "unknown");
    const record = () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      const labels = { method: req.method, route, status: String(res.statusCode) };
      httpDuration.observe(labels, seconds);
      httpTotal.inc(labels);
    };
    return next.handle().pipe(tap({ next: record, error: record }));
  }
}
