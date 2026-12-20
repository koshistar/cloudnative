import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable, map } from "rxjs";
import { getTraceId } from "../trace";

/** 成功响应统一包装为 { code: 0, data, traceId }；/metrics 与健康检查不包装 */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req: any = context.switchToHttp().getRequest();
    const path: string = req?.path ?? "";
    if (path.startsWith("/metrics") || path.startsWith("/healthz") || path.startsWith("/readyz")) {
      return next.handle();
    }
    return next.handle().pipe(
      map((data) => {
        if (data && typeof data === "object" && "code" in data && "traceId" in data) return data;
        return { code: 0, data: data ?? null, traceId: getTraceId() };
      }),
    );
  }
}
