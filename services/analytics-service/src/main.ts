import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { JsonLogger, traceMiddleware } from "@lab/common";

process.env.SERVICE_NAME = process.env.SERVICE_NAME ?? "analytics-service";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: new JsonLogger() });
  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: true, credentials: true });
  app.use(traceMiddleware);
  const port = Number(process.env.ANALYTICS_PORT ?? 3003);
  await app.listen(port, process.env.NODE_ENV === "development" ? "127.0.0.1" : "0.0.0.0");
  process.stdout.write(JSON.stringify({ level: "info", service: "analytics-service", msg: `listening on ${port}` }) + "\n");
}

bootstrap().catch((e) => {
  process.stderr.write(JSON.stringify({ level: "error", service: "analytics-service", msg: "启动失败", error: String(e?.stack ?? e) }) + "\n");
  process.exit(1);
});
