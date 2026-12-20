import assert from "node:assert/strict";

// 支持指向不同环境：本机 dev(3000) / compose 或 minikube port-forward
const BASE = (process.env.API_BASE ?? "http://127.0.0.1:3000") + "/api/v1";
const log = (...a) => console.log(...a);
async function call(method, path, { token, body, key, raw } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  if (key) headers["x-device-key"] = key;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (raw) return { status: res.status, json };
  if (res.status >= 400 || (json && json.code !== 0)) throw new Error(method + " " + path + " -> " + res.status);
  return json.data;
}
const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
assert.ok(username && password, "请从环境变量提供测试管理员的登录信息");
const login = await call("POST", "/auth/login", { body: { username, password } });
const token = login.token;
log("1) 登录 OK role=" + login.user.role);

const code = "SIM-E2E-" + Date.now().toString(36).slice(-5).toUpperCase();
let created;
try { created = await call("POST", "/devices", { token, body: { code, name: "E2E 测试设备", location: { building: "A", floor: 3, room: "301" }, type: "combo", tags: ["e2e"] } }); }
catch (e) { log("创建设备失败: " + e.message); throw e; }
log("2) 创建设备 OK code=" + created.device.code);

const now = new Date();
const items = [];
for (let i = 0; i < 5; i++) {
  items.push({ eventId: "e2e-" + Date.now() + "-" + i, ts: new Date(now.getTime() - (4 - i) * 60000).toISOString(), metrics: { temp: 35 + i, humidity: 40, co2: 900, pm25: 20 } });
}
const ing = await call("POST", "/ingest/batch", { key: created.apiKey, body: { items } });
assert.deepEqual(ing, { accepted: 5, duplicated: 0, rejected: 0 });
log("3) 批量上报 OK " + JSON.stringify(ing));

const ing2 = await call("POST", "/ingest/batch", { key: created.apiKey, body: { items } });
assert.deepEqual(ing2, { accepted: 0, duplicated: 5, rejected: 0 });
log("4) 重复上报幂等 OK " + JSON.stringify(ing2));

const latest = await call("GET", "/telemetry/latest?deviceIds=" + code, { token });
assert.equal(latest[0]?.metrics.temp, 39);
log("5) 最新读数 OK", latest.length);

await new Promise(r => setTimeout(r, 3000));
const alerts = await call("GET", "/alerts?page=1&pageSize=5", { token });
log("6) 告警列表 total=" + (alerts.total ?? alerts.items?.length));

const devices = await call("GET", "/devices?page=1&pageSize=5", { token });
log("7) 设备列表 total=" + (devices.total ?? devices.items?.length) + " status=" + (devices.items?.[0]?.status ?? "-"));

const overview = await call("GET", "/stats/overview", { token });
log("8) 总览 OK", Boolean(overview));

const trend = await call("GET", "/stats/trend?metric=temp&deviceId=" + code + "&hours=1", { token });
assert.ok(trend.length > 0);
log("9) 趋势 OK", trend.length);

const rules = await call("GET", "/rules", { token });
log("10) 规则数 " + rules.length);

log("E2E 通过");
