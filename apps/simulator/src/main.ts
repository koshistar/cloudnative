import { loadConfig } from "./config";
import { ApiClient, newEventId, type DeviceCredential } from "./api";
import { Rng, sampleMetrics } from "./rng";

const log = (msg: string, extra: Record<string, unknown> = {}) =>
  process.stdout.write(JSON.stringify({ level: "info", service: "simulator", msg, ...extra }) + "\n");

/** 建号或复用：已存在设备时轮换密钥（保证模拟器始终持有可用凭据） */
async function ensureDevices(api: ApiClient, token: string, cfg: ReturnType<typeof loadConfig>): Promise<DeviceCredential[]> {
  const existing = new Set((await api.listDevices(token)).items.map((d) => d.code));
  const creds: DeviceCredential[] = [];
  for (let i = 0; i < cfg.deviceCount; i++) {
    const code = `${cfg.codePrefix}-${String(i + 1).padStart(3, "0")}`;
    if (existing.has(code)) {
      const { apiKey } = await api.rotateKey(token, code);
      creds.push({ code, apiKey });
      continue;
    }
    const created = await api.createDevice(token, code, `模拟节点 ${i + 1}`, `A${101 + i}`);
    creds.push({ code, apiKey: created.apiKey });
  }
  log("设备就绪", { count: creds.length });
  return creds;
}

async function main() {
  const cfg = loadConfig();
  const api = new ApiClient(cfg.gatewayUrl);
  const token = await api.login(cfg.adminUser, cfg.adminPassword);
  const creds = await ensureDevices(api, token, cfg);

  // 数据面客户端：与控制面共用同一套 ApiClient，只是 base 不同
  const ingestApi = new ApiClient(cfg.ingestUrl);
  const rng = new Rng(process.env.SIM_SEED ? Number(process.env.SIM_SEED) : undefined);
  const startedAt = Date.now();
  let sent = 0;
  let failed = 0;
  let lastReported = 0;
  const batchBuffer: Record<string, any[]> = {};
  for (const c of creds) batchBuffer[c.code] = [];

  log("开始模拟上报", {
    devices: creds.length,
    intervalMs: cfg.intervalMs,
    batch: cfg.batchSize,
    control: new URL(cfg.gatewayUrl).origin,
    ingest: new URL(cfg.ingestUrl).origin,
  });

  const tick = async () => {
    const hour = new Date().getHours();
    for (const c of creds) {
      const spike = rng.next() < cfg.anomalyRate;
      const metrics = sampleMetrics(rng, hour, rng.int(-2, 2), spike);
      const item = { eventId: newEventId(), ts: new Date().toISOString(), metrics };
      batchBuffer[c.code].push(item);
      if (batchBuffer[c.code].length < cfg.batchSize) continue;
      const items = batchBuffer[c.code].splice(0, batchBuffer[c.code].length);
      try {
        await ingestApi.ingest(c.code, c.apiKey, items, items.length > 1);
        sent += items.length;
      } catch (e: any) {
        failed += items.length;
        log("上报失败", { device: c.code, error: e?.message });
      }
    }
    const elapsed = (Date.now() - startedAt) / 1000;
    // 每 30 秒报一次，避免 elapsed 取整抖动导致重复打印
    if (elapsed - lastReported >= 30) {
      lastReported = elapsed;
      log("运行状态", { sent, failed, ratePerSec: Math.round((sent / Math.max(elapsed, 1)) * 10) / 10 });
    }
    setTimeout(tick, cfg.intervalMs);
  };

  await tick();
}

main().catch((e) => {
  process.stderr.write(JSON.stringify({ level: "error", service: "simulator", msg: "启动失败", error: String(e?.stack ?? e) }) + "\n");
  process.exit(1);
});
