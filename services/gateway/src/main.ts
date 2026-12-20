import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import type { Server } from "node:http";
import { AppModule } from "./app.module";
import { JsonLogger, traceMiddleware } from "@lab/common";
import { AuthService } from "./auth/auth.service";
import { WsHub } from "./ws/ws.hub";
import { authMiddleware } from "./auth/auth.middleware";
import { proxyMiddleware } from "./proxy/proxy.middleware";

process.env.SERVICE_NAME = process.env.SERVICE_NAME ?? "gateway";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: new JsonLogger() });
  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: true, credentials: true });
  app.use(traceMiddleware);

  // 代理与鉴权中间件位于 body-parser 之前，保证上游拿到原始请求体
  const auth = app.get(AuthService);
  app.use(authMiddleware(auth));
  app.use(proxyMiddleware);

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const port = Number(process.env.GATEWAY_PORT ?? 3000);
  const server = (await app.listen(port, process.env.NODE_ENV === "development" ? "127.0.0.1" : "0.0.0.0")) as unknown as Server;
  app.get(WsHub).attach(server);
  process.stdout.write(JSON.stringify({ level: "info", service: "gateway", msg: `listening on ${port}` }) + "\n");
}

bootstrap().catch((e) => {
  process.stderr.write(JSON.stringify({ level: "error", service: "gateway", msg: "启动失败", error: String(e?.stack ?? e) }) + "\n");
  process.exit(1);
});
