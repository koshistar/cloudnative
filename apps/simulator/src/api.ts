import { randomUUID } from "node:crypto";

export interface DeviceCredential {
  code: string;
  apiKey: string;
}

export class ApiClient {
  constructor(private readonly base: string) {}

  private async request<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
    const headers: Record<string, string> = { "content-type": "application/json", ...(init.headers as any) };
    if (init.token) headers.authorization = `Bearer ${init.token}`;
    const res = await fetch(`${this.base}${path}`, { ...init, headers });
    const text = await res.text();
    let body: any = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text }; }
    if (!res.ok || (body && body.code !== 0)) {
      throw new Error(`${init.method ?? "GET"} ${path} 失败: ${res.status}`);
    }
    return (body?.data ?? body) as T;
  }

  async login(username: string, password: string): Promise<string> {
    const data = await this.request<{ token: string }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    return data.token;
  }

  async createDevice(token: string, code: string, name: string, room: string) {
    return this.request<{ apiKey: string; device: { code: string } }>("/api/v1/devices", {
      method: "POST",
      token,
      body: JSON.stringify({
        code,
        name,
        type: "combo",
        location: { building: "实验楼", floor: 3, room },
        tags: ["simulator"],
      }),
    });
  }

  async listDevices(token: string) {
    return this.request<{ items: { code: string }[]; total: number }>("/api/v1/devices?page=1&pageSize=100", { token });
  }

  async rotateKey(token: string, code: string) {
    return this.request<{ apiKey: string }>(`/api/v1/devices/${encodeURIComponent(code)}/rotate-key`, {
      method: "POST",
      token,
    });
  }

  /** 单条上报；batch=true 时一次提交多帧（压测高吞吐路径） */
  async ingest(deviceCode: string, apiKey: string, items: unknown[], batch: boolean) {
    const path = batch ? "/api/v1/ingest/batch" : "/api/v1/ingest";
    const body = batch ? JSON.stringify({ items }) : JSON.stringify((items as any[])[0]);
    const res = await fetch(`${this.base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-key": apiKey },
      body,
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`上报失败 ${res.status}`);
    }
    return res.json();
  }
}

export const newEventId = () => randomUUID();
