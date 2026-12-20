
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const req = createRequire(new URL("../services/gateway/package.json", import.meta.url));
const WebSocket = (await import(pathToFileURL(req.resolve("ws")).href)).default;
const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
if (!username || !password) throw new Error("请在环境变量中提供测试账号配置");
const base = "http://127.0.0.1:3000/api/v1";
const j = async (res) => ({ status: res.status, body: await res.json().catch(() => null) });

const login = await j(await fetch(base + "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) }));
const token = login.body.data.token;
const H = { "content-type": "application/json", authorization: "Bearer " + token };

// --- 1) 日报生成（LLM 未配置应降级 template） ---
const before = Date.now();
const report = await j(await fetch(base + "/reports/daily?force=true", { method: "POST", headers: H }));
console.log("1) 日报", report.status, "generatedBy=", report.body?.data?.generatedBy, "model=", report.body?.data?.model, "ms=", Date.now() - before);

// --- 2) WebSocket 推送 ---
const ws = new WebSocket("ws://127.0.0.1:3000/ws?token=" + token);
const events = [];
let probeCode;
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => resolve(), 12000);
  ws.on("message", (raw) => {
    const m = JSON.parse(String(raw));
    events.push(m.event);
    if (m.event === "connected") console.log("2) WS 已连接");
    if (m.event === "telemetry.batch") { console.log("3) 收到 telemetry.batch"); }
    if (m.event === "alert.created") { console.log("4) 收到 alert.created"); }
    if (events.includes("telemetry.batch") && events.includes("alert.created")) { clearTimeout(timer); resolve(); }
  });
  ws.on("error", (e) => { console.log("WS error", e.message); reject(e); });
  ws.on("open", async () => {
    // 上报一条会触发温度告警的数据
    const dev = await j(await fetch(base + "/devices", { method: "POST", headers: H, body: JSON.stringify({ code: "SIM-WS-" + Date.now().toString(36).slice(-5).toUpperCase(), name: "ws-probe", type: "combo", location: { building: "B", floor: 2, room: "201" } }) }));
    probeCode = dev.body.data.device.code;
    const key = dev.body.data.apiKey;
    setTimeout(async () => {
      const r = await fetch(base + "/ingest/batch", { method: "POST", headers: { "content-type": "application/json", "x-device-key": key }, body: JSON.stringify({ items: [{ eventId: "ws-" + Date.now(), ts: new Date().toISOString(), metrics: { temp: 45, humidity: 30, co2: 1500, pm25: 150 } }] }) });
      console.log("   上报:", r.status);
    }, 800);
  });
});
console.log("5) 收到的事件序列:", [...new Set(events)].join(", "));
ws.close();

// --- 3) 告警确认 + 汇总 ---
const list = await j(await fetch(base + "/alerts?status=open&deviceId=" + probeCode, { headers: H }));
const first = list.body?.data?.items?.find(item => item.deviceId === probeCode);
if (first) {
  const ack = await j(await fetch(base + "/alerts/" + first.id + "/ack", { method: "POST", headers: H, body: JSON.stringify({ note: "e2e ack" }) }));
  console.log("6) 告警确认", ack.status, "status=", ack.body?.data?.status);
}
const summary = await j(await fetch(base + "/alerts/summary", { headers: H }));
console.log("7) 告警汇总", JSON.stringify(summary.body?.data));
