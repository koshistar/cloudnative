/** 错误码表 */
export const ErrorCode = {
  OK: 0,
  VALIDATION_FAILED: 40001,
  UNAUTHORIZED: 40101,
  DEVICE_KEY_INVALID: 40102,
  FORBIDDEN: 40301,
  NOT_FOUND: 40401,
  CONFLICT: 40901,
  TOO_MANY_REQUESTS: 42901,
  INTERNAL: 50001,
  UPSTREAM_UNAVAILABLE: 50301,
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export class ApiError extends Error {
  constructor(
    public readonly code: number,
    message: string,
    public readonly httpStatus = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  static validation(message: string, details?: unknown) {
    return new ApiError(ErrorCode.VALIDATION_FAILED, message, 400, details);
  }
  static badRequest(message: string, details?: unknown) {
    return new ApiError(ErrorCode.VALIDATION_FAILED, message, 400, details);
  }
  static unauthorized(message = "未登录或登录已过期") {
    return new ApiError(ErrorCode.UNAUTHORIZED, message, 401);
  }
  static deviceKeyInvalid() {
    return new ApiError(ErrorCode.DEVICE_KEY_INVALID, "设备密钥无效", 401);
  }
  static forbidden(message = "无权限执行该操作") {
    return new ApiError(ErrorCode.FORBIDDEN, message, 403);
  }
  static notFound(message = "资源不存在") {
    return new ApiError(ErrorCode.NOT_FOUND, message, 404);
  }
  static conflict(message: string) {
    return new ApiError(ErrorCode.CONFLICT, message, 409);
  }
  static internal(message = "服务内部错误") {
    return new ApiError(ErrorCode.INTERNAL, message, 500);
  }
}
