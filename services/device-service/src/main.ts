import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";
import { JsonLogger, traceMiddleware } from "@lab/common";

process.env.SERVICE_NAME = process.env.SERVICE_NAME ?? "device-service";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: new JsonLogger() });
  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: true, credentials: true });
  app.use(traceMiddleware);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));
  // 健康检查与指标挂在根路径，不加前缀
  const port = Number(process.env.DEVICE_PORT ?? 3001);
  await app.listen(port, process.env.NODE_ENV === "development" ? "127.0.0.1" : "0.0.0.0");
  process.stdout.write(JSON.stringify({ level: "info", service: "device-service", msg: `listening on ${port}` }) + "\n");
}

bootstrap().catch((e) => {
  process.stderr.write(JSON.stringify({ level: "error", service: "device-service", msg: "启动失败", error: String(e?.stack ?? e) }) + "\n");
  process.exit(1);
});
