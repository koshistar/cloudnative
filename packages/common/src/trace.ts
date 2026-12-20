import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";

const storage = new AsyncLocalStorage<{ traceId: string }>();

export const newTraceId = () => randomBytes(6).toString("hex");

export const runWithTrace = <T>(traceId: string, fn: () => T): T => storage.run({ traceId }, fn);

export const getTraceId = (): string => storage.getStore()?.traceId ?? "";

/** Express 中间件：优先复用上游传入的 X-Trace-Id，保证跨服务串联 */
export function traceMiddleware(req: any, res: any, next: () => void) {
  const traceId = (req.headers["x-trace-id"] as string) || newTraceId();
  req.traceId = traceId;
  res.setHeader("X-Trace-Id", traceId);
  runWithTrace(traceId, () => next());
}
