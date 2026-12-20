import { Injectable, Logger } from "@nestjs/common";
import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import { verifyToken } from "../auth/jwt";
import { wsActive, wsConnections } from "@lab/common";

interface Client {
  socket: WebSocket;
  username: string;
  role: string;
  alive: boolean;
}

/**
 * WebSocket 推送中心：
 * - telemetry.batch 每 400ms 聚合一次，避免高并发下逐个推送造成前端抖动
 * - alert.created / alert.acked / device.status 实时直推
 */
@Injectable()
export class WsHub {
  private readonly logger = new Logger(WsHub.name);
  private wss: WebSocketServer | null = null;
  private readonly clients = new Map<WebSocket, Client>();
  private pending = new Map<string, { deviceId: string; ts: string; metrics: Record<string, number> }>();
  private flushTimer: NodeJS.Timeout | null = null;

  attach(server: Server) {
    this.wss = new WebSocketServer({ server, path: "/ws" });
    this.wss.on("connection", (socket, request) => {
      const url = new URL(request.url ?? "/ws", "http://localhost");
      const token = url.searchParams.get("token") ?? "";
      const payload = verifyToken(token);
      if (!payload) {
        socket.send(JSON.stringify({ event: "error", data: { message: "未授权" } }));
        socket.close(4401, "unauthorized");
        return;
      }
      const client: Client = { socket, username: payload.username, role: payload.role, alive: true };
      this.clients.set(socket, client);
      wsConnections.inc();
      socket.on("pong", () => { client.alive = true; });
      socket.on("close", () => this.clients.delete(socket));
      socket.on("error", () => this.clients.delete(socket));
      socket.send(JSON.stringify({ event: "connected", data: { username: payload.username, ts: new Date().toISOString() } }));
      this.logger.log(`WebSocket 连接建立 当前=${this.clients.size}`);
    });

    const heartbeat = setInterval(() => {
      for (const [socket, client] of this.clients) {
        if (!client.alive) {
          socket.terminate();
          this.clients.delete(socket);
          continue;
        }
        client.alive = false;
        try { socket.ping(); } catch { /* ignore */ }
      }
    }, 30000);
    heartbeat.unref?.();

    this.flushTimer = setInterval(() => this.flush(), 400);
    this.flushTimer.unref?.();
    this.logger.log("WebSocket 服务已挂载 /ws");
  }

  get size(): number {
    return this.clients.size;
  }

  broadcast(event: string, data: unknown) {
    if (!this.clients.size) return;
    const text = JSON.stringify({ event, data, ts: new Date().toISOString() });
    for (const [socket, client] of this.clients) {
      if (socket.readyState !== WebSocket.OPEN) {
        this.clients.delete(socket);
        continue;
      }
      try {
        socket.send(text);
        wsActive.inc({ event });
      } catch {
        this.clients.delete(socket);
      }
    }
  }

  /** 遥测聚合缓冲 */
  queueTelemetry(deviceId: string, ts: string, metrics: Record<string, number>) {
    this.pending.set(deviceId, { deviceId, ts, metrics });
  }

  private flush() {
    if (!this.pending.size) return;
    const items = [...this.pending.values()];
    this.pending.clear();
    this.broadcast("telemetry.batch", items);
  }

  close() {
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.wss?.close();
  }
}
