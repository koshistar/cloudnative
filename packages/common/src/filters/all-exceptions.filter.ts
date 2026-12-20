import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { ApiError, ErrorCode } from "@lab/shared";
import { getTraceId } from "../trace";

/** 统一错误响应：{ code, message, traceId } */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res: any = ctx.getResponse();
    const req: any = ctx.getRequest();
    const traceId = getTraceId() || req?.traceId || "";

    let httpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: number = ErrorCode.INTERNAL;
    let message = "服务内部错误";
    let details: unknown;

    if (exception instanceof ApiError) {
      httpStatus = exception.httpStatus;
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      httpStatus = exception.getStatus();
      const body: any = exception.getResponse();
      message = typeof body === "string" ? body : Array.isArray(body?.message) ? body.message.join("; ") : body?.message ?? exception.message;
      code = httpStatus === 400 ? ErrorCode.VALIDATION_FAILED
        : httpStatus === 401 ? ErrorCode.UNAUTHORIZED
        : httpStatus === 403 ? ErrorCode.FORBIDDEN
        : httpStatus === 404 ? ErrorCode.NOT_FOUND
        : httpStatus === 409 ? ErrorCode.CONFLICT
        : httpStatus === 429 ? ErrorCode.TOO_MANY_REQUESTS
        : httpStatus >= 500 ? ErrorCode.INTERNAL
        : ErrorCode.VALIDATION_FAILED;
    }

    if (httpStatus >= 500) {
      process.stderr.write(JSON.stringify({
        level: "error", time: new Date().toISOString(), service: process.env.SERVICE_NAME ?? "unknown",
        traceId, msg: "unhandled exception", route: req?.route?.path, error: exception instanceof Error ? exception.name : "unknown",
      }) + "\n");
    }

    res.status(httpStatus).json({ code, message, traceId, ...(details !== undefined ? { details } : {}) });
  }
}
