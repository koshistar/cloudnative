import { Logger } from "@nestjs/common";
import * as http from "node:http";
import * as https from "node:https";

const logger = new Logger("Proxy");

interface Route { prefix: string; target: string }

const routes = (): Route[] => [
  { prefix: "/api/v1/devices", target: process.env.DEVICE_SERVICE_URL ?? "http://127.0.0.1:3001" },
  { prefix: "/api/v1/telemetry", target: process.env.DEVICE_SERVICE_URL ?? "http://127.0.0.1:3001" },
  { prefix: "/api/v1/ingest", target: process.env.DEVICE_SERVICE_URL ?? "http://127.0.0.1:3001" },
  { prefix: "/api/v1/rules", target: process.env.ALERT_SERVICE_URL ?? "http://127.0.0.1:3002" },
  { prefix: "/api/v1/alerts", target: process.env.ALERT_SERVICE_URL ?? "http://127.0.0.1:3002" },
  { prefix: "/api/v1/stats", target: process.env.ANALYTICS_SERVICE_URL ?? "http://127.0.0.1:3003" },
  { prefix: "/api/v1/reports", target: process.env.ANALYTICS_SERVICE_URL ?? "http://127.0.0.1:3003" },
];

const matchRoute = (pathname: string): Route | undefined =>
  routes().find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));

/** 反向代理：保持路径不变转发，注入用户与追踪上下文；用原生 http 请求实现流式转发，不引入代理库 */
export function proxyMiddleware(req: any, res: any, next: () => void) {
  const route = matchRoute(req.path ?? req.url);
  if (!route) return next();

  const target = new URL(route.target);
  const isHttps = target.protocol === "https:";
  const headers: Record<string, any> = { ...req.headers, host: target.host };
  delete headers["content-length"];
  if (req.user) {
    headers["x-user-id"] = req.user.sub;
    headers["x-user-name"] = req.user.username;
    headers["x-user-role"] = req.user.role;
  }
  if (req.headers["x-trace-id"]) headers["x-trace-id"] = req.headers["x-trace-id"];

  const started = Date.now();
  const upstream = (isHttps ? https : http).request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      method: req.method,
      path: req.originalUrl ?? req.url,
      headers,
    },
    (upRes: http.IncomingMessage) => {
      res.writeHead(upRes.statusCode ?? 502, upRes.headers as any);
      upRes.pipe(res);
      upRes.on("end", () => {
        logger.log(`${req.method} ${route.prefix} ${upRes.statusCode} ${Date.now() - started}ms`);
      });
    },
  );
  upstream.on("error", (e: Error) => {
    logger.error(`代理失败 ${route.prefix}: ${e.name}`);
    if (!res.headersSent) {
      res.status(502).json({ code: 50301, message: "下游服务不可用", traceId: req.traceId ?? "" });
    } else {
      res.end();
    }
  });
  if (req.body && Object.keys(req.body).length) {
    upstream.write(JSON.stringify(req.body));
  } else {
    req.pipe(upstream);
  }
  return undefined;
}
