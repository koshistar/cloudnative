import type { LoggerService } from "@nestjs/common";
import { getTraceId } from "./trace";

const LEVELS = ["debug", "info", "warn", "error"] as const;
type Level = (typeof LEVELS)[number];

const configured = () => {
  const l = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  return (LEVELS as readonly string[]).includes(l) ? (l as Level) : "info";
};

const shouldLog = (level: Level) => LEVELS.indexOf(level) >= LEVELS.indexOf(configured());

/** 结构化 JSON 单行日志：level / time / service / traceId / msg / ctx */
export class JsonLogger implements LoggerService {
  private readonly service = process.env.SERVICE_NAME ?? "unknown";

  private write(level: Level, msg: unknown, ctx?: string) {
    if (!shouldLog(level)) return;
    const line = {
      level,
      time: new Date().toISOString(),
      service: this.service,
      traceId: getTraceId(),
      msg: typeof msg === "string" ? msg : JSON.stringify(msg),
      ...(ctx ? { ctx } : {}),
    };
    const out = JSON.stringify(line);
    if (level === "error") process.stderr.write(out + "\n");
    else process.stdout.write(out + "\n");
  }

  log(message: unknown, context?: string) { this.write("info", message, context); }
  info(message: unknown, context?: string) { this.write("info", message, context); }
  debug(message: unknown, context?: string) { this.write("debug", message, context); }
  verbose(message: unknown, context?: string) { this.write("debug", message, context); }
  warn(message: unknown, context?: string) { this.write("warn", message, context); }
  error(message: unknown, stack?: string, context?: string) {
    this.write("error", typeof message === "string" && stack ? `${message} | ${stack}` : message, context);
  }
}
