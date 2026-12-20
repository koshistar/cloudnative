import type { Request, Response, NextFunction } from "express";
import { AuthService } from "./auth.service";

/**
 * 白名单：登录、设备上报、健康检查、指标。
 * 注意全局前缀会作用到所有控制器，健康检查的实际路径是 /api/v1/healthz，
 * 因此这里必须写带前缀的完整路径，否则 Prometheus/k8s 探针会被 401 拦下。
 */
const PUBLIC_PREFIXES = [
  "/api/v1/auth/login",
  "/api/v1/ingest",
  "/api/v1/healthz",
  "/api/v1/readyz",
  "/api/v1/metrics",
  "/healthz",
  "/readyz",
  "/metrics",
];

/**
 * 网关鉴权：白名单放行（登录、设备上报、健康检查、指标），
 * 其余 /api 请求必须携带合法 Bearer Token；设备上报由 device-service 校验 X-Device-Key。
 */
export function authMiddleware(auth: AuthService) {
  return (req: Request, res: Response, next: NextFunction) => {
    const path = req.path ?? req.url.split("?")[0];
    if (!path.startsWith("/api/") || PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(p + "/"))) {
      return next();
    }
    const header = req.headers.authorization ?? "";
    const payload = auth.authenticate(header);
    if (!payload) {
      res.status(401).json({ code: 40101, message: "未登录或登录已过期", traceId: (req as any).traceId ?? "" });
      return;
    }
    (req as any).user = payload;
    next();
  };
}
